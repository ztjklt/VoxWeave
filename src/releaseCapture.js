// The caller has already detached these references from the live capture.
// Only dismantle the local input. The recognizer may still need to drain.
export function releaseCaptureInput({ inputClock, track, ended, worker, processorError, source, stream, context }) {
  // One already-disconnected or revoked resource must not strand the rest.
  function attempt(action) {
    try {
      action()
    } catch {
      // Teardown is best effort. A cleanup error must not swallow the final.
    }
  }
  if (inputClock) attempt(() => inputClock.detach())
  if (track) attempt(() => {
    if (track.onended === ended) track.onended = null
  })
  if (worker) {
    attempt(() => worker.removeEventListener('processorerror', processorError))
    // This private port is created by AudioWorkletNode for this capture only.
    attempt(() => { worker.port.onmessage = null })
    attempt(() => worker.port.close())
  }
  if (source) attempt(() => source.disconnect())
  if (worker) attempt(() => worker.disconnect())
  if (stream) attempt(() => {
    for (const item of stream.getTracks()) attempt(() => item.stop())
  })
  if (context) attempt(() => context.close()?.catch(() => {}))
}
