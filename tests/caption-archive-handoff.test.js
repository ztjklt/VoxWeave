import assert from 'node:assert/strict'
import test from 'node:test'
import { captionChannel } from '../src/fieldVoice.js'
import { drafts } from '../src/listen.js'

const opening = { id: 'first', partial: '庭院里的水泵' }
const update = { id: 'first', partial: '庭院里的水泵需要维护', replace: true }
const finish = { id: 'first', final: '庭院里的水泵需要维护。' }
const next = { id: 'second', partial: '检查入口的阀门' }

function fixture() {
  const local = [], sent = []
  let now = 600
  const voice = captionChannel(packet => sent.push(packet), () => now)
  voice.subscribe(packet => local.push(packet))
  const session = { outline: [], records: [] }
  const merge = drafts(voice, () => session)
  const verify = () => voice.configure('a', true, true, true)
  const verified = () => voice.configure('a', true)
  const join = () => { voice.connect(false); voice.connect(true); verify() }
  verified()
  voice.connect(true)
  merge(opening)
  assert.equal(sent[0]?.text, opening.partial)
  sent.length = 0
  return { local, sent, voice, merge, verify, verified, join, tick(ms) { now += ms } }
}

test('a clean projector reread clears the old line until a new packet, then only the presenter can continue it', () => {
  const s = fixture()
  s.join()
  assert.deepEqual(s.local.at(-1), { clear: true })
  assert.equal(s.voice.hold(), false)
  s.voice.level(0.6)
  s.verified()
  assert.equal(s.local.length, 2)
  s.merge({ ...opening, replace: true }) // a duplicate must not restore the cleared line
  assert.equal(s.local.length, 2)
  s.merge(update)
  assert.equal(s.local.at(-1).text, update.partial)
  s.merge(finish)
  assert.equal(s.local.at(-1).text, finish.final)
  assert.deepEqual(s.sent, [])
  s.merge(next)
  assert.equal(s.sent.length, 1)
  assert.equal(s.sent[0].text, next.partial)
})

test('rechecking, waiting for consent, or receiving a late update cannot extend an expired local line', () => {
  for (const [before, during, after] of [[4200, 0, 1], [14, 4186, 0], [3, 11, 4186]]) {
    const s = fixture()
    s.tick(before)
    s.join()
    s.tick(during)
    s.verified()
    s.tick(after)
    s.merge(update)
    s.merge(finish)
    assert.deepEqual(s.local.filter(p => p.text).map(p => p.text), [opening.partial])
    assert.deepEqual(s.sent, [])
    s.merge(next)
    assert.equal(s.sent[0].text, next.partial)
  }
})

test('a packet during the check, revoke, mute, session change and private utterance all retire the old token', () => {
  for (const [label, interrupt] of [
    ['arrival', s => s.merge(update)],
    ['restricted', s => s.voice.clear('revoked')],
    ['local grant', s => s.voice.configure('a', true, false, true)],
    ['mute', s => s.voice.configure('a', false, true, true)],
    ['switch', s => s.voice.configure('b', true, true, true)],
    ['private', s => s.merge({ ...update, private: true })],
    ['withdrawn', s => s.merge({ ...update, withdrawn: true })],
    ['speaker', s => s.merge({ ...update, speakerReview: true })],
    ['reconnect service', s => s.merge({ reconnecting: true })],
    ['empty', s => s.merge({ ...update, partial: '' })],
  ]) {
    const s = fixture()
    s.join()
    interrupt(s)
    s.verified()
    s.merge(finish)
    assert.deepEqual(s.local.filter(p => p.text).map(p => p.text), [opening.partial], label)
    assert.deepEqual(s.sent, [], label)
    s.merge(next)
    assert.equal(s.sent[0].text, next.partial, label)
  }
})

test('a normal archive check without a projector join still retires the current utterance', () => {
  const s = fixture()
  s.verify()
  s.verified()
  s.merge(update)
  s.merge(finish)
  assert.deepEqual(s.local.filter(p => p.text).map(p => p.text), [opening.partial])
  assert.deepEqual(s.sent, [{ clear: true }])
  s.merge(next)
  assert.equal(s.sent[1].text, next.partial)
})

test('a new turn begun during the read stays off both displays, even when older finals arrive late', () => {
  const s = fixture()
  s.join()
  s.merge(next)
  s.verified()
  s.merge(finish)
  s.merge({ id: next.id, final: '检查入口的阀门。' })
  assert.deepEqual(s.local.filter(p => p.text).map(p => p.text), [opening.partial])
  assert.deepEqual(s.sent, [])
  s.merge({ id: 'last', partial: '施工日期已定' })
  assert.deepEqual(s.sent.map(p => p.text), ['施工日期已定'])
})

test('a completed handoff grants no exception on a later unrelated archive check', () => {
  const s = fixture()
  s.join()
  s.verified()
  s.merge(update)
  s.verify()
  s.verified()
  s.merge(finish)
  assert.deepEqual(s.local.filter(p => p.text).map(p => p.text), [opening.partial, update.partial])
  assert.deepEqual(s.sent, [])
})

test('an unrenderable short guess cannot reset the original handoff deadline', () => {
  const s = fixture()
  s.join()
  s.verified()
  s.merge({ ...update, partial: 'J' })
  s.tick(4200)
  s.merge(finish)
  assert.deepEqual(s.local.filter(p => p.text).map(p => p.text), [opening.partial])
  assert.deepEqual(s.sent, [])
})

test('a retired local-only token cannot be injected into a later projector generation', () => {
  const local = [], sent = [], token = {}
  const c = captionChannel(p => sent.push(p), () => 1000)
  c.subscribe(event => local.push(event))
  c.configure('a',true)
  c.text('侧门开放', false, token)
  c.connect(true)
  c.configure('a', true, true, true)
  c.configure('a', true)
  c.text('侧门开放时间', false, token)
  c.text('请前往露台', false, {})
  c.connect(true)
  c.text('侧门已关闭', true, token)
  assert.deepEqual(sent.map(p => p.text), ['请前往露台'])
  assert.equal(local.at(-1).text, '请前往露台')
})
