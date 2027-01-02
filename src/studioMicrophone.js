import { api as call, isDesktop, isCloud } from './ai.js'
import { levelFromRms } from './listen.js'
import { releaseCaptureInput } from './releaseCapture.js'
import { microphoneLink } from './recording.js'
import worklet from './pcm.js?raw'
import { inputStartup } from './inputStartup.js'

export function microphone(
  service,
  hints,
  report,
  finish,
  meter,
  review,
  captions,
  contextPayload,
  animation = false,
  meta = {},
) {
  let context,
    stream,
    track,
    source,
    link,
    disconnected,
    stopTimer,
    worker,
    inputClock,
    closed = false,
    reconnecting = false,
    stopping = false
  const ended = () => interrupted('麦克风已断开，已停止收音')
  const processorError = () => interrupted('麦克风处理异常，已停止收音', true)
  const startup = inputStartup(meta.onInput, setTimeout, clearTimeout)
  const available = () => track?.readyState === 'live' && track.enabled && !track.muted && context?.state === 'running'
  const checkDevice = () => {
    if (!available()) startup.blocked()
  }
  function observePacket(data) {
    if (stopping || !(data instanceof ArrayBuffer)) return
    const active = available()
    if (!active) startup.blocked()
    startup.packet(data.byteLength, active)
  }
  const release = () => {
    clearTimeout(stopTimer)
    startup.stop()
    // An input revoked by the OS must not prevent the rest of teardown.
    try { track?.removeEventListener?.('mute', checkDevice) } catch {}
    try { context?.removeEventListener?.('statechange', checkDevice) } catch {}
    // Take only what we own now. A late getUserMedia resolution after
    // cancellation still has to release its stream, even on a second call.
    const owned = { inputClock, track, ended, worker, processorError, source, stream, context }
    inputClock = track = worker = source = stream = context = null
    releaseCaptureInput(owned)
  }
  const close = (msg) => {
    if (closed) return
    closed = true
    release()
    // Only final completion or cancellation severs the Studio callbacks.
    // Keep them during backoff and while the last transcript is pending.
    const done = finish
    const transport = link
    link = report = finish = meter = captions = contextPayload = hints = meta = null
    try {
      transport?.cancel()
    } finally {
      done(msg || disconnected)
    }
  }
  function interrupted(message, processor = false) {
    if (closed || stopping) return
    disconnected = message
    // A detached input cannot guarantee another worklet callback. Tell the
    // presenter now, before waiting for the server to finish its last turn.
    report({
      captureNotice: true,
      warning: message + '。已保留定稿，末段可能不完整，请核对。',
    })
    if (!processor) return stop()
    stopping = true
    startup.stop()
    report({ stopping: true })
    drain()
  }
  async function start() {
    try {
      if (!navigator.mediaDevices?.getUserMedia) return close('当前环境不支持收音，请检查麦克风权限')
      // On-device transcription and drawing share the Mac with the audio
      // thread. Allow a little scheduling headroom inside the 100 ms PCM
      // block. The worklet still forwards each block as soon as it is full.
      const localMic = isDesktop && (service === 'whisper' || service === 'whisper-speakers')
      context = new AudioContext({ sampleRate: 24000, ...(localMic && { latencyHint: 0.04 }) })
      await context.resume()
      if (closed) return
      const url = URL.createObjectURL(new Blob([worklet], { type: 'text/javascript' }))
      try {
        await context.audioWorklet.addModule(url)
      } finally {
        URL.revokeObjectURL(url)
      }
      if (closed) return
      if (isDesktop && isCloud(service)) {
        try {
          await call('prepare', { provider: service })
        } catch (error) {
          return close(error.message)
        }
        if (closed) return
      }
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      if (closed) {
        release()
        return
      }
      track = stream.getAudioTracks()[0]
      track.onended = ended
      track.addEventListener?.('mute', checkDevice)
      context.addEventListener?.('statechange', checkDevice)
      const transport = microphoneLink({
        service,
        rehearsal: meta.rehearsal === true,
        hints,
        review,
        animation,
        title: meta.title,
        speakers: meta.speakers,
        finish: close,
        report(item) {
          if (closed) return
          if (item.reconnecting) reconnecting = true
          if (item.restart) reconnecting = false
          if (item.stopping) stopping = true
          if (item.limit) release()
          if (stopping) startup.stop()
          else if (item.reconnecting) startup.reconnecting()
          else if (!reconnecting && (item.ready || item.restart)) {
            startup.connected()
            checkDevice()
          } else if (!reconnecting && !item.vocabularyBoundary && !item.replayed && Number.isFinite(item.elapsed)) {
            if (available()) startup.progress(item.elapsed)
            else startup.blocked()
          }
          report(item)
          if (item.ready || item.final || item.restart || item.changedVocabulary) link?.updateContext(contextPayload())
        },
        start() {
          if (closed) return
          try {
            inputClock = captions?.timing?.attach(() => context?.currentTime * 1000)
            worker = new AudioWorkletNode(context, 'mic-frames', {
              processorOptions: { meter: true, clock: !!inputClock },
            })
            worker.port.onmessage = ({ data }) => {
              if (closed || !worker) return
              if (data === 'stop') return drain()
              observePacket(data)
              if (data instanceof ArrayBuffer) return link.frame(data)
              const rms = typeof data === 'number' ? data : data?.rms
              if (!Number.isFinite(rms) || rms < 0) return
              if (typeof data === 'object') inputClock?.sample(data.frame, data.samples)
              const strength = levelFromRms(rms)
              meter.current?.style.setProperty('--strength', String(strength))
              if (!stopping && !reconnecting) captions?.level(strength)
            }
            worker.addEventListener('processorerror', processorError)
            source = context.createMediaStreamSource(stream)
            source.connect(worker).connect(context.destination)
          } catch {
            close('麦克风处理器启动失败，请重试')
          }
        },
      })
      // The link can synchronously finish if opening fails.
      if (!closed) link = transport
    } catch (e) {
      if (e.name === 'NotAllowedError') close('未获麦克风权限，请在系统隐私设置中允许使用麦克风后重试')
      else if (e.name === 'NotFoundError') close('没有找到麦克风，请连接设备后重试')
      else close('无法收音，请确认麦克风权限和输入设备')
    }
  }
  function drain() {
    if (closed || !worker) return
    release()
    link?.stop()
  }
  function stop() {
    if (stopping || closed) return
    if (!worker) return close()
    stopping = true
    startup.stop()
    report({ stopping: true })
    // A detached device can suspend the worklet before its 'stop' reply.
    stopTimer = setTimeout(drain, 400)
    worker.port.postMessage('finish')
  }
  Promise.resolve().then(() => !closed && start())
  return {
    cancel: reason => close(reason),
    stop,
    changeVocabulary: () => link?.changeVocabulary() ?? false,
    updateContext(payload) {
      // Material access may be withdrawn while the input device opens.
      if (!link && typeof payload?.hints === 'string') hints = payload.hints
      link?.updateContext(payload)
    },
  }
}
