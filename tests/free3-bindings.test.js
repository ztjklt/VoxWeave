// Source contracts for a fresh integration copy, after applying all three
// patches. No JSX import, application code execution or external QA fixture.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = name => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8')
function between(source, from, to) {
  const start = source.indexOf(from)
  const end = source.indexOf(to, start + from.length)
  assert.ok(start >= 0 && end > start, 'missing boundary ' + from + ' / ' + to)
  return source.slice(start, end)
}
function ordered(source, ...tokens) {
  let cursor = 0
  for (const token of tokens) {
    const at = source.indexOf(token, cursor)
    assert.ok(at >= cursor, 'missing or misplaced ' + token)
    cursor = at + token.length
  }
}
const mic = read('studioMicrophone.js')

test('do not detach the worklet on stop request or drop its tail frame', () => {
  const stop = between(mic, 'function stop() {', 'Promise.resolve().then')
  ordered(stop, 'if (stopping || closed) return', 'if (!worker) return close()', 'stopping = true',
    'report({ stopping: true })', 'setTimeout(drain, 400)', "worker.port.postMessage('finish')")
  assert.doesNotMatch(stop, /release\(|link\?*\.(stop|cancel)\(/)
  const message = between(mic, 'worker.port.onmessage =', 'worker.addEventListener')
  ordered(message, 'if (closed || !worker) return', "if (data === 'stop') return drain()",
    'if (data instanceof ArrayBuffer) return link.frame(data)')
  const drain = between(mic, 'function drain()', 'function stop()')
  ordered(drain, 'if (closed || !worker) return', 'release()', 'link?.stop()')
  assert.doesNotMatch(drain, /cancel\(|finish\(|close\(/)
  const pcm = between(read('pcm.js'), 'this.port.onmessage =', 'process(inputs)')
  ordered(pcm, 'if (this.used) this.port.postMessage(this.frame.buffer)', "this.port.postMessage('stop')")
})

test('release consumes current input only, including a late stream, before terminal notification', () => {
  const release = between(mic, 'const release =', 'const close =')
  ordered(release, 'clearTimeout(stopTimer)', 'const owned =', 'inputClock = track = worker = source = stream = context = null',
    'releaseCaptureInput(owned)')
  assert.doesNotMatch(release, /if \(closed\)|link\b|finish\b/)
  const close = between(mic, 'const close =', 'function interrupted')
  ordered(close, 'if (closed) return', 'closed = true', 'release()', 'const done = finish',
    'link = report = finish = meter = captions = contextPayload = hints = meta = null',
    'transport?.cancel()', 'finally', 'done(msg || disconnected)')
  ordered(mic, 'await context.resume()', 'if (closed) return', 'stream = await navigator.mediaDevices.getUserMedia',
    'if (closed) {', 'release()', 'return', 'track.onended = ended', 'const transport = microphoneLink(',
    "worker.addEventListener('processorerror', processorError)", 'source = context.createMediaStreamSource(stream)',
    'source.connect(worker).connect(context.destination)', 'if (!closed) link = transport')
})

test('reconnect, backlog and end remain distinct from local input teardown', () => {
  const report = between(mic, 'report(item) {', 'start() {')
  ordered(report, 'if (closed) return', 'if (item.reconnecting) reconnecting = true',
    'if (item.restart) reconnecting = false', 'if (item.stopping) stopping = true',
    'if (item.limit) release()', 'report(item)', 'link?.updateContext(contextPayload())')
  assert.equal(report.match(/release\(/g)?.length, 1)
  const transport = read('recording.js').split('export function microphoneLink(')[1]
  ordered(transport, 'buffer.length = 0', 'unsent.length = 0', 'if (notify) finish(', 'function lost(ws)',
    'report({ reconnecting: true', 'setTimeout(open, delays[retries++])', 'buffer.splice(0, next - base)',
    'report(item)', 'drainTimer = setTimeout(', '60000)', 'buffer.length === 600',
    'report({ stopping: true, limit: true', 'stop()')
})

test('each display component owns one passive cleanup per physical surface', () => {
  for (const [owner, ref, deps] of [
    ['RidgeSignature', 'canvasRef', ''], ['RidgeSignature', 'shoreRef', ''],
    ['RidgeSignature', 'emblemRef', ''], ['RidgeSignature', 'nameRef', ''],
    ['InkStage', 'ref', ''], ['motion/Performance', 'canvas', 'surface'],
    ['motion/LiveInk', 'canvas', ''], ['motion/LivePlate', 'ref', ''],
  ]) {
    const src = read(owner + '.jsx')
    const hook = 'useEffect(() => releaseCanvasOnUnmount(' + ref + '.current), [' + deps + '])'
    assert.equal(src.split(hook).length, 2, owner)
    assert.doesNotMatch(src, /useLayoutEffect\(\(\) => releaseCanvasOnUnmount/)
    if (deps) ordered(src, hook, 'key={surface}', 'ref={canvas}')
  }
  const ridge = read('RidgeSignature.jsx')
  for (const fn of ['tick(now)', 'refresh()', 'fit()', 'resize()'])
    assert.ok(ridge.includes('function ' + fn + ' {\n      if (disposed) return'), fn)
  ordered(ridge, 'disposed = true', 'cancelAnimationFrame(frame)', 'observer.disconnect()',
    'layout.disconnect()', 'viewport.disconnect()')
  const ink = read('InkStage.jsx')
  for (const fn of ['tick(now)', 'refresh()', 'fit()'])
    assert.ok(ink.includes('function ' + fn + ' {\n      if (disposed) return'), fn)
  ordered(ink, 'disposed = true', 'cancelAnimationFrame(frame)', 'size.disconnect()', 'viewport.disconnect()')
})

test('home cleanup follows exit approval, keeps projection withdrawal and cancels no pending save', () => {
  const app = between(read('App.jsx'), 'async function returnHome()', 'function startVoiceDemo(')
  ordered(app, 'if (live && !(await studio.exit())) return', 'sectionViews.current.clear()',
    'gestures.current = { pointers: new Map() }', 'blockClick.current = false', 'sentAtlas.current = null',
    'voice.connect(false)', 'blackout: true', 'wire.endSession()', 'studio.clearDesk()', 'setCanvasView(null)',
    'sent.current = null', 'directPort.current?.close()', 'audienceWindow.current?.close()', 'setHome(true)')
  const exit = between(read('Studio.jsx'), 'async function exit()', 'const editing =')
  ordered(exit, 'if (archive || leaving.current) return false', 'if (correction)', 'if (blocked)', 'pending.flush()',
    'window.confirm(', 'queue.current = []', 'animationSegments.current = []', 'sound.stop()', 'captionInput?.clear()',
    'clearProofs()', 'current.current = null', 'shadow.current = null', 'previousProjection.current = null',
    'setPrior(null)', 'return true')
  assert.doesNotMatch(app + exit, /\.reload\(|\bgc\(|localStorage\.clear\(|indexedDB\.deleteDatabase\(/)
})
