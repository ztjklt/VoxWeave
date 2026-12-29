import assert from 'node:assert/strict'
import test from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { microphoneLink } from '../src/recording.js'
import { captionChannel } from '../src/fieldVoice.js'
import { drafts } from '../src/listen.js'

function capture(t, service = 'whisper') {
  const sockets = [], received = [], published = [], timing = []
  const voice = captionChannel(e => published.push(e))
  voice.observeTiming(row => timing.push(row))
  voice.configure('isolated', true)
  voice.connect(true)
  const merge = drafts(voice, () => ({ records: [], outline: [] }))
  const link = microphoneLink({
    service, delays: [0],
    start() {},
    finish() {},
    connect() {
      const socket = {
        readyState: 1,
        close() { this.readyState = 3 },
        send() {},
        reply(value) { this.onmessage({ data: JSON.stringify(value) }) },
      }
      sockets.push(socket)
      return socket
    },
    report(item) {
      if (item.final) received.push(item)
      merge(item)
    },
  })
  t.after(() => link.cancel())
  sockets[0].reply({ ready: true })
  return {
    sockets, received, published, timing,
    frame(n) { for (let i = 0; i < n; i++) link.frame(i) },
    packets: () => timing.filter(row => row.kind === 'packet'),
  }
}

test('单人本机收讫只记录整帧边界，原始结果、投影和发言尾音保持独立', t => {
  const c = capture(t)
  const ws = c.sockets[0]
  c.frame(3)
  ws.reply({ id: 'one', partial: '下周开', replace: true })
  const item = { id: 'one', at: 0.1, ack: 3, final: '下周开放。' }
  ws.reply(item)
  const rows = c.packets()
  assert.equal(rows.length, 2)
  assert.equal(rows[0].ackBoundaryMs, undefined)
  assert.equal(rows[1].startMs, 100)
  assert.equal(rows[1].ackBoundaryMs, 300)
  assert.equal(rows[1].endMs, undefined)
  assert.deepEqual(c.received, [item])
  assert.equal(c.published.filter(e => e?.final).length, 1)
  assert.doesNotMatch(JSON.stringify(c.published), /ack|audioSpan|startMs|endMs|one/)
  assert.doesNotMatch(JSON.stringify(c.timing), /下周|one/)
})

test('本机收讫必须属于已发送的新增完整帧，不能取代服务端时间或记录越界值', t => {
  const c = capture(t)
  const ws = c.sockets[0]
  c.frame(6)
  for (const ack of [-1, 0, 1.5, '2', 7])
    ws.reply({ id: 'm' + ack, final: '大门已经打开。', at: 0, ack })
  ws.reply({ id: 'a', at: .2, final: '大门已经打开。', ack: 1 })
  ws.reply({ id: 'b', at: 0, final: '大门已经打开。', ack: 1 })
  ws.reply({ id: 'c', at: .1, final: '大门已经打开。', ack: 4, to: .36 })
  ws.reply({ id: 'd', at: .4, final: '大门已经打开。', ack: 5, audioSpan: { endMs: 460 } })
  ws.reply({ id: 'e', at: .5, final: '大门已经打开。', ack: 6, private: true })
  const rows = c.packets()
  assert.equal(rows.length, 9)
  assert.equal(rows.at(-2).endMs, 360)
  assert.equal(rows.at(-1).endMs, 460)
  assert.ok(rows.every(row => row.ackBoundaryMs === undefined))
})

test('重连时丢弃重播字幕的计时，下一句使用本次采音的绝对帧数，旧连接不得重复投影', async t => {
  const c = capture(t)
  const first = c.sockets[0]
  c.frame(4)
  first.reply({ id: 'one', at: 0, ack: 2, final: '大门开了。' })
  first.onclose()
  c.frame(1)
  await wait(10)
  const next = c.sockets[1]
  next.reply({ ready: true })
  first.reply({ id: 'late', at: .2, ack: 3, final: '旧连接迟到。' })
  next.reply({ id: 'two', at: 0, ack: 3, final: '断线续录。' })
  c.frame(1)
  next.reply({ id: 'three', at: .3, ack: 4, final: '入口在北边。' })
  assert.deepEqual(c.packets().map(p => [p.startMs, p.ackBoundaryMs, p.endMs]), [
    [0, 200, undefined], [500, 600, undefined],
  ])
  assert.equal(c.received.length, 3)
  assert.equal(c.received[1].replayed, true)
  assert.equal(c.received[2].at, .5)
  assert.equal(c.published.filter(e => e?.final).length, 2)
  assert.doesNotMatch(JSON.stringify(c.published), /旧连接|续录|ackBoundary/)
})

test('分人版优先保留原始定稿段，其他识别方不能伪造本机收讫时钟', t => {
  for (const service of ['whisper-speakers', 'aliyun']) {
    const c = capture(t, service)
    c.frame(3)
    c.sockets[0].reply({ id: 'one', at: .1, to: .19, ack: 2, final: '上午开门。', speaker: 1 })
    c.sockets[0].reply({ id: 'two', at: .2, ack: 3, audioSpan: { ackBoundaryMs: 321 }, final: '售票暂停。' })
    assert.deepEqual(c.packets().map(p => [p.endMs, p.ackBoundaryMs]), [
      [190, undefined], [undefined, undefined],
    ])
  }
})
