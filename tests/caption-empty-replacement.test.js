import test from 'node:test'
import assert from 'node:assert/strict'
import { drafts } from '../src/listen.js'
import { captionChannel } from '../src/fieldVoice.js'

const start = { id: 'turn-a', partial: '偏振镜', replace: true }
const empty = { ...start, partial: '' }
const confirmed = { id: start.id, final: '偏振镜已入库' }
const live = { outline: [], records: [] }

function stage() {
  const local = [], remote = [], wire = [], metrics = []
  const now = () => 2300
  const viewer = captionChannel(undefined, now)
  const channel = captionChannel((event) => {
    wire.push(event)
    viewer.receive(event)
  }, now)
  viewer.subscribe((event) => remote.push(event))
  channel.observeTiming((event) => metrics.push(event))
  channel.subscribe((event) => local.push(event))
  channel.configure('alpha', true)
  channel.connect(true)
  return { local, remote, wire, metrics, channel, merge: drafts(channel, () => live) }
}

function retract(stage) {
  assert.equal(stage.merge(start), start.partial)
  assert.equal(stage.merge(empty), '')
  assert.deepEqual(stage.local.at(-1), { clear: true })
  assert.deepEqual(stage.remote, stage.local)
  assert.equal(stage.channel.hold(), false)
  stage.channel.level(0.8)
  assert.equal(stage.local.length, 2)
}

test('a clear-only mock accepts the next final after an empty replacement', () => {
  const calls = []
  const merge = drafts({
    text(text, final, token) { calls.push({ text, final, token }) },
    clear(reason) { calls.push({ reason }) },
  }, () => live)
  merge(start)
  merge(empty)
  merge(confirmed)
  assert.deepEqual(calls[1], { reason: 'emptyDraft' })
  assert.equal(calls[2].text, confirmed.final)
  assert.equal(calls[2].final, true)
  assert.equal(calls[2].token, calls[0].token)
  assert.deepEqual(calls[2].token, {})
})

test('both real channels discard the old draft and accept the same turn’s checked final', () => {
  const s = stage()
  retract(s)
  const old = s.channel.timing.ticket(s.local[0])
  assert.equal(s.merge(confirmed), '')
  assert.deepEqual(s.local.map((x) => x.clear ? 'clear' : [x.text, x.final]), [
    [start.partial, false], 'clear', [confirmed.final, true],
  ])
  assert.deepEqual(s.remote, s.local)
  assert.deepEqual(s.wire, s.local)
  const fresh = s.channel.timing.ticket(s.local[2])
  assert.notEqual(fresh, old)
  s.channel.timing.frame(old, 'afterFrame', true)
  s.channel.timing.frame(fresh, 'afterFrame', true)
  assert.deepEqual(s.metrics.map((m) => m.kind), ['packet', 'clear', 'packet', 'afterFrame'])
  assert.equal(s.metrics[1].reason, 'emptyDraft')
  assert.doesNotMatch(JSON.stringify(s.metrics), /偏振镜|turn-a/u)
  assert.doesNotMatch(JSON.stringify(s.wire), /turn-a|emptyDraft|token|startMs|endMs/u)
})

test('only a new eligible packet can restore a draft, even when it repeats the earlier words', () => {
  const s = stage()
  retract(s)
  s.merge({ ...empty, partial: '  ' })
  s.merge({ ...start, checking: true })
  assert.equal(s.local.length, 2)
  s.merge(start)
  s.merge(start)
  assert.equal(s.local.length, 3)
  assert.equal(s.local[2].text, start.partial)
  assert.equal(s.local[2].final, false)
  s.merge(confirmed)
  assert.equal(s.local[3].final, true)
  assert.deepEqual(s.remote, s.local)
})

test('no reactivation after permission, scope, session, stop, reconnect or privacy changes', () => {
  for (const [label, interrupt] of [
    ['permission', ({ channel }) => { channel.configure('alpha', false); channel.configure('alpha', true) }],
    ['scope', ({ channel }) => { channel.configure('alpha', true, false); channel.configure('alpha', true) }],
    ['session', ({ channel }) => { channel.configure('beta', true); channel.configure('alpha', true) }],
    ['revoked', ({ channel }) => channel.clear('revoked')],
    ['stop', ({ merge }) => merge({ stopping: true })],
    ['reconnect', ({ merge }) => merge({ reconnecting: true })],
    ['speaker', ({ merge }) => merge(start, true)],
    ['correction', ({ merge }) => merge({ ...start, partial: '更正一下，改为十二套' })],
    ['prior reading', ({ merge }) => merge({ ...start, heard: '数量改成12套' })],
    ['pending correction', ({ merge }) => merge({ ...start, partial: '更正一下，先等等', review: true })],
    ['withheld source', ({ merge }) => merge({ ...start, partial: 'https://invalid.example' })],
    ...['private', 'withdrawn', 'replayed', 'imported', 'review', 'speakerReview', 'draft', 'captionCheck']
      .map((flag) => [flag, ({ merge }) => merge({ ...empty, [flag]: true })]),
  ]) {
    const s = stage()
    retract(s)
    interrupt(s)
    s.merge(start)
    s.merge(confirmed)
    assert.equal(s.local.length, 2, label)
    assert.deepEqual(s.remote, s.local, label)
  }
})

test('new projector joining in the blank must wait until the next turn', () => {
  const s = stage()
  retract(s)
  s.channel.connect(false)
  s.channel.connect(true)
  s.merge(confirmed)
  assert.equal(s.local.at(-1).text, confirmed.final)
  assert.equal(s.remote.length, 2)
  s.merge({ id: 'turn-b', final: '陈列架已组装' })
  assert.equal(s.remote[2].text, '陈列架已组装')
})

test('empty replacement while disabled cannot resurrect a token when enabled', () => {
  const s = stage()
  s.channel.configure('alpha', false)
  s.merge(start)
  s.merge(empty)
  s.channel.configure('alpha', true)
  s.merge(confirmed)
  assert.deepEqual([s.local, s.remote], [[], []])
})

test('a newer turn, even an empty opening, owns the stage over an older delayed final', () => {
  for (const partial of ['', '套筒']) {
    const s = stage()
    retract(s)
    s.merge({ id: 'turn-b', partial, replace: true })
    s.merge(confirmed)
    assert.equal(s.local.length, partial ? 3 : 2)
    s.merge({ id: 'turn-b', final: '套筒已锁紧' })
    assert.equal(s.local.at(-1).text, '套筒已锁紧')
    assert.deepEqual(s.remote, s.local)
    assert.ok(s.local.every((event) => event.text !== confirmed.final))
  }
})

test('empty opening and empty final of a new turn never erase the preceding final', () => {
  const s = stage()
  s.merge(confirmed)
  s.merge({ ...empty, id: 'turn-b' })
  s.merge({ id: 'turn-b', final: '' })
  assert.equal(s.local.length, 1)
  assert.equal(s.local[0].text, confirmed.final)
  assert.deepEqual(s.remote, s.local)
})

test('a mismatched clear, omitted token or cleared final cannot reopen an existing utterance', () => {
  for (const [reason, arg] of [
    ['emptyDraft', () => ({})],
    ['emptyDraft', () => undefined],
    ['emptyFinal', (t) => t],
    ['revoked', (t) => t],
    ['permission', (t) => t],
  ]) {
    const s = stage(), token = {}
    s.channel.text(start.partial, false, token)
    s.channel.clear(reason, arg(token))
    s.channel.text(confirmed.final, true, token)
    assert.equal(s.local.length, 2)
    assert.deepEqual(s.local[1], { clear: true })
    assert.deepEqual(s.remote, s.local)
  }
})

test('pending nonnumeric speech stays local pending review, never a self-confirmed edit', () => {
  const s = stage()
  retract(s)
  const partial = '更正一下，先等等'
  assert.equal(s.merge({ ...start, partial, checking: true }), partial)
  assert.equal(s.local.length, 2)
  s.merge({ ...confirmed, final: partial, captionCheck: true })
  assert.equal(s.local.length, 2)
  assert.deepEqual(s.remote, s.local)
})

test('an actual empty final ends a retracted turn without republishing any earlier text', () => {
  const s = stage()
  const token = {}
  s.channel.text(start.partial, false, token)
  s.channel.clear('emptyDraft', token)
  s.channel.clear('emptyFinal')
  s.channel.text(confirmed.final, true, token)
  assert.equal(s.local.length, 2)
  assert.deepEqual(s.remote, s.local)
  s.merge(start)
  s.merge(empty)
  s.merge({ ...confirmed, final: '' })
  assert.equal(s.local.length, 4)
  assert.deepEqual(s.remote, s.local)
  assert.deepEqual(s.local.at(-1), { clear: true })
})
