import test from 'node:test'
import assert from 'node:assert/strict'
import { microphoneLink } from '../src/recording.js'

function linkFor(t, service) {
  const outputs = []
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const link = microphoneLink({
    service, hints: '上场用词', delays: [50, 100, 150], start() {}, finish() {}, report() {},
    connect() {
      const sent = []
      const ws = {
        readyState: 0,
        close() { this.readyState = 3 },
        send: (message) => sent.push(message),
        start() {
          this.readyState = 1
          this.onopen()
          this.onmessage({ data: JSON.stringify({ ready: true }) })
        },
        sent,
      }
      outputs.push(ws)
      return ws
    },
  })
  t.after(() => link.cancel())
  outputs[0].start()
  assert.deepEqual(outputs[0].sent, ['上场用词', 'animation:0'])
  return { link, outputs }
}

for (const service of ['whisper', 'whisper-speakers']) {
  test(service + ' 在断线期间收到替换、撤回及空值，重连只传最新合法词表', (t) => {
    const { link, outputs } = linkFor(t, service)
    link.updateContext({ hints: '改动之前', recent: [{ text: '禁止重放' }] })
    outputs[0].onclose()
    link.updateContext({ hints: '最新词表', outline: [{ label: '不能留存' }] })
    for (const invalid of [null, [], { hints: 1 }, { hints: null }, Object.create({ hints: '继承' }),
      { hints: '长'.repeat(601) }, { hints: '\u0000' }, { theme: 'ink' }]) link.updateContext(invalid)
    t.mock.timers.tick(50)
    outputs[1].start()
    assert.deepEqual(outputs[1].sent, ['最新词表', 'animation:0'])
    outputs[1].onclose()
    link.updateContext({ hints: '' })
    t.mock.timers.tick(100)
    outputs[2].start()
    assert.deepEqual(outputs[2].sent, [' ', 'animation:0'])
    outputs[2].onclose()
    t.mock.timers.tick(150)
    link.updateContext({ hints: '新词条' })
    assert.deepEqual(outputs[3].sent, [])
    outputs[3].start()
    assert.deepEqual(outputs[3].sent, ['新词条', 'animation:0'])
  })
}
test('云端链路不重放提示词或音频，也不会因设置了重连延时而自动重连', (t) => {
  const { link, outputs } = linkFor(t, 'aliyun')
  outputs[0].onclose()
  link.updateContext({ hints: '新词表' })
  t.mock.timers.tick(1000)
  assert.equal(outputs.length, 1)
  assert.deepEqual(outputs[0].sent, ['上场用词', 'animation:0'])
})
