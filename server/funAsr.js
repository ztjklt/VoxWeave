import { randomUUID } from 'node:crypto'
import { WebSocket } from 'ws'
import { buildAsrContext } from './asrContext.js'

export const liveTurnSilenceMs = 420
const contextMessage = (text) =>
  text ? [{ role: 'user', content: [{ type: 'input_text', text }] }] : []

// Use the Beijing workspace endpoint only. Workspace IDs are a single DNS label.
export function dashHost(id) {
  if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/i.test(id))
    throw Error('请填写百炼北京地域的工作空间 ID')
  return id + '.cn-beijing.maas.aliyuncs.com'
}
// Provider messages may echo request data. Only interpret a short error
// code or status here, never copy a provider's message to the screen.
function serviceFailure(code) {
  const value = String(code ?? '').slice(0, 96)
  if (/^(?:429|throttl(?:ing|ed)|too[_. -]?many[_. -]?requests|rate[_. -]?limit(?:ed|exceeded)?)(?:[.:_-]|$)/i.test(value))
    return '百炼听写已限流，请稍后重新开始收音'
  if (/^(?:408|504|(?:request|task|gateway)[_. -]?timeout)(?:[.:_-]|$)/i.test(value))
    return '百炼听写超时，请检查网络后重新开始收音'
  if (/^(?:500|502|503|service[_. -]?(?:unavailable|busy)|internal[_. -]?error)(?:[.:_-]|$)/i.test(value))
    return '百炼听写服务暂时不可用，请稍后重新开始收音'
}
export function connectFun(env, hints, handlers, Remote = WebSocket) {
  const host = dashHost(env.DASHSCOPE_WORKSPACE)
  const socket = new Remote('wss://' + host + '/api-ws/v1/inference', {
    headers: { Authorization: 'Bearer ' + env.DASHSCOPE_API_KEY },
  })
  const task_id = randomUUID()
  let closed = false,
    last = -1,
    backlog = false,
    ready = false
  // usage.duration is cumulative for this task. Never sum final sentences
  // or mistake an empty task-finished payload for zero seconds.
  let sentBytes = 0, reported, accounted = false
  function account(failed) {
    if (accounted) return
    accounted = true
    try {
      env.meter?.add({
        provider: 'aliyun',
        model: 'fun-asr-realtime',
        failed,
        sentSeconds: sentBytes / 48000,
        ...(reported !== undefined && { usage: { seconds: reported } }),
      })
    } catch { /* A meter failure cannot drop a final transcript. */ }
  }
  const initial = typeof hints === 'string' ? buildAsrContext({ hints }) : hints || buildAsrContext()
  function command(action, payload) {
    socket.send(JSON.stringify({ header: { action, task_id, streaming: 'duplex' }, payload }))
  }
  function fail(message) {
    if (closed) return
    closed = true
    account(true)
    handlers.fail(message)
  }
  socket.on('open', () =>
    !closed && command('run-task', {
      task_group: 'audio',
      task: 'asr',
      function: 'recognition',
      model: 'fun-asr-realtime',
      parameters: {
        format: 'pcm',
        sample_rate: 24000,
        // On direct live input a music bed can hold an entire 30 s turn
        // open. Bias VAD by a single step. Keep review and file defaults.
        max_sentence_silence: handlers.liveCanvas ? 200 : handlers.shortTurns ? liveTurnSilenceMs : 680,
        ...(handlers.liveCanvas && { speech_noise_threshold: 0.1 }),
        heartbeat: true,
        multi_threshold_mode_enabled: true,
        ...(Object.keys(initial.hotwords || {}).length ? { hotwords: initial.hotwords } : {}),
      },
      input: initial.terms?.length && initial.funContext ? { context: contextMessage(initial.funContext) } : {},
    }),
  )
  socket.on('message', (raw) => {
    if (closed) return
    let data
    try {
      data = JSON.parse(raw)
    } catch {
      return fail('百炼转写响应格式无效')
    }
    if (data?.header?.task_id !== task_id) return
    const event = data.header.event
    const seconds = data.payload?.usage?.duration
    if ((event === 'task-finished' || event === 'task-failed' ||
         (event === 'result-generated' && data.payload?.output?.sentence?.sentence_end === true)) &&
        Number.isSafeInteger(seconds) && seconds >= 0)
      reported = Math.max(reported ?? 0, seconds)
    if (event === 'task-started' && !ready) {
      ready = true
      handlers.ready()
    }
    if (event === 'task-failed')
      return fail(serviceFailure(data.header.error_code) || '百炼听写失败，请检查北京地域、模型权限和余额')
    if (event === 'task-finished') {
      closed = true
      account(false)
      handlers.finish()
    }
    if (event !== 'result-generated') return
    const sentence = data.payload?.output?.sentence
    if (!sentence || sentence.heartbeat || typeof sentence.text !== 'string') return
    const index = sentence.sentence_id ?? sentence.begin_time
    if (!Number.isFinite(index) || index <= last) return
    const id = 'ali-' + index
    if (sentence.sentence_end) {
      last = index
      handlers.sentence(
        { final: sentence.text.trim(), id, at: (sentence.begin_time || 0) / 1000 },
        sentence.begin_time,
        sentence.end_time,
      )
    } else {
      // Some partials only name the start of an unfinished turn. Never
      // infer its end from wall time or make Studio advance its clock.
      const { begin_time: startMs, end_time: endMs } = sentence
      const measured = Number.isFinite(startMs) && startMs >= 0 &&
        Number.isFinite(endMs) && endMs > startMs
      handlers.send({
        partial: sentence.text,
        id,
        replace: true,
        ...(measured ? { audioSpan: { startMs, endMs } } : {}),
      })
    }
  })
  socket.on('error', (error) => {
    if (closed) return
    const status = error?.statusCode ?? /^Unexpected server response: (\d{3})$/u.exec(error?.message)?.[1]
    fail(serviceFailure(status) || (ready
      ? '百炼听写连接中断，请检查网络后重新开始收音'
      : '无法连接百炼语音服务，请检查网络、工作空间和密钥'))
  })
  socket.on('close', () => {
    fail('百炼实时转写已中断，已确认的原文仍保留')
  })
  return {
    // Fun-ASR-Realtime accepts continue-task to update input.context in flight.
    // Instant hotwords are task-level only and stay as declared in run-task.
    setContext(context) {
      if (closed || !ready || socket.readyState !== 1) return
      command('continue-task', { input: { context: contextMessage(context?.funContext) } })
      return true
    },
    frame(buf) {
      if (closed || !ready || socket.readyState !== 1) return
      socket.send(buf)
      if (Number.isSafeInteger(buf?.byteLength)) sentBytes += buf.byteLength
      // Mono PCM at 24 kHz, 16 bits. A three-second send backlog can
      // predate the first draft; wait until below one second to clear it.
      if (handlers.liveCanvas && Number.isFinite(socket.bufferedAmount)) {
        const delayed = socket.bufferedAmount >= 48000 * (backlog ? 1 : 3)
        if (delayed !== backlog) {
          backlog = delayed
          handlers.send({ speechBacklog: delayed })
        }
      }
    },
    finish() {
      if (!closed && ready && socket.readyState === 1) command('finish-task', { input: {} })
    },
    close() {
      if (!closed) account(true)
      closed = true
      socket.close()
    },
  }
}
