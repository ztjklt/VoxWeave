import { cloudProgress } from './liveRecovery.js'
import { localFrameReceipts } from './captionTiming.js'
import { accountScope, accountChanged, requestAccounts } from './accountScope.js'
import { createHintScope } from './engine/hintScope.js'
import { publicHints } from './terms.js'
import { withholdNextScreen } from './withdrawal.js'
import { reportLivePacket } from './engine/posterTiming.js'

function versionQuery(scope) {
  return scope.token ? '&accountVersion=' + encodeURIComponent(scope.token) : ''
}

function sendContext(socket, payload) {
  if (socket?.readyState !== 1) return false
  try {
    const frame = JSON.stringify(payload)
    if (frame.length > 1900) return false
    socket.send('context:' + frame)
    return true
  } catch {
    // A failed advisory update must not break the current audio stream.
    return false
  }
}

// Decode locally. Send bounded windows to the selected service, after Home confirms any cloud import.
export function transcribeFile(
  file,
  service,
  hints,
  report,
  finish,
  { review = false, trial = false, animation = false, title = '', speakers = [], confirmedUpload = false, contextPayload } = {},
) {
  const hintScope = createHintScope(hints)
  let pacing, scope, opened = false
  function updateContext(payload) {
    if (closed || typeof payload?.hints !== 'string') return
    if (scope && !scope.valid()) return close(accountChanged)
    hints = publicHints(payload.hints)
    const removed = hintScope.update(hints)
    if (!opened || (stopping && !removed)) return
    const minimal = { hints: stopping ? '' : hints }
    if (sendContext(socket, stopping ? minimal : hintScope.filter({ ...payload, hints }))) return
    if (removed && !sendContext(socket, minimal))
      close('未能撤销旧文字提示，已停止导入。已发出的内容无法收回。')
  }
  let closed = false,
    socket,
    stopping = false
  function close(error) {
    if (closed) return
    closed = true
    clearTimeout(pacing)
    socket?.close()
    finish(error)
  }
  async function run() {
    if (!/^(?:whisper(?:-speakers)?|aliyun)$/.test(service))
      return close('录音导入仅支持本机 Whisper 或百炼 Fun-ASR')
    if (service === 'aliyun' && !confirmedUpload) return close('请先确认将这份录音发送至百炼转写')
    if (file.size > 100 * 1024 * 1024) return close('单个录音最大 100 MB')
    try {
      scope = accountScope.capture(requestAccounts('prepare', { provider: service }))
      const decoder = new OfflineAudioContext(1, 1, 24000)
      const audio = await decoder.decodeAudioData(await file.arrayBuffer())
      if (audio.duration > 1800) return close('请将录音切分成 30 分钟以内的片段')
      const tracks = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i))
      if (closed) return
      if (!scope.valid()) return close(accountChanged)
      socket = new WebSocket(
        (location.protocol === 'https:' ? 'wss://' : 'ws://') +
          location.host +
          '/api/forma/listen?provider=' +
          service + versionQuery(scope) +
          '&live=' +
          (trial ? '1' : '0') +
          '&review=' +
          (review && service !== 'aliyun' ? '1' : '0') +
          (title ? '&title=' + encodeURIComponent(title.slice(0, 40)) : '') +
          (speakers.length ? '&speakers=' + encodeURIComponent(speakers.join(',')) : ''),
      )
      socket.onopen = () => {
        if (closed) return
        if (!scope.valid()) return close(accountChanged)
        socket.send(publicHints(hints) || ' ')
        opened = true
        socket.send(animation ? 'animation:1' : 'animation:0')
      }
      socket.onclose = () => close('录音转写已中断')
      socket.onerror = () => close('无法连接本机服务')
      let pos = 0

      const emitFrame = () => {
        const frame = new Int16Array(2400)
        for (let j = 0; j < 2400 && pos < audio.length; j++, pos++) {
          let sample = 0
          for (const channel of tracks) sample += channel[pos]
          frame[j] = Math.round(32767 * Math.max(-1, Math.min(1, sample / tracks.length)))
        }
        socket.send(frame)
      }
      socket.onmessage = (e) => {
        if (closed) return
        if (!scope.valid()) return close(accountChanged)
        let item
        try {
          item = JSON.parse(e.data)
        } catch {
          return close('转写服务响应无效')
        }
        if (item.end || item.error) return close(item.error)
        report(item)
        if (!stopping && contextPayload && (item.ready || item.final)) updateContext(contextPayload())
        if (closed) return
        if (trial && item.ready) {
          const step = () => {
            if (closed || stopping || socket.readyState !== 1) return
            if (!scope.valid()) return close(accountChanged)
            emitFrame()
            if (pos >= audio.length) {
              stopping = true
              socket.send('stop')
            } else pacing = setTimeout(step, 100)
          }
          pacing = setTimeout(step, 100)
        }
        if (!trial && !stopping && (item.ready || item.more)) {
          for (let i = 0; i < 50 && pos < audio.length; i++) emitFrame()
          report({ percent: Math.min(99, Math.floor((pos / audio.length) * 100)) })
          if (pos >= audio.length) {
            stopping = true
            socket.send('stop')
          } else socket.send('pace')
        }
      }
    } catch (error) {
      close(error?.message === accountChanged ? accountChanged : '无法解码录音，请选择 MP3、WAV 或其他支持的格式')
    }
  }
  Promise.resolve().then(() => !closed && run())
  return {
    updateContext,
    stop() {
      if (socket?.readyState === 1 && !stopping) {
        stopping = true
        clearTimeout(pacing)
        socket.send('stop')
      } else if (!stopping) close('已中止导入，已转写内容保留')
    },
    cancel(reason) {
      close(reason)
    },
  }
}

// Each local acknowledgment is a count of 100 ms frames whose final results
// have reached this browser. Keep only the unconfirmed suffix, in RAM.
// A cloud request might have been charged already, so never replay it.
export function microphoneLink({
  service,
  rehearsal = false,
  hints,
  review,
  report,
  start,
  finish,
  connect = scope =>
    new WebSocket(
      (location.protocol === 'https:' ? 'wss://' : 'ws://') +
        location.host +
        '/api/forma/listen?provider=' +
        service + versionQuery(scope) +
        (rehearsal ? '&rehearsal=1' : '') +
        '&live=1&review=' +
        (review && service !== 'aliyun' ? '1' : '0') +
        (title ? '&title=' + encodeURIComponent(title.slice(0, 40)) : '') +
        (speakers.length ? '&speakers=' + encodeURIComponent(speakers.join(',')) : ''),
    ),
  delays = [350, 1000, 2500],
  animation = false,
  title = '',
  speakers = [],
}) {
  const local = service === 'whisper' || service === 'whisper-speakers'
  // Only an explicit presenter action may split a paid stream. The boundary
  // is the next whole 100 ms block. Frames before it never re-enter the queue.
  const canSwitch = service === 'aliyun' && !rehearsal
  const singleTrack = canSwitch && !speakers.length
  let measuredStream = true
  const progress = canSwitch ? cloudProgress(report) : null
  const hintScope = createHintScope(hints)
  let access
  let socket, timer, drainTimer, overload
  let switching = '', sentCloud = 0, generation = 0
  let holdScreen = false
  const unsent = []
  const switchError = '热词切换中断，已保留定稿。切换附近的声音可能缺失，请核对后重新开始收音。'
  let running = false,
    closed = false,
    stopping = false,
    ready = false,
    pacing = false
  let retries = 0,
    base = 0,
    offset = 0,
    replayUntil = 0,
    sent = 0
  const buffer = []
  function close(error, notify = true) {
    if (closed) return
    closed = true
    clearTimeout(timer)
    clearTimeout(drainTimer)
    progress?.reset()
    buffer.length = 0
    unsent.length = 0
    socket?.close()
    if (notify) finish(error || overload)
  }
  function lost(ws) {
    if (closed || socket !== ws) return
    clearTimeout(timer)
    ready = false
    socket = null
    ws?.close()
    if (switching) return close(switchError)
    if (!running) return close('语音连接失败，请检查本机服务')
    if (!local || retries >= delays.length) return close('语音连接已中断，已保留定稿，末段可能不完整')
    report({ reconnecting: true, warning: '本机听写正在重连，未定稿声音暂存在内存中，最多 60 秒。' })
    timer = setTimeout(open, delays[retries++])
  }
  function changeVocabulary() {
    if (!canSwitch || !ready || closed || switching || stopping || !running ||
        socket?.readyState !== 1) return false
    if (!access.valid()) {
      close(accountChanged)
      return false
    }
    switching = 'finish'
    progress?.reset()
    report({ changingVocabulary: true, warning: '正在更新百炼热词，收音继续。新声音在本机短暂排队。' })
    timer = setTimeout(() => close(switchError), 12000)
    try { socket.send('stop') } catch { close(switchError) }
    return true
  }
  function forwardFrame(data) {
    if (!access.valid()) return close(accountChanged)
    if (socket?.readyState !== 1) return close('语音连接已中断，已保留定稿，末段可能不完整')
    try {
      // Only the actual 24 kHz / 16-bit / 100 ms binary blocks can
      // advance the clock used for hands-free removal. Preserve transport
      // behaviour for all other inputs, but withhold their live witness.
      if (!(data instanceof ArrayBuffer || ArrayBuffer.isView(data)) || data.byteLength !== 4800)
        measuredStream = false
      socket.send(data)
      sentCloud++
      if (!switching && !stopping) progress?.frame()
    } catch {
      close(switching ? switchError : '语音发送失败，已保留定稿，末段可能不完整')
    }
  }
  function pump() {
    if (!ready || closed || switching || pacing || socket?.readyState !== 1) return
    const end = base + buffer.length
    // Pace a backlog with the same barrier as file import. Never flood the
    // worker with many short turns at once after a reconnect.
    const until = Math.min(sent + 30, end)
    while (sent < until) socket.send(buffer[sent++ - base])
    if (until < end) {
      pacing = true
      socket.send('pace')
    } else if (stopping) socket.send('stop')
  }
  function open() {
    if (closed) return
    try {
      access ??= accountScope.capture(requestAccounts('prepare', { provider: service }))
      if (!access.valid()) return close(accountChanged)
      socket = connect(access)
    } catch (error) {
      if (error.message === accountChanged) return close(accountChanged)
      return lost(socket)
    }
    const ws = socket
    // The new task has its own clock and its own permission boundary.
    // Its offset comes only from complete blocks sent on earlier tasks.
    const live = singleTrack && Object.freeze({ originMs: sentCloud * 100 })
    let waitingForScreen = false
    let openingHints
    offset = sent = local ? base : sentCloud
    pacing = false
    timer = setTimeout(() => lost(ws), switching ? 8000 : 20000)
    ws.onopen = () => {
      if (closed || ws !== socket) return
      if (!access.valid()) return close(accountChanged)
      openingHints = hints = publicHints(hints)
      ws.send(openingHints || ' ')
      ws.send(animation ? 'animation:1' : 'animation:0')
    }
    ws.onerror = ws.onclose = () => lost(ws)
    ws.onmessage = ({ data }) => {
      if (closed || socket !== ws) return
      if (!access.valid()) return close(accountChanged)
      let item
      try {
        item = JSON.parse(data)
      } catch {
        return close('语音服务响应无效')
      }
      if (!item || typeof item !== 'object' || Array.isArray(item)) return close('语音服务响应无效')
      const limited = item.limitedPrefix === true
      delete item.limitedPrefix
      if (item.error) return close(switching ? item.error + '。' + switchError : item.error)
      if (item.end && switching === 'finish') {
        clearTimeout(timer)
        if (stopping && !unsent.length) return close()
        ready = false
        socket = null
        ws.close()
        generation++
        switching = 'open'
        // Notify only after draining the previous task's last authoritative
        // sentence. No automatic network retry and no new microphone.
        report({ vocabularyBoundary: true, elapsed: sentCloud / 10 })
        return open()
      }
      if (item.end) return close(switching ? switchError : undefined)
      if (Object.hasOwn(item, 'reviewRemaining')) {
        if (Object.keys(item).length === 1) {
          if (stopping && ready && local && !switching && Number.isInteger(item.reviewRemaining) &&
              item.reviewRemaining > 0 && item.reviewRemaining <= 6) report(item)
          return
        }
        // A mixed message cannot request a view change, but its normal
        // final, privacy signal or warning must still be processed.
        delete item.reviewRemaining
      }
      const accepted = item.screenAccepted === true && Object.keys(item).length === 1
      if (waitingForScreen && !ready && !accepted) return
      if (item.ready || accepted) {
        if (ready) return
        // A vocabulary switch or local reconnect is still this capture.
        // Never replay a sentence, speaker, or capability into a fresh relay.
        // A stale connection and a duplicate "ready" cannot release audio.
        if (accepted && !waitingForScreen) return
        if (holdScreen && !accepted) {
          waitingForScreen = true
          try { ws.send('screen:next') } catch { lost(ws) }
          return
        }
        clearTimeout(timer)
        ready = true
        // A withdrawal can race the provider's opening handshake. Its
        // task-level hotwords are now fixed. Refresh only the last permitted
        // text before releasing any audio, without another billable restart.
        const changed = openingHints !== hints
        if (changed && !sendContext(ws, { hints })) return close(switchError)
        if (switching === 'open') {
          const waiting = unsent.length
          // Only frames that have never been handed to a socket are here.
          for (const frame of unsent) {
            forwardFrame(frame)
            if (closed) return
          }
          unsent.length = 0
          switching = ''
          const warning = changed
            ? '切换期间专名有变化，已发送新的文字提示。即时热词仍需再次更新或等下次收音。'
            : '已开始新一段，百炼即时热词已更新。'
          report({ changedVocabulary: true, waiting, warning })
          if (stopping) pump()
          return
        }
        if (running) {
          // Buffered audio still belongs in the record. Keep its hypotheses
          // and any sentence straddling the outage off the live caption feed.
          replayUntil = base + buffer.length
          report({
            restart: true,
            warning:
              '已重新连接，未定稿声音将按顺序补转。' + (review ? '断线附近的长段复听可能不完整。' : ''),
          })
          pump()
        } else {
          running = true
          start()
          if (!closed) report(item)
        }
        return
      }
      if (item.more) {
        pacing = false
        pump()
        return
      }
      if (ready && !switching && !stopping) progress?.receive(item)
      if (base < replayUntil && ('partial' in item || 'final' in item)) item.replayed = true
      if (local && Number.isInteger(item.ack)) {
        const next = offset + item.ack
        if (next > base && next <= sent) {
          if (item.replayed && item.private && item.screenNext === false) item.screenDrained = true
          // Single-speaker Whisper may omit 'to'. The validated receipt is
          // absolute across local reconnects. Keep it out of transcript time.
          if (service === 'whisper' && item.final && !item.replayed && !item.private &&
              item.to == null && item.audioSpan?.endMs == null)
            localFrameReceipts.set(item, next * 100)
          buffer.splice(0, next - base)
          base = next
          retries = 0
        }
      }
      if (typeof item.screenNext === 'boolean' && 'final' in item) holdScreen = item.screenNext
      else if (item.final && !item.replayed)
        holdScreen = withholdNextScreen(item.final) || withholdNextScreen(item.heard)
      if (generation && item.id != null) item.id = 'stream-' + generation + '-' + item.id
      for (const key of ['at', 'to', 'elapsed']) {
        if (offset && Number.isFinite(item[key])) item[key] = local
          ? (offset + Math.round(item[key] * 10)) / 10
          : Math.round(offset * 100 + item[key] * 1000) / 1000
      }
      if (live && access.token && measuredStream && running && ready && !switching && !stopping &&
          item.id && (item.partial || item.final))
        return reportLivePacket(item, live, sentCloud * 100, limited, report)
      report(item)
    }
  }
  function stop() {
    if (stopping || closed) return
    stopping = true
    progress?.reset()
    drainTimer = setTimeout(() => close('收尾超时，末段可能不完整'), 60000)
    pump()
  }
  open()
  return {
    changeVocabulary,
    updateContext(payload) {
      if (closed) return
      let removed = false
      if (access && !access.valid()) return close(accountChanged)
      // A local reconnect sends the hints before its first audio frame.
      // A withdrawal can happen during backoff, with no socket to update.
      // Keep only explicitly supplied hints. Never cache the previous turn,
      // outline or other context fields for replay.
      if (payload && typeof payload === 'object' && !Array.isArray(payload) &&
          Object.hasOwn(payload, 'hints')) {
        const next = payload.hints
        if (typeof next !== 'string' || next.length > 600 ||
            /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(next)) return
        hints = publicHints(next)
        removed = hintScope.update(hints)
        if (hints !== next) payload = { ...payload, hints }
      }
      if (!ready || switching === 'open') return
      // A draining decoder may still have an outstanding correction.
      // Allow only revocation on it, never a new grant or more context.
      const draining = stopping || switching === 'finish'
      if (draining && !removed) return
      const minimal = { hints: draining ? '' : hints }
      if (sendContext(socket, draining ? minimal : hintScope.filter(payload))) return
      // A vocabulary withdrawal isn't an advisory refresh. Retry only
      // the permissions, on this same connection, before any more audio.
      if (typeof payload?.hints !== 'string' || sendContext(socket, minimal)) return
      if (removed) close('未能撤销旧文字提示，已停止收音。已发出的内容无法收回，请核对末段。')
    },
    frame(data) {
      if (closed || stopping || !running) return
      if (switching) {
        if (unsent.length >= 200) return close(switchError)
        unsent.push(data)
        return
      }
      if (!local) return forwardFrame(data)
      buffer.push(data)
      if (buffer.length === 600) {
        // Stop capture but drain the full minute instead of discarding it.
        overload = '本机听写积压达到 60 秒，已停止收音'
        report({ stopping: true, limit: true, warning: overload })
        stop()
      } else pump()
    },
    stop,
    cancel() {
      close(undefined, false)
    },
  }
}
