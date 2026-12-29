import test from 'node:test'
import assert from 'node:assert/strict'
import { captionChannel } from '../src/fieldVoice.js'
import { drafts } from '../src/listen.js'
import { createShadow } from '../src/engine/adapters.js'
import { spokenRevision } from '../src/engine/spokenEdits.js'
import { projectStage } from '../src/engine/project.js'
import * as publication from '../src/engine/publication.js'

// The turn following the correction may start while the former truth is
// still visible. Delay only the semantic update, as a live reply might.
function session(kind = 'direction', early = false) {
  let ms = 0
  const received = [], local = [], wire = []
  const diagnostics = []
  const remote = captionChannel(null, () => ms)
  const host = captionChannel(data => { wire.push(data); remote.receive(data) }, () => ms)
  host.observeTiming(e => diagnostics.push(e))
  remote.subscribe(e => received.push(e))
  host.subscribe(e => local.push(e))
  host.configure('live/on', true)
  host.connect(true)
  const shadow = createShadow('live')
  let live = {
    id: 'live', theme: 'ink', title: '演练', speech: 'aliyun', writer: 'deepseek',
    outline: [{ label: '库存', topicId: 't1', points: ['南仓库存42件', '北仓库存42件'], pointSources: [0, 1] }],
    sources: { 库存: [0, 1] }, records: [],
  }
  const merge = drafts(host, () => live)
  const rights = () => publication.publicationRights(live, projectStage(live, shadow), shadow.rows, false)
  const say = text => {
    const at = live.records.length
    merge({ id: 'source-' + at, final: text })
    live = { ...live, records: [...live.records, { text, recorded: true }] }
    shadow.sync(live.records)
    return spokenRevision(live, [at], shadow.rows)
  }
  const draft = (text, extra) => merge({ id: 'next', partial: text, ...extra })
  const finish = text => merge({ id: 'next', final: text })
  say('南仓库存42件。')
  say('北仓库存42件。')
  if (kind === 'direction') say('南站通知北站，北站通知南站。')
  if (kind === 'answer') {
    const first = say('南仓改为56件。')
    live = { ...live, ...first }
    say('现在哪个仓库存还是42件？')
  }
  if (early) draft('现在')
  const latest = say({
    direction: '前半句说反了，后面才对。', value: '南仓改为56件。',
    answer: '对，是北仓，南仓已经改成56件了。',
  }[kind])
  assert.equal(latest?.spokenEdits?.at(-1).kind, kind)
  const previous = rights()
  if (!early) draft('现在')
  function commit(patch, delay = 75) {
    ms += delay
    live = { ...live, ...latest }
    const next = rights()
    patch?.(previous, next, live)
    assert.equal(publication.revoked(previous, next), true)
    const origin = publication.priorCaptionEdit(previous, next, live, shadow.rows)
    if (origin) host.retirePrevious(origin)
    else host.clear('revoked')
    return origin
  }
  return { draft, finish, commit, host, local, received, wire, diagnostics }
}
test('订正到达时旧显示立即消失，已独立开始的新话轮继续，不转交旧原文或身份', () => {
  for (const kind of ['direction', 'answer', 'value']) for (const delay of [0, 61, 75, 87, 300, 1850]) {
    const s = session(kind)
    assert.equal(s.received.at(-1).text, '现在')
    const n = s.wire.length
    s.commit(null, delay)
    assert.equal(s.diagnostics.at(-1).reason, 'priorEdit')
    assert.deepEqual(s.received.at(-1), { clear: true })
    s.draft('重新开始')
    s.finish('现在重新开始。')
    const tail = s.wire.slice(n)
    assert.deepEqual(tail.map(e => e.text), [undefined, '现在重新开始', '现在重新开始。'], kind)
    assert.equal(tail.at(-1).final, true)
    assert.deepEqual(s.received, s.local)
    assert.doesNotMatch(JSON.stringify(tail), /source|prior|record|token|speaker|live|南仓|北站/u)
  }
})
test('早于订正开启或身份不明、撤权、私有、归属不一致仍必须封住整轮', () => {
  const changes = [
    (a,b) => { b.hidden = true }, (a,b) => { b.id = 'other' }, (a,b) => { b.failed = true },
    a => { a.posters.set('x', 'old') }, a => { a.resources.set('x', 'old') },
    a => { a.equations.set('x', { text: 'old' }) }, a => { a.sources.set('missing', 2) },
    (a,b,o) => { o.records.at(-1).private = true },
    (a,b,o) => { o.records.at(-1).speakerReview = 'short' },
    (a,b,o) => { o.spokenEdits.at(-1).revision++ },
    (a,b,o) => { o.spokenEdits.at(-1).manual = true },
    (a,b,o) => { o.spokenEdits.at(-1).sourceId = 'unknown' },
  ]
  for (const patch of [null, ...changes]) {
    const s = session('direction', !patch)
    s.commit(patch)
    s.draft('不能复活')
    s.finish('现在不能复活。')
    assert.deepEqual(s.received.at(-1), { clear: true })
  }
})
test('订正后的首包到来之前撤权、隐私或暂停，不能恢复本轮或前句', () => {
  for (const remove of [
    s => s.host.clear('revoked'),
    s => { s.host.configure('live/on', false); s.host.configure('live/on', true) },
    s => s.draft('仅供内部，禁止公开', { private: true }),
    s => s.draft('暂停', { speakerReview: 'change' }),
  ]) {
    const s = session()
    s.commit()
    remove(s)
    s.draft('继续')
    s.finish('现在继续。')
    assert.deepEqual(s.received.at(-1), { clear: true })
  }
})
