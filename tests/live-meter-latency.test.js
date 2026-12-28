import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { levelFromRms, microphoneLevel } from '../src/listen.js'

test('50 毫秒本地音量独立更新，100 毫秒识别包和停止补零保持不变', () => {
  const messages = []
  let mic
  runInNewContext(readFileSync(new URL('../src/pcm.js', import.meta.url), 'utf8'), {
    AudioWorkletProcessor: class {
      port = { postMessage: (data, transfer) => messages.push(structuredClone(data, { transfer })) }
    },
    registerProcessor(_, Worklet) {
      mic = new Worklet({ processorOptions: { meter: true } })
    },
  })
  const raw = Float32Array.from({ length: 4987 }, (_, i) =>
    i < 1200 ? 0 : i < 2400 ? -1700 / 32767 : i < 3600 ? 1.2 : Math.sin(i / 9) / 10,
  )
  for (let i = 0; i < raw.length; i += 128) {
    mic.process([[raw.subarray(i, i + 128)]])
    const n = Math.min(raw.length, i + 128)
    assert.equal(messages.length, Math.floor(n / 1200) + Math.floor(n / 2400))
  }
  mic.port.onmessage()
  assert.equal(messages.pop(), 'stop')
  const levels = messages.filter((m) => typeof m === 'number').map(levelFromRms)
  const pcm = messages.filter((m) => typeof m !== 'number')
  assert.deepEqual(pcm.map((m) => m.byteLength), [4800, 4800, 4800])
  const received = new Int16Array(pcm.flatMap((m) => [...new Int16Array(m)]))
  assert.deepEqual(received.slice(0, raw.length), Int16Array.from(raw, (v) =>
    Math.round(Math.min(1, Math.max(-1, v)) * 32767),
  ))
  assert.ok(received.slice(raw.length).every((v) => v === 0))
  assert.deepEqual(levels, [0, 0.5, 1, microphoneLevel(received.subarray(3600, 4800))])
})
