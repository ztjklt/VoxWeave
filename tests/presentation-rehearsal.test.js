import test from 'node:test'
import assert from 'node:assert/strict'
import { beginRehearsal } from '../src/presentationRehearsal.js'
import { microphoneLink } from '../src/recording.js'

test('rehearsal must not open the microphone for unsupported services or a missing short-term upload grant', () => {
  for (const service of ['aliyun', 'openai', 'gemini', '', undefined]) {
    assert.throws(() => beginRehearsal({ service, open: assert.fail }), /确认/u)
  }
})
test('preflight sends only the selected vocabulary, reports live metadata, raw and displayed text, and cancels safely', () => {
  let args,
    closed = 0
  const events = []
  const hints = 'Bright River,海图'
  const rehearsal = beginRehearsal({
    service: 'aliyun',
    approved: true,
    hints,
    open(...values) {
      args = values
      return {
        cancel() {
          closed++
        },
      }
    },
    report: (v) => events.push(v),
    finish: assert.fail,
  })
  assert.equal(args[1], hints)
  assert.equal(args[5], false)
  assert.deepEqual(args[7](), { hints, recent: [], outline: [] })
  assert.equal(args[8], false)
  assert.deepEqual(args[9], { rehearsal: true })
  const send = args[2]
  const decoding = { connected: true, terms: ['海图'], hotwords: ['海图'] }
  send({ meta: { decoding } })
  send({ ready: true })
  send({ final: '保密信息', private: true })
  send({ partial: '这是海' })
  send({ final: '这是海图', heard: '这是海徒', spellings: [{ name: '海图' }] })
  assert.deepEqual(events, [
    { decoding },
    { state: 'listening' },
    { restricted: true },
    { partial: '这是海' },
    { final: '这是海图', heard: '这是海徒', spellings: [{ name: '海图' }] },
  ])
  rehearsal.cancel()
  rehearsal.cancel()
  send({ final: '晚到' })
  assert.equal(events.length, 5)
  assert.equal(closed, 1)
})
test('only the short rehearsal link requests isolation, and it cannot enable animations or secondary review', () => {
  const ws = globalThis.WebSocket,
    location = globalThis.location
  let instance
  try {
    globalThis.location = { protocol: 'http:', host: 'localhost:5151' }
    globalThis.WebSocket = class {
      constructor(url) {
        this.url = url
        this.frames = []
        instance = this
      }
      send(data) {
        this.frames.push(data)
      }
      close() {}
    }
    const link = microphoneLink({
      service: 'whisper',
      hints: 'Bright River',
      rehearsal: true,
      finish: assert.fail,
    })
    try {
      assert.equal(
        instance.url,
        'ws://localhost:5151/api/forma/listen?provider=whisper&rehearsal=1&live=1&review=0',
      )
      instance.onopen()
      assert.deepEqual(instance.frames, ['Bright River', 'animation:0'])
    } finally {
      link.cancel()
    }
  } finally {
    globalThis.WebSocket = ws
    if (location === undefined) delete globalThis.location
    else globalThis.location = location
  }
})
