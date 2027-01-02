// 人工构造的包、强度和单调时钟。无设备、计时器、子进程或外部发送。
import test from 'node:test'
import assert from 'node:assert/strict'

const source = name => import(new URL('../src/' + name, import.meta.url))
const { captionChannel } = await source('fieldVoice.js')
const { cadence, accentByVoice } = await source('motion/cadence.js')

function channels() {
  let now = 100
  const local = [], wire = [], remote = []
  const receiver = captionChannel(undefined, () => now)
  receiver.subscribe(e => remote.push(e))
  const sender = captionChannel(e => {
    wire.push(e)
    receiver.receive(JSON.parse(JSON.stringify(e)))
  }, () => now)
  sender.subscribe(e => local.push(e))
  sender.configure('turn-A', true)
  sender.connect(true)
  return { sender, receiver, local, wire, remote, at: t => { now = t } }
}

test('暂停只续期。清空、过期和撤回都不能以 hold、音量或旧定稿恢复', () => {
  const { sender, receiver, local, wire, remote, at } = channels()
  const token = {}
  sender.text('83元', false, token)
  at(180)
  sender.level(0.25)
  at(240)
  assert.equal(sender.hold(), true)
  const before = [
    { text: '83元', final: false, serial: 1, expires: 4300 },
    { level: 0.25 },
    { hold: true, serial: 1, expires: 4440 },
  ]
  assert.deepStrictEqual(wire, before)
  sender.clear('revoked')
  sender.clear('revoked')
  assert.equal(sender.hold(), false)
  at(330)
  sender.level(1)
  sender.text('84元', true, token)
  const next = {}
  sender.text('。', false, next)
  at(4530)
  assert.equal(sender.hold(), false)
  receiver.receive(before[0])
  receiver.receive(before[2])
  const expected = [...before, { clear: true }, { text: '。', final: false, serial: 2, expires: 4530 }]
  for (const events of [local, wire, remote]) assert.deepStrictEqual(events, expected)
})

test('切断再接入只从下个 token 对外发送，权限恢复也不复活旧 token', () => {
  const { sender, wire, local, remote, at } = channels()
  const a = {}, b = {}
  sender.text('甲', false, a)
  sender.connect(false)
  sender.text('甲乙', false, a, '甲')
  sender.connect(true)
  sender.text('甲乙丙', true, a)
  assert.equal(local.length, 3)
  assert.deepStrictEqual(wire, [{ text: '甲', final: false, serial: 1, expires: 4300 }])
  at(300)
  sender.text('丁', false, b)
  sender.configure('turn-A', false)
  sender.configure('turn-A', true)
  sender.text('丁戊', true, b)
  sender.text('己', true, {})
  assert.deepStrictEqual(wire.slice(1), [
    { text: '丁', final: false, serial: 2, expires: 4500 },
    { clear: true },
    { text: '己', final: true, serial: 3, expires: 2650 },
  ])
  assert.deepStrictEqual(remote, wire)
})

test('撤回前句时清掉带出的上一行。只有已登记的后一句可继续', () => {
  for (const linked of [true, false]) {
    const { sender, wire, remote } = channels()
    const prior = { recorded: true }, next = {}
    sender.text('83元', true, {})
    sender.text('复核', false, next)
    if (linked) sender.follows(next, prior)
    sender.retirePrevious(prior)
    assert.equal(sender.hold(), false)
    sender.text('复核结束', true, next)
    assert.deepStrictEqual(wire, [
      { text: '83元', final: true, serial: 1, expires: 2450 },
      { text: '复核', final: false, serial: 2, expires: 4300 },
      { clear: true },
      ...(linked ? [{ text: '复核结束', final: true, serial: 2, expires: 2450 }] : []),
    ])
    assert.deepStrictEqual(remote, wire)
  }
})

test('缺样、实测平稳、突强、清空、改口和长间隔各自独立。缺样不写 sampled', () => {
  function meter(last) {
    const m = cadence()
    m.packet(0, 0, true)
    if (last !== undefined) {
      for (const t of [60, 120, 180]) m.level(0.25, t)
      m.level(last, 240)
    }
    return m
  }
  const absent = meter().packet(300, 2)
  const flat = meter(0.25).packet(300, 2)
  const strong = meter(0.875).packet(300, 2)
  assert.deepStrictEqual(absent, { stress: 0, pace: 0.9375 })
  assert.deepStrictEqual(flat, { stress: 0, pace: 0.9375, sampled: true })
  assert.deepStrictEqual(strong, { stress: 1, pace: 0.9375, sampled: true })
  const stopped = meter(0.875)
  stopped.clear()
  assert.deepStrictEqual(stopped.packet(300, 2), { stress: 0, pace: 1 })
  assert.deepStrictEqual(meter(0.875).packet(300, 0, true), { stress: 0, pace: 1 })
  assert.deepStrictEqual(meter(0.875).packet(900, 2), { stress: 0, pace: 1 })
  const first = { word: '釉层', offset: 0 }, tail = { word: '纹理', offset: 2 }
  const words = { visible: [[first, tail]], tail, accent: tail }
  const change = { from: 2, until: 4, append: true }
  const select = beat => accentByVoice(words, change, beat.stress, beat.sampled).accent
  assert.equal(select(absent), tail)
  assert.equal(select(flat), first)
  assert.equal(select(strong), tail)
})
