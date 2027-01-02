// Pure JS stand-ins. No React mount, device, socket, media bytes or timers.
import test from 'node:test'
import assert from 'node:assert/strict'
import { releaseCaptureInput } from '../src/releaseCapture.js'
import { releaseCanvasOnUnmount } from '../src/releaseCanvas.js'

function fixture(fail = []) {
  const steps = []
  const step = name => () => {
    steps.push(name)
    if (fail.includes(name)) throw new Error(name)
  }
  const ended = step('end-event')
  const processorError = step('processor-error')
  const track = { onended: ended, stop: step('track') }
  const port = { onmessage: step('frame'), close: step('port') }
  const worker = {
    port,
    removeEventListener(kind, fn) {
      if (kind === 'processorerror' && fn === processorError) step('listener')()
    },
    disconnect: step('worker'),
  }
  const input = {
    inputClock: { detach: step('clock') },
    ended, processorError, worker, track,
    source: { disconnect: step('source') },
    stream: { getTracks: () => [track, { stop: step('other') }] },
    context: { close: step('context') },
    link: { cancel: step('cancel'), stop: step('stop') },
    history: [{ id: 1 }],
  }
  return { input, steps, port, track }
}

const expected = ['clock', 'listener', 'port', 'source', 'worker', 'track', 'other', 'context']

test('input teardown detaches owned handlers and never stops the independent drain', () => {
  const { input, steps, port, track } = fixture()
  releaseCaptureInput(input)
  assert.equal(track.onended, null)
  assert.equal(port.onmessage, null)
  assert.deepEqual(steps, expected)
  assert.deepEqual(input.history, [{ id: 1 }])
})

test('one failed native cleanup cannot strand a later resource', () => {
  for (const part of expected) {
    const { input, steps } = fixture([part])
    releaseCaptureInput(input)
    assert.deepEqual(steps, expected, part)
  }
})

test('startup failure, late stream after cancellation and replaced track handler', () => {
  const { input, steps, track } = fixture()
  const replacement = () => {}
  track.onended = replacement
  releaseCaptureInput({ context: input.context })
  releaseCaptureInput({})
  releaseCaptureInput({ stream: input.stream, track, ended: input.ended })
  assert.deepEqual(steps, ['context', 'track', 'other'])
  assert.equal(track.onended, replacement)
})

test('partial worklet setup and a rejected asynchronous context close', async () => {
  const { input, steps } = fixture()
  delete input.worker.port
  let caught = false
  input.context.close = () => ({
    catch(handler) {
      caught = typeof handler === 'function'
      return Promise.reject(new Error('closed')).catch(handler)
    },
  })
  releaseCaptureInput(input)
  await Promise.resolve()
  assert.equal(caught, true)
  assert.deepEqual(steps, ['clock', 'listener', 'source', 'worker', 'track', 'other'])
})

function surface() {
  return { isConnected: true, width: 91, height: 43 }
}

test('hidden, offscreen but connected, and StrictMode effect replay preserve pixels', () => {
  const view = { ...surface(), hidden: true }
  const original = { ...view }
  releaseCanvasOnUnmount(view)()
  releaseCanvasOnUnmount(view)()
  assert.deepEqual(view, original)
  assert.equal(releaseCanvasOnUnmount(null), undefined)
  assert.equal(releaseCanvasOnUnmount({ ...view, isConnected: false }), undefined)
})

test('replaced surfaces retire their own bitmap once, independently on both screens', () => {
  const desk = surface()
  const audience = surface()
  const fresh = surface()
  const disposeDesk = releaseCanvasOnUnmount(desk)
  const disposeAudience = releaseCanvasOnUnmount(audience)
  desk.isConnected = false
  disposeDesk()
  assert.deepEqual([desk.width, desk.height], [0, 0])
  Object.freeze(desk)
  disposeDesk()
  assert.deepEqual(audience, surface())
  audience.isConnected = false
  disposeAudience()
  assert.deepEqual([audience.width, audience.height], [0, 0])
  assert.deepEqual(fresh, surface())
})

test('an element reattached before passive cleanup stays drawable', () => {
  const view = surface()
  const dispose = releaseCanvasOnUnmount(view)
  view.isConnected = false
  view.isConnected = true
  dispose()
  assert.deepEqual(view, surface())
})
