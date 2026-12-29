import test from 'node:test'
import assert from 'node:assert/strict'
import { stageView } from '../src/editorial.js'
import { canvasData } from '../src/sessions.js'
import { retainUsage } from '../src/assetMemory.js'
import { planField } from '../src/engine/plan.js'
import { fieldArtView, fieldArtStage } from '../src/engine/fieldArt.js'
import { requestArtwork, ART_SETTLE_MS } from '../src/engine/artRequest.js'
import { drawingAllowed, drawingOffer, grantedProvider } from '../src/artProvider.js'
import { initialArtLimit, launchArt } from '../src/presentation.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'

const src = 'data:image/webp;base64,UklGRg=='
const label = '海上风电'
const text = '风机沿海岸排开'
const row = { text: '风机沿海岸排开。我们接着讨论另一件事。', speaker: '杨老师' }
const session = (patch = {}) => ({
  id: 'live',
  theme: 'ink',
  title: '讲述现场',
  writer: 'excerpt',
  artLimit: 1,
  records: [row],
  sources: { [label]: [0] },
  outline: [{ label, points: [text], topicId: 't1' }],
  ...patch,
})
const node = (id, label, text, extra = {}) => ({
  id,
  label,
  groups: [{ id: 'body-' + id, items: [{ id: id + 'p', text, ...extra }] }],
})
const graph = (patch = {}) => ({
  engineVersion: 2,
  revision: 1,
  theme: 'ink',
  activeId: 'bp',
  branches: [node('b', label, text)],
  ...patch,
})
const viewport = (patch = {}) => ({
  focusId: 'bp',
  visibleIds: ['b', 'bp'],
  graphRevision: 1,
  width: 1200,
  height: 800,
  ...patch,
})
const interaction = { sessionId: 'live' }
const field = (g = graph(), v = viewport(), i = interaction) => fieldArtView(g, v, i)
const stage = (s, f = field()) => fieldArtStage(stageView(s), f)
const next = (s, f) => stage(s, f).artPlan.next

test('T15 · only settled, related, visible points compete, even beyond the first four slots', () => {
  const extras = Array.from({ length: 5 }, (_, i) => ({
    topicId: 't' + (i + 2),
    label: '片段 ' + i,
    points: ['演讲正文'],
  }))
  const s = session({ outline: [...extras, ...session().outline], overview: true, page: 0 })
  const scene = next(s)
  assert.equal(scene.index, 5)
  assert.equal(scene.pointId, 'bp')
  assert.equal(scene.subject, '海上风电，风机沿海岸排开')
  assert.equal(scene.placement, 'point')
  assert.doesNotMatch(JSON.stringify(scene), /杨老师|另一件事|proof/)
  assert.equal(stage(s).artPlan.remaining, 1)
  assert.equal(stageView(s).artPlan.next, null)
  for (const f of [
    field(graph(), null),
    field(graph(), viewport({ settled: false })),
    field(graph(), viewport({ mode: { fit: true } })),
    field(graph(), viewport({ visibleIds: ['b'] })),
    field(graph(), viewport({ graphRevision: 2 })),
    field(graph(), viewport({ focusId: 'other' })),
    field(graph({ theme: 'night' })),
    ...['manual', 'held', 'blackout', 'paused', 'preview', 'projector', 'audience'].map((k) =>
      field(graph(), viewport(), { ...interaction, [k]: true }),
    ),
    field(graph(), viewport(), { role: 'audience' }),
    field(graph(), viewport(), { sessionId: 'different' }),
  ])
    assert.equal(next(s, f), null)
  const g = graph({ branches: [node('b', label, text), node('x', '会议', '讨论结论')], activeId: 'xp' })
  const v = viewport({ focusId: 'xp', visibleIds: ['b', 'bp', 'x', 'xp'] })
  assert.equal(next(s, field(g, v)), null)
  g.links = [{ from: 'xp', to: 'bp', kind: 'example' }]
  assert.equal(next(s, field(g, v)).pointId, 'bp')
  const plan = planField(g, null, v, interaction)
  assert.equal(plan.effects.art.candidates.length, 2)
  assert.doesNotMatch(JSON.stringify(plan.graph), /proof|subject|speaker|artPlan|sessionId|remaining|reason/)
  assert.equal(stageView(s).artPlan.next, null)
})

test('T15 · the visible anchor wins over an offscreen point in the same topic, no automatic cover', () => {
  const other = '水母在海底漂浮'
  const s = session({
    title: label,
    outline: [{ label, points: [other, text], topicId: 't1' }],
    records: [row, { text: other }],
    sources: { [label]: [0, 1] },
  })
  const g = graph()
  g.branches[0].groups[0].items.unshift({ id: 'other', text: other })
  assert.equal(next(s, field(g)).anchor, text)
  assert.equal(next(s, field(g)).placement, 'point')
  assert.equal(next(s, field(g, viewport({ visibleIds: ['other'] }))), null)
})

test('T15 · explicit photo, local subject and symbol precede GPT, wrong vehicle does not count', () => {
  for (const photos of [{ [label]: { src } }, { [label]: null }])
    assert.equal(next(session({ photos })), null)
  const stock = { src, caption: '海上风机', tags: ['风力涡轮机'] }
  const local = stage(session({ library: [stock] }))
  assert.equal(local.artPlan.next, null)
  assert.match(local.artPlan.reason, /素材库/)
  assert.equal(local.photos[label].src, src)
  const pictured = field(graph({ branches: [node('b', label, text, { image: src })] }))
  assert.deepEqual(retainUsage(local, null), [])
  assert.deepEqual(retainUsage(local, field()), [])
  const usage = retainUsage(local, pictured)
  assert.equal(usage.length, 1)
  assert.equal(usage[0].topic, 't1')
  assert.doesNotMatch(JSON.stringify(usage), /base64|海岸|风机/)
  const scenario = (label, text, library) =>
    next(
      session({
        outline: [{ label, points: [text] }],
        records: [{ text }],
        sources: { [label]: [0] },
        library,
      }),
      field(graph({ branches: [node('b', label, text)] })),
    )
  assert.equal(scenario('服务位置', '轮椅可在南门领取'), null)
  const car = { src, caption: '私家车', tags: ['交通', '车', '小汽车', '隧道'] }
  const train = { src, caption: '地铁', tags: ['交通', '地铁'] }
  assert.equal(scenario('交通', '末班地铁穿过隧道', [car]).anchor, '末班地铁穿过隧道')
  assert.equal(scenario('交通', '末班地铁穿过隧道', [train]), null)
})

test('T15 · denied content, questions, incomplete sources, non-visual concepts and charts spend nothing', () => {
  for (const patch of [
    { allowUpload: false },
    { allowArt: false },
    { autoArt: false },
    { needsReview: true },
    { summaryReview: true },
    { showcase: true },
    { sources: { [label]: [1] } },
    { records: [{ ...row, partial: true }] },
    { records: [{ ...row, allowUpload: false }] },
    { records: [{ ...row, speakerReview: true }] },
    { records: [row, { text: '本场内容禁止外传。' }] },
    { records: [row, { text: '不要配图。' }] },
    { records: [row, { text: '这个例子我收回。' }] },
    { records: [{ text: '海岸上并没有风机。' }] },
    { records: [{ text: '风机还未核实。' }] },
    { artLimit: 0 },
    { artLimit: 4 },
  ])
    assert.equal(next(session(patch)), null, JSON.stringify(patch))
  for (const text of [
    '团队合作',
    '希望提高风机使用效率',
    '优化风机管理',
    '想法像风机一样旋转',
    '这只是一个比方，就像海上风机',
    '海底光缆可能会出现',
    '海上风机能转动吗？',
    '风机从10台增加到20台',
  ]) {
    const g = graph({ branches: [node('b', label, text)] })
    assert.equal(
      next(session({ records: [{ text }], outline: [{ label, points: [text] }] }), field(g)),
      null,
      text,
    )
  }
})

// One explicit presenter and a read-only projector share the same mutable
// session in this simulator. The only image provider is an injected promise.
function harness() {
  let s = session(),
    theme = s.theme,
    view = field(),
    paused = false
  const gate = { current: null },
    calls = []
  const update = (patch) => {
    s = { ...s, ...patch }
  }
  const read = () => ({
    session: s,
    stage: stage(s, view),
    source: s,
    theme,
    paused,
    owner: 'presenter',
    update,
  })
  const scene = read().stage.artPlan.next
  const draw = (input, signal) => {
    assert.equal(s.artJobs.length, 1, 'reserved before provider call')
    return new Promise((resolve, reject) => calls.push({ input, signal, resolve, reject }))
  }
  const request = (opts = {}) => requestArtwork({ id: s.id, scene, theme, read, gate, draw, ...opts })
  return {
    calls,
    read,
    request,
    update,
    changeTheme: (v) => (theme = v),
    move: (v) => (view = v),
    freeze: () => (paused = true),
  }
}

test('T16 · one presenter reservation, no projector request, short allowlisted prompt and no repeat charge', async () => {
  assert.equal(ART_SETTLE_MS, 1800)
  const { calls, read, request } = harness()
  assert.equal(await request({ read: () => ({ ...read(), owner: 'audience' }) }), 'blocked')
  assert.equal(calls.length, 0)
  const pending = request()
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].input, {
    provider: 'openai',
    automatic: true,
    theme: 'ink',
    title: label + '，' + text,
    placement: 'point',
  })
  assert.equal(await request(), 'blocked')
  const reserved = read().session
  assert.ok(reserved.artJobs[0].key)
  assert.equal(reserved.artJobs[0].src, undefined)
  assert.doesNotMatch(JSON.stringify(reserved.artJobs), /杨老师|另一件事|proof|pointId/)
  assert.equal(read().stage.artPlan.remaining, 0)
  calls[0].resolve(src)
  assert.equal(await pending, 'accepted')
  assert.equal(read().stage.photos[label].src, src)
  assert.equal(read().stage.photos[label].generatedBy, 'openai')
  assert.equal(await request(), 'blocked')
  const restored = canvasData(read().session)
  assert.equal(restored.artLimit, undefined)
  assert.equal(next({ ...restored, artLimit: 2 }), null)
  assert.equal(calls.length, 1)
})

test('T16 · late replies cannot revive withdrawn, edited, moved or newly protected images', async () => {
  for (const change of [
    (h) => h.changeTheme('night'),
    (h) => h.move(null),
    (h) => h.freeze(),
    (h) => h.update({ records: [{ ...row, revision: 2 }] }),
    (h) => h.update({ records: [{ ...row, text: row.text + '后面再谈。' }] }),
    (h) => h.update({ outline: [] }),
    (h) => h.update({ allowUpload: false }),
    (h) => h.update({ artLimit: 0 }),
    (h) => h.update({ photos: { [label]: null } }),
    (h) => h.update({ library: [{ src, caption: '海上风电', tags: ['风机'] }] }),
    (h) => h.update({ autoArt: false }),
    (h) => h.update({ id: 'new-session' }),
  ]) {
    const h = harness()
    const promise = h.request()
    change(h)
    h.calls[0].resolve(src)
    assert.equal(await promise, 'stale', String(change))
    assert.equal(h.read().session.artJobs.length, 1)
    assert.equal(h.read().session.artJobs[0].src, undefined)
    assert.equal(h.calls.length, 1)
  }
})

const route = (art) => () => ({ art })
const offer = (id) => drawingOffer(['openai', 'gemini'], route(id))

test('automatic drawing stays with the provider that the presenter authorized for this launch', () => {
  assert.equal(drawingOffer(['gemini'], route('gemini')).provider, 'gemini')
  assert.equal(drawingOffer(['openai'], route('gemini')), null)
  assert.equal(drawingOffer(['gemini'], route('openai')), null)
  assert.equal(offer('local'), null)
  assert.equal(offer('deepseek').provider, 'openai')
  assert.equal(drawingAllowed(session(), route('gemini')), false, 'legacy GPT permission cannot cross providers')
  for (const id of ['gemini', 'openai']) {
    const artGrant = offer(id)
    const choice = { library: [], autoArt: true, artLimit: 2, artGrant }
    const { startArtLimit, ...data } = launchArt(choice, true)
    const live = session({ ...data, artLimit: initialArtLimit(data, {}, startArtLimit) })
    assert.equal(grantedProvider(live), id)
    assert.equal(drawingAllowed(live, route(id)), true)
    assert.equal(drawingAllowed(live, route('local')), false)
    assert.equal(drawingAllowed(live, route(id === 'gemini' ? 'openai' : 'gemini')), false)
    assert.equal(launchArt(choice, false).artGrant, undefined)
    assert.equal(initialArtLimit(live, {}, startArtLimit), 0)
    assert.equal(canvasData(live).artGrant, undefined)
    assert.equal(drawingAllowed(canvasData(live), route(id)), false)
  }
})

test('Gemini receives the approved brief once and retains its credit on restore and projection', async () => {
  const h = harness()
  h.update({ artGrant: offer('gemini') })
  const pending = h.request()
  assert.deepEqual(h.calls[0].input, {
    provider: 'gemini', automatic: true, theme: 'ink', placement: 'point', title: label + '，' + text,
  })
  h.calls[0].resolve(src)
  assert.equal(await pending, 'accepted')
  const saved = canvasData(h.read().session)
  assert.equal(saved.artJobs[0].provider, 'gemini')
  assert.equal(saved.artGrant, undefined)
  const restored = stageView(saved)
  assert.equal(restored.photos[label].generatedBy, 'gemini')
  const journal = createShadow(saved.id)
  journal.sync(saved.records)
  const output = projectStage(restored, journal).graph
  const image = output.branches.flatMap((b) => b.groups.flatMap((g) => g.items)).find((p) => p.image === src)
  assert.equal(image?.generated, true)
  assert.equal(image?.generatedBy, 'gemini')
  assert.doesNotMatch(JSON.stringify(output), /artGrant|artJobs|artLimit|artPlan/)
  h.update({ artLimit: 3, artGrant: offer('openai') })
  assert.equal(await h.request(), 'blocked')
  assert.equal(h.calls.length, 1)
})

test('switching provider cannot apply a late picture or quietly consume a new grant', async () => {
  for (const fails of [true, false]) {
    const h = harness()
    h.update({ artGrant: offer('openai') })
    const pending = h.request()
    h.update({ artGrant: offer('gemini'), artLimit: 2 })
    if (fails) h.calls[0].reject(new Error('offline'))
    else h.calls[0].resolve(src)
    assert.equal(await pending, 'stale')
    assert.equal(h.read().session.artLimit, 2)
    assert.equal(h.read().session.artJobs[0].src, undefined)
    assert.equal(await h.request(), 'blocked')
    assert.equal(h.calls.length, 1)
  }
  const h = harness()
  for (const artGrant of [null, {}, { provider: 'gemini', status: { openai: true } }, { provider: 'local' }]) {
    h.update({ artGrant })
    assert.equal(await h.request(), 'blocked')
  }
  h.update({ artGrant: offer('gemini') })
  assert.equal(await h.request({ read: () => ({ ...h.read(), authorized: false }) }), 'blocked')
  assert.equal(h.calls.length, 0)
})

test('T16 · timeout or failure consumes one reservation, pauses authorization, and ignores a late return', async () => {
  for (const failure of ['timeout', 'failed']) {
    const h = harness()
    const promise = h.request({ timeoutMs: 8 })
    if (failure === 'failed') h.calls[0].reject(new Error('offline'))
    assert.equal(await promise, failure)
    if (failure === 'timeout') assert.equal(h.calls[0].signal.aborted, true)
    h.calls[0].resolve(src)
    const { session: s } = h.read()
    assert.equal(s.artLimit, 0)
    assert.equal(s.artJobs.length, 1)
    assert.equal(s.artJobs[0].src, undefined)
    h.update({ artLimit: 2 })
    assert.equal(await h.request(), 'blocked')
    assert.equal(h.calls.length, 1)
  }
})
