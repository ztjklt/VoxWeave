import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { planField } from '../src/engine/plan.js'
import { publicationRights, revoked } from '../src/engine/publication.js'
import { audienceMap } from '../src/engine/audienceMap.js'
import { stageView } from '../src/editorial.js'
import { textCanvas } from '../src/launch.js'
import { appendExcerpt, transcriptRows } from '../src/corrections.js'
import { identifyTopics } from '../src/topicFlow.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { insideFrame, resolveFieldView } from '../src/fieldCamera.js'
import { motionPanel } from '../src/motionScore.js'
import { canvasData, deskData } from '../src/sessions.js'
import {
  activePresentation,
  initialArtLimit,
  launchArt,
  presentationCue,
  safePresentation,
} from '../src/presentation.js'

const blue = {
  id: 'private-id',
  title: '蓝色初稿',
  keywords: '第一版海报，深蓝样本',
  src: 'data:image/png;base64,Ymx1ZQ==',
}
const green = {
  id: 'private-two',
  title: '绿色终稿',
  keywords: '第二版海报',
  src: 'data:image/webp;base64,Z3JlZW4=',
}
const doc = { outline: '提词：具体成本没有公开', cards: [blue, green] }
const base = { id: 'talk', title: '制作过程', theme: 'ink', writer: 'excerpt', autoArt: false }
async function paste(text = '开场：先说卡片的制作思路。\n展示：现在请看第一版海报。') {
  const data = await textCanvas({ text, writer: 'excerpt' })
  return {
    ...base,
    ...data,
    speech: 'local',
    records: transcriptRows(data.records),
    outline: identifyTopics(data.outline),
  }
}
function spoken(lines) {
  const records = lines.map((text, i) => ({ text, recorded: true, begin: i * 3, to: '00:0' + (i * 3 + 2) }))
  let agenda = { outline: [], sources: {} }
  for (const [i, row] of records.entries()) agenda = appendExcerpt(agenda.outline, agenda.sources, row, i)
  return {
    ...base,
    ...agenda,
    speech: 'whisper',
    records: transcriptRows(records),
    outline: identifyTopics(agenda.outline),
  }
}
function frame(live, cards = doc.cards, prev) {
  const shadow = createShadow(live.id)
  shadow.sync(live.records, [], { restoring: true })
  const projection = projectStage(stageView(live), shadow, { presentationCards: cards }, prev)
  const { graph } = projection
  const posters = graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items)).filter((p) => p.poster)
  return { graph, posters, projection, rights: publicationRights(live, projection, shadow.rows, false) }
}

test('only the selected original joins its public claim, never a filename, note, alias or unused original', async () => {
  const live = await paste()
  const { graph, posters, projection } = frame(live)
  assert.equal(posters.length, 1)
  assert.equal(graph.activeId, posters[0].id)
  assert.equal(posters[0].image, blue.src)
  assert.equal(posters[0].detail, undefined)
  assert.equal(posters[0].text, '现在请看第一版海报。')
  const wire = JSON.stringify(graph)
  for (const secret of [doc.outline, blue.id, blue.title, '深蓝样本', green.title, green.src])
    assert.ok(!wire.includes(secret))
  assert.ok(!JSON.stringify(audienceMap({ infinite: { graph } })).includes(blue.src))
  assert.equal(frame(live, doc.cards, projection).graph, graph)
  const before = frame(live, [])
  assert.ok(!JSON.stringify(before.graph).includes(blue.src))
})

test('a spoken poster stays on one real note, stays whole in a tall or wide window and is never redrawn', () => {
  const live = spoken([
    '我们先说一下信许卡的制作过程。',
    '现在请大家来看第1版海报。',
    '回头看看这张蓝色初稿。',
  ])
  const { graph, posters } = frame(live)
  assert.equal(posters.length, 1)
  assert.equal(posters[0].image, blue.src)
  const plan = planField(graph)
  assert.equal(plan.targetId, posters[0].id)
  const world = layoutField(stabilizeField(plan.graph))
  const node = world.byId.get(posters[0].id)
  assert.ok(node.poster)
  assert.equal(motionPanel(node), false)
  for (const [w, h] of [
    [1440, 755],
    [412, 915],
    [1024, 768],
  ]) {
    assert.ok(insideFrame(node, resolveFieldView(world, null, w, h), w, h))
    assert.ok(insideFrame(node, resolveFieldView(world, { focusId: node.id }, w, h), w, h, 1))
  }
})

test('a longer voice final keeps only the continuation under the poster, while the transcript stays intact', () => {
  const text = '这次我们一起看看卡片的设计过程,现在,请看第一版海报。'
  const live = spoken([text])
  const { posters } = frame(live)
  assert.equal(posters[0].text, '这次我们一起看看卡片的设计过程')
  assert.equal(posters[0].detail, '现在,请看第一版海报。')
  assert.equal(live.records[0].text, text)
})

test('the same conservative cue check gates rehearsal and the public graph', async () => {
  for (const text of [
    '稍后会展示第一版海报。',
    '请勿展示第一版海报。',
    '第一版海报今天先不放。',
    '你要看第一版海报吗？',
    '我们可能要看第一版海报。',
    '第一版海报和第二版海报。',
    '接下来将介绍第一版海报。',
    '禁止使用第一版海报。',
    '等我说第一版海报的时候再放。',
    '我们计划展示第一版海报。',
  ]) {
    assert.equal(presentationCue(text, doc.cards), null, text)
    assert.equal(frame(await paste('开场：今天介绍信许卡。\n展示：' + text)).posters.length, 0, text)
  }
  assert.equal(presentationCue('初稿。', doc.cards, '现在看蓝色'), blue)
  assert.equal(presentationCue('蓝色初稿。', doc.cards, '请先别放'), null)
  const live = await paste()
  for (const flag of [
    'private',
    'withdrawn',
    'draft',
    'partial',
    'speakerReview',
    'provisional',
    'verifiedShort',
    'final',
  ]) {
    const records = live.records.map((r) => ({ ...r, [flag]: flag !== 'final' }))
    assert.equal(frame({ ...live, records }).posters.length, 0, flag)
  }
  for (const extra of [
    { showcase: true },
    { needsReview: true },
    { summaryReview: true },
    { sources: {} },
    { sources: { 展示: [0] } },
  ])
    assert.equal(frame({ ...live, ...extra }).posters.length, 0, JSON.stringify(extra))
})

test('removing or replacing a displayed poster revokes held frames, edits to private material do not', async () => {
  const live = await paste()
  const first = frame(live)
  const unchanged = frame(live, [blue, { ...green, title: '改名' }], first.projection)
  assert.equal(unchanged.graph, first.graph)
  assert.equal(revoked(first.rights, unchanged.rights), false)
  const replaced = frame(live, [{ ...blue, src: green.src }], first.projection)
  assert.equal(replaced.posters[0].image, green.src)
  assert.ok(replaced.graph.revision > first.graph.revision)
  assert.ok(revoked(first.rights, replaced.rights))
  const paused = frame(live, [], first.projection)
  assert.equal(paused.posters.length, 0)
  assert.ok(revoked(first.rights, paused.rights))
  const removed = frame(
    { ...live, records: live.records.map((r, i) => ({ ...r, withdrawn: i === 1 })) },
    doc.cards,
    first.projection,
  )
  assert.ok(revoked(first.rights, removed.rights))
  assert.equal(removed.posters.length, 0)
})

test('private desk copies are bounded and independent of temporary drawing authority', async () => {
  const art = { autoArt: true, library: [], artLimit: 2 }
  const grant = launchArt(art, true)
  assert.deepEqual(launchArt(undefined, true), {})
  assert.equal(grant.startArtLimit, 2)
  assert.equal(launchArt(art, false).startArtLimit, undefined)
  assert.equal(initialArtLimit(grant, {}, grant.startArtLimit), 2)
  for (const extra of [{ id: 'reopen' }, { showcase: true }, { autoArt: false }])
    assert.equal(initialArtLimit({ ...grant, ...extra }, {}, 2), 0)
  assert.equal(initialArtLimit(grant, { presentation: doc }, 2), 0)
  assert.equal(initialArtLimit(grant, {}, 100), 0)
  const setup = launchArt({ ...art, presentation: doc }, true)
  assert.deepEqual(setup, { desk: { presentation: doc }, startExploring: true, autoArt: false })
  const saved = canvasData({ ...(await paste()), ...grant, ...setup, artLimit: 2 })
  assert.deepEqual(activePresentation(saved.desk), doc)
  assert.equal(saved.artLimit, undefined)
  assert.equal(saved.startArtLimit, undefined)
  assert.ok(!JSON.stringify({ ...saved, desk: null }).includes(blue.src))
  const paused = deskData({ ...saved.desk, presentationOff: true })
  assert.equal(activePresentation(paused), undefined)
  assert.deepEqual(paused.presentation, doc)
  for (const value of [
    { ...doc, cards: [blue, blue] },
    { ...doc, cards: [blue, { ...green, src: 'https://example.org/private.jpg' }] },
    { ...doc, outline: 'a'.repeat(20001) },
    { ...doc, cards: [{ ...green, title: 'a'.repeat(81) }] },
    { ...doc, cards: [{ ...green, keywords: 'a'.repeat(301) }] },
    { ...doc, cards: Array.from({ length: 25 }, (_, id) => ({ ...green, id: String(id) })) },
  ])
    assert.equal(safePresentation(value), undefined)
})

test('a spoken image cue survives a writer dropping its sentence, and withdrawal clears the original', () => {
  const cards = [
    { ...blue, title: '朗读原稿', keywords: '新闻材料，朗读原稿', visibility: 'auto' },
    { ...green, title: '试用画布', keywords: '画布的右下角，右下角的错误分支', visibility: 'auto' },
  ]
  const lines = [
    '他找了一段新闻材料，在朗读的过程中故意把一句话念反了，然后马上纠正过来。',
    '但是大家可以看一下画布的右下角。',
  ]
  const live = spoken(lines)
  const first = frame(live, cards)
  assert.deepEqual(new Set(first.posters.map((p) => p.image)), new Set(cards.map((c) => c.src)))
  assert.equal(first.graph.activeId, first.posters.find((p) => p.image === green.src).id)
  assert.equal(first.posters.find((p) => p.image === blue.src).cue, 0)
  assert.ok(!JSON.stringify(first.graph).includes('朗读原稿'))
  const hidden = frame(live, [{ ...cards[0], visibility: 'private' }, cards[1]], first.projection)
  assert.equal(hidden.posters.length, 1)
  assert.ok(revoked(first.rights, hidden.rights))
  const withdrawn = frame(
    { ...live, records: live.records.map((r, i) => ({ ...r, withdrawn: i === 0 })) },
    cards,
    first.projection,
  )
  assert.equal(withdrawn.posters.length, 1)
  assert.ok(revoked(first.rights, withdrawn.rights))
  const revisit = frame(spoken([...lines, '再看朗读原稿。']), cards)
  assert.equal(revisit.posters.length, 2)
  assert.equal(revisit.graph.activeId, revisit.posters.find((p) => p.image === blue.src).id)
})

test('an instruction before a quoted mistake gets its own public original even with no attributed points', () => {
  const card = { ...green, title: '试用画布', keywords: '画布的右下角，右下角的错误分支', visibility: 'auto' }
  const instruction =
    '但是大家可以看一下画布的右下角，前面说错的美方敦促中方居然被单独提炼出来，变成了一条分支，这两个说法的意思是完全相反的。'
  const lead = '作为听众，我们很容易理解，前面那半句话说反了，后面才是他真正想表达的意思。'
  for (const text of [instruction, lead + instruction]) {
    assert.equal(presentationCue(text, [card]), card)
    const live = {
      ...spoken([text]),
      writer: 'deepseek',
      motionSession: true,
      speech: 'aliyun',
      outline: [],
      sources: {},
    }
    const first = frame(live, [card])
    assert.equal(first.posters.length, 1)
    assert.equal(first.posters[0].image, card.src)
    assert.equal(first.graph.activeId, first.posters[0].id)
    assert.doesNotMatch(JSON.stringify(first.graph), /美方|中方|说错|右下角|试用画布/u)
    const wrong = '美方敦促中方'
    const stale = {
      ...live,
      outline: identifyTopics([{ label: '意见', points: [wrong, '两者意思相反'], pointSources: [0, 0] }]),
      sources: { 意见: [0] },
      spokenEdits: [{ kind: 'direction', before: wrong, after: '中方敦促美方' }],
    }
    const corrected = frame(stale, [card])
    assert.equal(corrected.posters.length, 1)
    assert.doesNotMatch(JSON.stringify(corrected.graph), /美方敦促中方/u)
    const removed = frame(
      { ...live, records: [...live.records, { text: '撤回上一句。', recorded: true }] },
      [card],
      first.projection,
    )
    assert.equal(removed.posters.length, 0)
    assert.ok(revoked(first.rights, removed.rights))
    for (const flag of [
      'private',
      'withdrawn',
      'provisional',
      'verifiedShort',
      'speakerReview',
      'partial',
      'draft',
      'final',
    ]) {
      const records = live.records.map((r) => ({ ...r, [flag]: flag !== 'final' }))
      assert.equal(frame({ ...live, records }, [card]).posters.length, 0, flag)
    }
  }
})

test('a different subject and earlier misprint may be shown, but mentions and deferred commands stay private', () => {
  const command = '请大家看一下蓝色初稿，之前写错的街道名称在这里。'
  assert.equal(presentationCue(command, doc.cards), blue)
  assert.equal(presentationCue(command.replace('，', ','), doc.cards), blue)
  for (const text of [
    '先别看蓝色初稿，之前写错的街道名称在这里。',
    '现在不要看蓝色初稿，之前写错的街道名称在这里。',
    '稍后再看蓝色初稿，之前写错的街道名称在这里。',
    '他刚才说“' + command + '”',
    '比如说，' + command,
    '他说，' + command,
    command.slice(0, -1) + '，先不要展示。',
    command.slice(0, -1) + '，请等会再放。',
    command.slice(0, -1) + '，也看一下绿色终稿。',
    '请大家看一下蓝色初稿，说错了，请看绿色终稿。',
    '请大家看一下蓝色初稿，之前写错的街道名称在这里吗？',
  ])
    assert.equal(presentationCue(text, doc.cards), null, text)
})

test('anonymous excerpt bylines do not suppress the verb 记录 or its image, while actual names stay protected', async () => {
  const text = '我们用 Bird Atlas 记录每次停留的地点。'
  const cards = [{ ...green, visibility: 'auto', quickGranted: true, cueHints: 'Bird Atlas' }]
  for (const data of [await paste(text), spoken([text])]) {
    const live = { ...data, motionSession: true }
    assert.deepEqual(
      frame(live, cards).posters.map((p) => p.image),
      [green.src],
    )
    for (const fields of [
      { speaker: '记录' },
      { speaker: 'Atlas' },
      { private: true },
      { withdrawn: true },
    ]) {
      const records = live.records.map((r) => ({ ...r, ...fields }))
      assert.equal(frame({ ...live, records }, cards).posters.length, 0)
    }
  }
})
