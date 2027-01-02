import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { syncBuiltinESMExports } from 'node:module'
import processModule from 'node:child_process'
import { PassThrough } from 'node:stream'
import { setImmediate } from 'node:timers/promises'
import test from 'node:test'
import { createWorker, localNonSpeech } from '../server/local.js'
import { connectSpeech } from '../server/speech.js'

function pcm(frames, sample) {
  const raw = Buffer.alloc(frames * 4800)
  for (let i = 0; i < raw.length / 2; i++)
    raw.writeInt16LE(Math.round(sample(i, i / 24000)), i * 2)
  return raw
}

function noise() {
  let state = 183775
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296 - .5
  }
}

const sine = (hz, t) => Math.sin(2 * Math.PI * hz * t)
const silence = n => Buffer.alloc(n * 4800)
const answer = (i, t) => {
  const hz = i < 2400 ? 190 : 210
  return 2100 * sine(hz, t) + 630 * sine(2 * hz, t)
}
const signals = {
  constant: () => 0,
  bias: () => 1700,
  impulse: i => i === 45 ? 27000 : 0,
  hum: (_i, t) => 1800 * sine(60, t),
  tone: (_i, t) => 2100 * sine(360, t),
}

test('deterministic silence, bias, an isolated pulse, steady tones and bounded uniform noise', () => {
  for (const frames of [5, 10, 28, 45, 60]) {
    const random = noise()
    for (const make of [...Object.values(signals), () => 7800 * random()]) {
      const raw = pcm(frames, make)
      const copy = Buffer.from(raw)
      assert.ok(localNonSpeech(raw))
      assert.ok(localNonSpeech(Buffer.concat([silence(3), raw, silence(8)])))
      assert.deepEqual(raw, copy)
    }
  }
})

test('preserve short answers, changes of pitch and phase, weak harmonics and possible far-field speech', () => {
  for (const n of [2, 5, 35]) {
    for (const make of [
      answer,
      (_i, t) => 120 * sine(173, t) + 42 * sine(346, t),
      (_i, t) => 3000 * sine(100, t) + 60 * sine(200, t),
      (_i, t) => 3000 * Math.sin(2 * Math.PI * (120 * t + t * t)),
      (i, t) => 3000 * Math.sin(2 * Math.PI * 150 * t + (i >= n * 1200 ? .7 : 0)),
      (_i, t) => 630 * sine(137, t) * (1 + .5 * sine(4, t)),
    ]) {
      const line = pcm(n, make)
      assert.equal(localNonSpeech(line), '')
      assert.equal(localNonSpeech(Buffer.concat([silence(3), line, silence(9)])), '')
      assert.equal(localNonSpeech(Buffer.concat([line, silence(8), line])), '')
    }
  }
  const random = noise()
  const mixed = pcm(40, (i, t) => 7800 * random() + (i >= 48000 && i < 52800 ? 450 * sine(143, t) : 0))
  assert.equal(localNonSpeech(mixed), '')
  for (const invalid of [null, undefined, Buffer.alloc(0), Buffer.alloc(4799)]) assert.equal(localNonSpeech(invalid), '')
})

// Stub only the process boundary. Exercise the actual worker write, local
// segmenter, draft scheduler and final/review events without a speech model.
function localStub(t) {
  const writes = []
  const stub = t.mock.method(processModule, 'spawn', () => {
    const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough() })
    child.kill = () => {
      child.stdout.end()
      child.emit('close', 0)
    }
    child.stdin.on('data', line => {
      const { mode } = JSON.parse(line)
      writes.push(mode)
      child.stdout.write(JSON.stringify({ text: '应答' + writes.length }) + '\n')
    })
    queueMicrotask(() => child.stdout.write('{"ready":true}\n'))
    return child
  })
  syncBuiltinESMExports()
  t.after(() => {
    stub.mock.restore()
    syncBuiltinESMExports()
  })
  return writes
}

for (const provider of ['whisper', 'whisper-speakers']) {
  test(provider + ' keeps empty acknowledgements and resumes all local modes on a brief reply', async t => {
    const writes = localStub(t)
    for (const [label, raw] of [
      ['steady', pcm(6, signals.tone)],
      ['constant', pcm(6, signals.bias)],
      ['voice', pcm(8, answer)],
      ['hum', pcm(6, signals.hum)],
      ['strong hum', pcm(6, (_i, t) => 3400 * sine(60, t))],
      ['voice', pcm(8, answer)],
    ]) {
      writes.length = 0
      const bus = new EventEmitter(), events = []
      bus.readyState = 1
      bus.send = data => events.push(JSON.parse(data))
      bus.close = () => {
        if (bus.readyState !== 1) return
        bus.readyState = 3
        bus.emit('close')
      }
      t.after(() => bus.close())
      const done = once(bus, 'close')
      connectSpeech(bus, {}, provider, '', undefined, {
        worker: createWorker, preview: true, review: true, rehearsal: true,
      })
      await setImmediate()
      for (let i = 0; i < raw.length; i += 4800) {
        bus.emit('message', raw.subarray(i, i + 4800), true)
        await setImmediate()
      }
      bus.emit('message', Buffer.from('stop'), false)
      await done
      // With no pre-roll the ordinary adaptive segmenter already rejects
      // the weaker hum. A stronger hum reaches both workers.
      const expected = provider === 'whisper' && label === 'hum' ? [] : [raw.length / 4800]
      assert.deepEqual(events.filter(e => 'final' in e).map(e => e.ack), expected, label)
      assert.deepEqual(events.at(-1), { end: true })
      if (label === 'voice') {
        assert.deepEqual(writes, ['draft', 'final', 'review'])
        assert.ok(events.some(e => e.partial))
        assert.ok(events.some(e => e.final))
        assert.ok(events.some(e => e.review))
      } else {
        assert.deepEqual(writes, [])
        assert.ok(!events.some(e => e.partial || e.final || e.review))
      }
    }
  })
}
