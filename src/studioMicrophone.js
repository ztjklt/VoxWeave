import { api as call, isDesktop, isCloud } from './ai.js'
import { levelFromRms } from './listen.js'
import { microphoneLink } from './recording.js'
import worklet from './pcm.js?raw'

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
    link,
    disconnected,
    stopTimer,
    worker,
    inputClock,
    closed = false,
    reconnecting = false,
    stopping = false
  const release = () => {
    inputClock?.detach()
    stream?.getTracks().forEach((t) => t.stop())
    worker?.disconnect()
    context?.close().catch(() => {})
    context = null
  }
  const close = (msg) => {
    if (closed) return
    closed = true
    release()
    clearTimeout(stopTimer)
    link?.cancel()
    finish(msg || disconnected)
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
      stream.getAudioTracks()[0].onended = () => interrupted('麦克风已断开，已停止收音')
      link = microphoneLink({
        service,
        rehearsal: meta.rehearsal === true,
        hints,
        review,
        animation,
        title: meta.title,
        speakers: meta.speakers,
        finish: close,
        report(item) {
          if (item.reconnecting) reconnecting = true
          if (item.restart) reconnecting = false
          if (item.stopping) stopping = true
          if (item.limit) release()
          report(item)
          if (item.ready || item.final || item.restart || item.changedVocabulary) link?.updateContext(contextPayload())
        },
        start() {
          try {
            inputClock = captions?.timing?.attach(() => context?.currentTime * 1000)
            worker = new AudioWorkletNode(context, 'mic-frames', {
              processorOptions: { meter: true, clock: !!inputClock },
            })
            worker.port.onmessage = ({ data }) => {
              if (closed) return
              if (data === 'stop') return drain()
              if (data instanceof ArrayBuffer) return link.frame(data)
              const rms = typeof data === 'number' ? data : data?.rms
              if (!Number.isFinite(rms) || rms < 0) return
              if (typeof data === 'object') inputClock?.sample(data.frame, data.samples)
              const strength = levelFromRms(rms)
              meter.current?.style.setProperty('--strength', String(strength))
              if (!stopping && !reconnecting) captions?.level(strength)
            }
            worker.addEventListener('processorerror', () => interrupted('麦克风处理异常，已停止收音', true))
            context.createMediaStreamSource(stream).connect(worker).connect(context.destination)
          } catch {
            close('麦克风处理器启动失败，请重试')
          }
        },
      })
    } catch (e) {
      if (e.name === 'NotAllowedError') close('未获麦克风权限，请在系统隐私设置中允许使用麦克风后重试')
      else if (e.name === 'NotFoundError') close('没有找到麦克风，请连接设备后重试')
      else close('无法收音，请确认麦克风权限和输入设备')
    }
  }
  function drain() {
    clearTimeout(stopTimer)
    release()
    link?.stop()
  }
  function stop() {
    if (!worker) return close()
    if (stopping || closed) return
    stopping = true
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
      link?.updateContext(payload)
    },
  }
}
