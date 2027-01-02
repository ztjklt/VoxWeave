// Only the isolated rehearsal client imports this module. The product still owns
// the worklet, speech socket, draft filtering, writer queue and stage renderer.
import { api, isDesktop, localReview } from '../../../src/ai.js'
import { routesFor } from '../../../src/launch.js'
import { group2, hasGroup, liveOptions } from '../../../src/modelGroup.js'

let current,
  started = false
const now = () => performance.now()
const token = (s) => (typeof s === 'string' && /^[a-zA-Z0-9._:-]{1,48}$/.test(s) ? s : null)
const keyword = (s) => (typeof s === 'string' && /^\p{Script=Han}{2,8}$/u.test(s) ? s : null)
const count = (a) => (Array.isArray(a) ? a.length : 0)

export function observeProduct(state) {
  if (!isDesktop || !['127.0.0.1', 'localhost'].includes(location.hostname)) return
  const bridge = window.productTest
  if (!bridge?.receive || !bridge.report) return
  current = state // Studio.toggle closes over the most recent rendered state.
  if (started) return
  started = true
  run(bridge)
}

function run(bridge) {
  const launched = now()
  const totals = {
    packets: 0,
    samples: 0,
    gaps: 0,
    gapMs: 0,
    partials: 0,
    finals: 0,
    captions: 0,
    finalCaptions: 0,
    requests: 0,
    failedRequests: 0,
    warnings: 0,
    shots: 0,
  }
  let context, dest, used, readyAt, nextTime, inputEnd, stopAt, idleSince, closed, silence
  const inputOpening = {}
  let pending = 0,
    lastActivity = now(),
    nextReport = 0,
    firstPacket = 0,
    lastPacket = 0
  let listening = false,
    drained = false,
    sentFrames = 0,
    maxIntervalMs = 0,
    lastState,
    lastScreen,
    lastGraph,
    lastCamera
  let timer, unsubscribe, detach, lastFocus
  const audioMs = () =>
    Math.max(
      0,
      Math.round(
        1000 * (totals.samples / 24000 - (nextTime ? Math.max(0, nextTime - context.currentTime) : 0)),
      ),
    )
  function report(event, fields) {
    if (!closed)
      bridge.report({
        event,
        ms: readyAt ? Math.round(now() - readyAt) : 0,
        wallMs: Date.now(),
        audioMs: audioMs(),
        ...fields,
      })
  }
  function finish(error) {
    if (closed) return
    clearInterval(timer)
    unsubscribe?.()
    if (typeof detach === 'function') detach()
    report('result', { ...totals, sentFrames, maxIntervalMs, ...(error ? { error } : { complete: true }) })
    closed = true
    if (!stopAt && current.studio.state === '正在收音') current.studio.toggle()
    dest?.stream.getTracks().forEach((t) => t.stop())
    context?.close().catch(() => {})
  }

  // Observe only same-origin model requests. Do not log request bodies,
  // credentials, response text, transcripts, attribution or raw errors.
  const fetchProduct = window.fetch.bind(window)
  window.fetch = async (resource, options) => {
    const action =
      typeof resource === 'string' &&
      /^\/api\/forma\/(outline|architecture|relations|enrichment|transcript|cover)$/.exec(resource)?.[1]
    if (!action || closed) return fetchProduct(resource, options)
    const at = now(),
      request = ++totals.requests
    let turns
    if (action === 'outline' && typeof options?.body === 'string') {
      try {
        const requestData = JSON.parse(options.body)
        turns = count(requestData.turns)
        report('sent', {
          request,
          action,
          turns,
          repair: !!requestData.repair,
          motion: !!requestData.motionDirection,
          records: current.studio.session?.records?.length || 0,
        })
      } catch {}
    }
    pending++
    const record = (status, data) => {
      pending--
      lastActivity = now()
      if (status < 200 || status >= 300 || !data) totals.failedRequests++
      if (data?.warning) totals.warnings++
      report('api', {
        request,
        action,
        status,
        turns,
        durationMs: Math.round(lastActivity - at),
        writerModel: token(data?.writerModel),
        warning: !!data?.warning,
        visualCues: count(data?.visualCues),
        accepted: count(data?.audit?.accepted),
        rejected: count(data?.audit?.rejected),
        audit: !!data?.audit,
      })
    }
    let response
    try {
      response = await fetchProduct(resource, options)
    } catch (error) {
      record(0)
      throw error
    }
    response
      .clone()
      .json()
      .then(
        (data) => record(response.status, data),
        () => record(response.status),
      )
    return response
  }

  // Keep the real socket and its event handlers. Count the exact number of
  // 100 ms frames reaching the speech service, including leading silence.
  window.WebSocket = new Proxy(window.WebSocket, {
    construct(Target, args) {
      const ws = new Target(...args)
      const url = new URL(ws.url)
      if (url.host !== location.host || url.pathname !== '/api/forma/listen') return ws
      const send = ws.send.bind(ws)
      ws.send = (data) => {
        send(data)
        if (data?.byteLength === 4800) {
          sentFrames++
          inputOpening.firstFrameMs ??= Math.round(now() - launched)
        }
      }
      ws.addEventListener('message', ({ data }) => {
        if (closed || typeof data !== 'string') return
        let packet
        try {
          packet = JSON.parse(data)
        } catch {
          return
        }
        if (packet.ready) {
          listening = true
          inputOpening.handshakeMs ??= Math.round(now() - launched)
        }
        if (Number.isInteger(packet.elapsed) && packet.elapsed >= 1 && packet.elapsed * 10 <= sentFrames)
          inputOpening.receiptMs ??= Math.round(now() - launched)
        if (packet.end) drained = true
        if (packet.error) return finish('实时语音服务返回错误')
        if (packet.partial) totals.partials++
        if (packet.final) totals.finals++
        if (packet.ready || packet.end || packet.final || packet.partial || packet.warning) {
          const toMs = Number.isFinite(packet.to) ? Math.round(packet.to * 1000) : null
          report('asr', {
            connected: !!packet.ready,
            drained: !!packet.end,
            warning: !!packet.warning,
            partials: totals.partials,
            finals: totals.finals,
            final: !!packet.final,
            characters: (packet.final || packet.partial || '').length,
            toMs,
            sentFrames,
            lagMs: toMs == null ? null : sentFrames * 100 - toMs,
          })
        }
      })
      return ws
    },
  })

  // Retain only the short Web Audio scheduling queue. Source nodes go to a
  // virtual MediaStream, never to the speakers or to a recording.
  function receive({ pcm, end }) {
    if (closed) return
    if (!readyAt || inputEnd) return finish('音频输入顺序异常')
    if (end) {
      if (!totals.samples) return finish('未收到测试音频')
      inputEnd = now()
      return
    }
    if (!pcm?.byteLength || pcm.byteLength > 4800 || pcm.byteLength % 2) return finish('PCM 帧格式异常')
    const at = now()
    if (lastPacket) maxIntervalMs = Math.max(maxIntervalMs, Math.round(at - lastPacket))
    firstPacket ||= at
    lastPacket = at
    const samples = ArrayBuffer.isView(pcm)
      ? new Int16Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 2)
      : new Int16Array(pcm)
    const buffer = context.createBuffer(1, samples.length, 24000)
    const out = buffer.getChannelData(0)
    for (let i = 0; i < samples.length; i++) out[i] = samples[i] / 32768
    const source = context.createBufferSource()
    source.buffer = buffer
    source.connect(dest)
    source.onended = () => source.disconnect()
    const t = context.currentTime
    if (!nextTime) nextTime = t + 0.2
    if (nextTime < t + 0.005) {
      totals.gaps++
      totals.gapMs += Math.round((t + 0.1 - nextTime) * 1000)
      nextTime = t + 0.1
    }
    source.start(nextTime)
    nextTime += buffer.duration
    totals.packets++
    totals.samples += samples.length
  }

  function sampleScreen() {
    const graph = current.canvasGraph
    if (!graph) return
    const focus = graph.shortFocus || graph.activeId
    const plan = current.planned?.plan
    const key = [graph.revision, focus, plan?.settledAt].join('/')
    if (key !== lastGraph) {
      lastGraph = key
      const groups = graph.branches.flatMap((b) => b.groups)
      const points = groups.flatMap((g) => g.items)
      const point = points.find((p) => p.id === focus)
      const shot = point?.performance
      const camera = {
        focus: token(focus),
        action: token(plan?.action),
        settled: plan?.settledAt != null,
        picture: token(shot?.picture),
        actor: token(shot?.kind),
        movement: token(shot?.action),
        image: !!point?.image,
        word: keyword(shot?.word) || keyword(shot?.accent) || keyword(graph.shortLabel),
      }
      const signature = JSON.stringify(camera)
      if (signature !== lastCamera) {
        lastCamera = signature
        if (focus && focus !== lastFocus) totals.shots++
        lastFocus = focus
        report('camera', camera)
      }
      report('graph', {
        revision: graph.revision,
        branches: graph.branches.length,
        groups: groups.length,
        points: points.length,
        links: count(graph.links),
        images: points.filter((p) => p.image).length,
        performances: points.filter((p) => p.performance).length,
        ...camera,
      })
    }
    const caption = document.querySelector('.infinite-stage .voice-caption:not([data-fading])')
    const accents = caption?.querySelectorAll('.voice-line [data-accent]')
    // Only a highlighted word inside a longer caption may cross the bridge.
    const word =
      accents?.length >= 2 &&
      accents.length <= 8 &&
      accents.length < caption.querySelectorAll('.voice-line > span').length &&
      Array.from(accents).every((glyph, i) => i === 0 || glyph.previousElementSibling === accents[i - 1])
        ? keyword(Array.from(accents, (glyph) => glyph.textContent).join(''))
        : null
    const screen = {
      caption: !!caption,
      final: caption?.dataset.final === 'true',
      accent: accents?.length || 0,
      word,
      plate: !!document.querySelector('.infinite-stage .live-plate:not([hidden])'),
      livePicture: token(document.querySelector('.live-plate:not([hidden])')?.dataset.picture),
      inkStage: !!document.querySelector('.infinite-stage[data-theme="ink"][data-motion="true"]'),
      narration: !!document.querySelector(
        '.field-node.is-near[data-motion-node], .field-node.is-near[data-performance]',
      ),
      ink: token(document.querySelector('.live-ink:not([hidden])')?.dataset.kind),
      picture: token(document.querySelector('.field-node.is-near .motion-object')?.dataset.picture),
    }
    const signature = JSON.stringify(screen)
    if (lastScreen !== signature) {
      lastScreen = signature
      report('screen', screen)
    }
  }

  function tick() {
    const { studio, canvasGraph, captionsOn, suspended } = current
    const t = now()
    if (lastState !== studio.state) {
      lastState = studio.state
      report('state', { state: studio.state, warning: !!studio.warning, captionsOn, suspended })
    }
    if (!readyAt) {
      if (t - launched > 45000 || (studio.session && !studio.state)) return finish('未能进入正式现场收音')
      const stage = document.querySelector('.infinite-stage[data-theme="ink"][data-motion="true"]')
      if (
        listening &&
        used &&
        inputOpening.receiptMs != null &&
        context.state === 'running' &&
        studio.state === '正在收音' &&
        studio.mode === 'on' &&
        canvasGraph?.engineVersion === 2 &&
        captionsOn &&
        !suspended &&
        stage
      ) {
        readyAt = t
        report('start', { ready: true, inputOpening: { ...inputOpening, confirmedMs: Math.round(t - launched) } })
      }
      return
    }
    sampleScreen()
    if (t >= nextReport) {
      nextReport = t + 2000
      report('audio', {
        ...totals,
        sentFrames,
        maxIntervalMs,
        pending,
        firstPacketMs: firstPacket ? Math.round(firstPacket - readyAt) : null,
        queuedMs: nextTime ? Math.round(Math.max(0, nextTime - context.currentTime) * 1000) : 0,
        records: studio.session?.records?.length || 0,
      })
    }
    if (!stopAt && studio.state !== '正在收音') return finish('现场收音提前中断')
    if (!inputEnd && t - (lastPacket || readyAt) > 15000) return finish('测试音频输入超时')
    if (!inputEnd) return
    if (!stopAt && context.currentTime >= nextTime + 0.4) {
      stopAt = t
      studio.toggle()
      return
    }
    if (t - inputEnd > 155000) {
      report('incomplete', { drained, pending, batches: count(studio.session?.pendingBatches) })
      return finish()
    }
    if (!stopAt || studio.blocked || pending || current.planned?.plan?.pending) {
      idleSince = 0
      return
    }
    idleSince ||= t
    if (t - Math.max(idleSince, lastActivity) < 2500) return
    if (!drained || studio.session?.pendingBatches?.length)
      report('incomplete', { drained, pending, batches: count(studio.session?.pendingBatches) })
    finish()
  }

  async function prepare() {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: async () => {
        if (used || closed) throw Error('测试音源不可重复启用')
        used = true
        context = new AudioContext({ sampleRate: 24000 })
        dest = context.createMediaStreamDestination()
        await context.resume()
        // Closing the context in finish() also releases this zero-valued
        // node. Keeping it active avoids dropping a partial final block.
        silence = context.createConstantSource()
        silence.offset.value = 0
        silence.connect(dest)
        silence.start()
        return dest.stream
      },
    })
    detach = bridge.receive((message) => {
      try {
        receive(message)
      } catch {
        finish('音频帧调度失败')
      }
    })
    unsubscribe = current.voice.subscribe((event) => {
      if (!event.text && !event.clear) return
      if (event.text) totals.captions++
      if (event.final) totals.finalCaptions++
      report('caption', {
        serial: event.serial,
        clear: !!event.clear,
        final: !!event.final,
        characters: event.text?.length || 0,
        clipped: !!event.clipped,
      })
    })
    const status = await api('status')
    if (closed) return
    const { speech, writer } = routesFor(status, 'voice', { speech: 'aliyun', writer: group2 })
    if (speech !== 'aliyun' || writer !== group2 || !hasGroup(status) || !status.aliyun)
      return finish('百炼或测试模型组未就绪')
    report('route', { speech, writer, sceneMode: 'auto', theme: 'ink', motion: true })
    current.applyVisuals((v) => ({
      ...v,
      theme: 'ink',
      motion: true,
      scenes: true,
      reactions: true,
      emphasis: true,
    }))
    current.startCanvas({
      title: '现场记录',
      subtitle: '',
      hints: '',
      sceneMode: 'auto',
      theme: 'ink',
      speech,
      writer,
      saving: false,
      outline: [],
      records: [],
      review: localReview(status, speech),
      ...liveOptions(writer, true),
      motionSession: true,
      startWithCaptions: true,
      recordNow: true,
    })
    current.setStage(true)
  }
  timer = setInterval(() => {
    try {
      tick()
    } catch {
      finish('现场状态采样失败')
    }
  }, 100)
  prepare().catch(() => finish('现场测试初始化失败'))
}
