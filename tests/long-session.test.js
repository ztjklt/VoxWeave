import test from 'node:test'
import assert from 'node:assert/strict'
import { collect, asNotes, editNotes, parseNotes, fieldTextLimits, liveMarkdown } from '../src/live.js'
import { retainPointSources } from '../src/corrections.js'
import { identifyTopics } from '../src/topicFlow.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { heldSection, sectionIndex, sectionGraph } from '../src/engine/longSession.js'
import { publisher, publicationRights, revoked } from '../src/engine/publication.js'
import { snapshotFor, readSnapshot } from '../src/engine/storage.js'
import { collectionHints, rebindCollections } from '../src/engine/collectionMemory.js'
import { publicMap } from '../src/publicMap.js'
import { canvasData } from '../src/sessions.js'
import { closingSummary, prepareClosing, currentClosing, allowClosing, closingDisplay,
  approvedClosing, revokeClosing } from '../src/engine/closingSummary.js'

const note = (i) => '第' + (i + 1) + '个花圃已经安装喷头'

test('分段自动组按旧出处重新核对。跨场、撤回、改稿或损坏的提示不能带回文字和图', () => {
  const src = 'data:image/png;base64,Q29sbGVjdGlvbg=='
  const live = { id: 'first', title: '沿线访问', records: [], sources: {}, outline: [],
    photos: {}, speech: 'whisper', writer: 'excerpt', autoArt: false, desk: { hideNames: true } }
  const locations = ['木桥', '小屋', '水池', '小路', '田地', '堤岸', '码头', '树丛']
  const tools = ['皮尺', '铅笔', '背包', '水桶', '照相机', '木箱']
  for (let i = 0; i < 66; i++) {
    const label = '片段 ' + (i + 1), entry = { label, topicId: 't' + (i + 1), points: [], pointSources: [] }
    for (let j = 0; j < 3; j++) {
      const row = live.records.length
      const text = locations[(i + j) % locations.length] + '旁的' + tools[(i * 3 + j) % tools.length] +
        '属于第' + (row + 1) + '个巡查小组' + (i === 0 ? '，正在清点靛蓝行李' : '，今天完成查看')
      live.records.push({ text: text + '。', recorded: true })
      entry.points.push(text)
      entry.pointSources.push(row)
    }
    live.outline.push(entry)
    live.sources[label] = entry.pointSources
  }
  live.photos[live.outline[0].label] = { src }
  const topics = live.outline.map(b => ({ id: b.topicId, label: b.label }))
  const shadow = createShadow(live.id)
  shadow.sync(live.records, topics)
  const later = { ...live, outline: live.outline.filter((_, i) => i % 2 === 0) }
  const original = projectStage(live, shadow, {}, projectStage(later, shadow))
  const snapshot = snapshotFor(live, shadow, [], [], original)
  assert.ok(snapshot.collections?.groups.length)
  assert.doesNotMatch(JSON.stringify(snapshot.collections), /[\p{Script=Han}]|data:|\/Users\//u)
  const before = sectionIndex(original.graph, original, shadow.rows)
  const saved = canvasData({ ...live, engineV2: snapshot })
  const again = createShadow(saved.id)
  again.sync(saved.records, topics, { restoring: true, snapshot: saved.engineV2 })
  const restored = projectStage(saved, again)
  const after = sectionIndex(restored.graph, restored, again.rows)
  assert.deepEqual(after.pages.map(p => p.anchor), before.pages.map(p => p.anchor))
  for (const [id, publicId] of original.publicIds) {
    if (!id.startsWith('p:r')) continue
    assert.equal(before.byId.get(publicId), after.byId.get(restored.publicIds.get(id)))
  }
  assert.doesNotMatch(JSON.stringify(restored.graph), /collections|digest|engineV2|fieldBookmark/u)
  const old = { ...snapshot }
  delete old.collections
  assert.equal(readSnapshot(live, old).checksum, snapshot.checksum)
  const bad = structuredClone(snapshot)
  bad.collections.groups[0][1] = 't999999'
  assert.equal(readSnapshot(live, bad).collections, undefined)
  assert.equal(collectionHints({ ...live, id: 'second' }, snapshot), undefined)
  assert.equal(readSnapshot({ ...live, id: 'second' }, snapshot).collections, undefined)
  const copy = rebindCollections({ ...saved, id: 'second' }, saved)
  assert.deepEqual(readSnapshot(copy, copy.engineV2).collections.groups, snapshot.collections.groups)
  assert.notEqual(copy.engineV2.collections.digest, saved.engineV2.collections.digest)
  assert.notEqual(copy.engineV2.collections.groups, saved.engineV2.collections.groups)
  assert.notEqual(copy.engineV2.collections.groups[0], saved.engineV2.collections.groups[0])
  assert.equal(collectionHints(rebindCollections({ ...saved, id: 'third', records: [] }, saved)), undefined)
  assert.equal(readSnapshot({ ...live, outline: live.outline.slice(1) }, snapshot), null)
  const hidden = { ...saved, records: saved.records.map((row, i) => i < 3 ? { ...row, withdrawn: true } : row) }
  assert.equal(readSnapshot(hidden, snapshot), null)
  const next = createShadow(hidden.id)
  next.sync(hidden.records, topics)
  const checked = projectStage(hidden, next)
  assert.doesNotMatch(JSON.stringify(checked.graph), /靛蓝行李|Q29sbGVjdGlvbg/)
})
const items = graph => graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
const recording = (count, { speakers = false, budget = false } = {}) => {
  let s = { title: '日常养护', subtitle: '', id: 'garden', records: [], outline: [], sources: {}, photos: {},
    speech: speakers ? 'whisper-speakers' : 'whisper', writer: budget ? 'deepseek' : 'excerpt' }
  const shadow = createShadow(s.id)
  for (let i = 0; i < count; i++) {
    const row = { recorded: true, text: note(i) + '。', speaker: speakers ? '讲者' + (i % 2 + 1) : '' }
    const records = [...s.records, row]
    shadow.sync(records, s.outline.map(b => ({ id: b.topicId, label: b.label })))
    const result = recordedExcerpt(budget ? { ...s, records } : s, row, i, shadow.rows)
    const outline = identifyTopics(result.outline, s.outline)
    s = { ...s, records, outline, sources: result.sources }
  }
  return { s, shadow }
}

test('录音超出旧话题容量后继续，单人、轮流发言和额度耗尽都逐句保留完整出处', () => {
  for (const options of [{}, { speakers: true }, { speakers: true, budget: true }]) {
    const { s, shadow } = recording(251, options)
    assert.ok(s.outline.length > 80)
    const indices = s.outline.flatMap(b => b.pointSources)
    assert.deepEqual(indices, s.records.map((_, i) => i))
    const text = asNotes(s.outline)
    const saved = editNotes(text, s.outline, false, fieldTextLimits)
    const edited = retainPointSources(saved, s.outline)
    assert.ok(edited.every((b, i) => s.outline[i] === b))
    assert.throws(() => parseNotes(text, [], false, fieldTextLimits), /80 个话题/u)
    assert.throws(() => editNotes(text + '\n新话题：新增内容', s.outline, false, fieldTextLimits), /可编辑已有/)
    const hidden = { ...s, desk: { hideNames: true } }
    const snapshot = snapshotFor(hidden, shadow)
    const opened = canvasData({ ...hidden, engineV2: snapshot })
    assert.equal(readSnapshot(s, snapshot), null)
    assert.deepEqual(readSnapshot(opened, snapshot).sources, snapshot.sources)
    assert.deepEqual(opened.sources, s.sources)
    assert.equal(opened.records.length, 251)
    const md = liveMarkdown(opened)
    for (const i of [0, 81, 153, 240, 250]) assert.ok(md.includes(note(i)))
    assert.doesNotMatch(md, /讲者[12]/u)
  }
  const hidden = publicMap({ title: '', outline: [{ label: '甲·131', points: ['某个要点'] }] }, true)
  assert.equal(hidden.outline[0].label, '片段 1')
})

test('追加时只复制仍在修改的末个话题。手工导入的上限保持原样', () => {
  const branches = Array.from({ length: 80 }, (_, i) =>
    Object.freeze({ label: '单元' + i, from: '记录', points: Object.freeze(['记录甲', '记录乙', '记录丙']) }))
  const slides = collect(branches, { text: '明天交付。' })
  assert.equal(slides.length, 80)
  const later = collect(branches, { recorded: true, text: '维修班已经到场。' })
  assert.equal(later.length, 81)
  assert.equal(branches.length, 80)
  const last = Object.freeze(later.at(-1))
  Object.freeze(last.points)
  const extended = collect(later, { recorded: true, text: '现在开始试压。' })
  assert.equal(extended.at(-1).points.length, 2)
  assert.equal(last.points.length, 1)
  assert.equal(extended[79], branches[79])
})

test('目录上下文复用保持先后、改名和同名歧义，不把后来的授权或名称写回过去', () => {
  const shadow = createShadow('identity')
  const a = { label: '听力', id: 't1' }
  const b = { label: '听力', id: 't2' }
  const rows = Array.from({ length: 5 }, () => ({ text: '这是今天的说明。' }))
  for (let n = 1; n <= 3; n++) shadow.sync(rows.slice(0, n), [a, b].slice(0, n))
  const context = shadow.rows
  assert.equal(context[0].topics[0], context[1].topics[0])
  assert.equal(context[1].topics, context[2].topics)
  assert.ok(Object.isFrozen(context[0].topics[0]))
  assert.equal(context[0].topics.length, 1)
  a.label = '朗读'
  shadow.sync(rows.slice(0, 4), [a, b])
  shadow.sync(rows, [b, a])
  assert.deepEqual(shadow.rows.map(r => r.topics.map(t => t.label)), [
    ['听力'], ['听力', '听力'], ['听力', '听力'], ['朗读', '听力'], ['听力', '朗读'],
  ])
  shadow.sync([{ text: '回到听力，先找主题。' }, { text: '回到听力，解释要点。' }, ...rows.slice(2)], [a, b])
  assert.equal(shadow.rows[0].decision.target?.id, 't1')
  assert.equal(shadow.rows[1].decision.reason, 'ambiguous_target')
})

test('全程证据和停讲回顾覆盖首中尾。选段、跨段引用、旧页撤销均只用当前公开内容', () => {
  const { s, shadow } = recording(251)
  const p = projectStage(s, shadow)
  const ix = sectionIndex(p.graph, p, shadow.rows)
  assert.ok(ix.pages.length > 1)
  const covered = new Set()
  for (const page of ix.pages) {
    const graph = sectionGraph(p.graph, ix, page.index)
    assert.equal(graph.sessionSection, page.index)
    assert.equal(ix.byAnchor.get(page.anchor), page.index)
    assert.equal(page.entries.length <= 48, true)
    assert.ok(items(graph).length <= 160)
    assert.doesNotMatch(JSON.stringify(graph), /sourceId|pointSources|byAnchor|pageIndex/)
    for (const m of items(graph)) covered.add(m.id)
  }
  assert.deepEqual(covered, new Set(items(p.graph).map(m => m.id)))
  const near = sectionGraph(p.graph, ix, ix.latest)
  assert.ok(items(near).some(m => m.text === note(250)))
  const earlier = items(p.graph).find(m => m.text === note(0))
  const retro = { ...p.graph, activeId: earlier.id }
  const revisit = sectionIndex(retro, p, shadow.rows)
  assert.equal(revisit.latest, 0)
  const link = { from: near.activeId, to: earlier.id, kind: 'related', label: '相关' }
  const joined = { ...p.graph, links: [...p.graph.links, link] }
  const sharedIndex = sectionIndex(joined, p, shadow.rows)
  const joint = sectionGraph(joined, sharedIndex, sharedIndex.latest)
  assert.ok(joint.links.includes(link))
  assert.ok(sharedIndex.overview.at(-1).related.includes(0))
  const entries = closingSummary(p, shadow.rows)
  const selected = new Set(entries.map(e => Math.floor(e.links[0].index * 3 / 251)))
  assert.deepEqual(selected, new Set([0, 1, 2]))
  const pages = prepareClosing(p, shadow.rows)
  const ticket = allowClosing(pages, 0)
  const closing = currentClosing(ticket, pages, p, shadow.rows, p.graph)
  const handed = sectionGraph({ ...p.graph, closing }, ix, ix.latest)
  assert.ok(approvedClosing(handed))
  assert.equal(closingDisplay(handed).entries.length, pages[0].length)
  const rights = publicationRights(s, p, shadow.rows, true, p.graph)
  const hidden = { ...s, records: s.records.map((r, i) => i === 0 ? { ...r, private: true } : r) }
  shadow.sync(hidden.records)
  const next = projectStage(hidden, shadow, {}, p)
  const update = sectionIndex(next.graph, next, shadow.rows)
  assert.ok(revoked(rights, publicationRights(hidden, next, shadow.rows, true, next.graph)))
  assert.ok(update.overview.every(b => !b.text.includes(note(0))))
  assert.equal(currentClosing(ticket, pages, next, shadow.rows, next.graph), undefined)
  assert.equal(approvedClosing(handed), false)
  const service = publisher()
  service.connect('public-display')
  const stale = service.issue({ type: 'show', data: { infinite: { graph: handed } } })
  assert.equal(stale.data.infinite.graph.closing, undefined)
  revokeClosing(ticket)
})

test('大列表可分多段，每个要点仍属于同一原始主题，短场无图形变换', () => {
  const small = { engineVersion: 2, branches: [{ id: 'v1', label: '园区', groups: [] }] }
  assert.equal(sectionIndex(small, { publicIds: new Map() }, []), undefined)
  assert.equal(sectionGraph(small, undefined, 0), small)
  const points = Array.from({ length: 361 }, (_, n) => ({ id: 'v' + (n + 2), text: '园区' + n }))
  const graph = { engineVersion: 2, branches: [
    { id: 'v1', label: '园区', groups: [{ id: 'body-v1', label: '', items: points }] },
  ], links: [], activeId: points.at(-1).id }
  const p = { publicIds: new Map(points.map((m, i) => ['p:r' + (i + 1) + ':1', m.id])) }
  const view = sectionIndex(graph, p, [])
  assert.ok(view.pages.length > 1)
  const all = []
  for (const page of view.pages) {
    const part = sectionGraph(graph, view, page.index)
    assert.equal(part.branches.length, 1)
    assert.equal(part.branches[0].id, 'v1')
    assert.ok(items(part).length <= 120)
    assert.equal(view.byAnchor.get(page.anchor), page.index)
    all.push(...items(part).map(m => m.id))
  }
  assert.deepEqual(all, points.map(m => m.id))
})

test('段间相邻点原位放大，撤销旧地址后只回到可验证的公开点或现场', () => {
  const branches = Array.from({ length: 173 }, (_, i) => ({
    id: 'v' + (i + 1), label: '区域' + (i + 1), groups: [],
  }))
  const graph = { engineVersion: 2, branches, activeId: branches.at(-1).id }
  const p = { publicIds: new Map(branches.map((b, i) => ['t' + (i + 1), b.id])) }
  const index = sectionIndex(graph, p)
  const prior = index.pages[0]
  const held = index.pages[1]
  const nearby = prior.entries.at(-1).branch.id
  const remote = prior.entries[0].branch.id
  assert.equal(heldSection(graph, index, held, nearby), held.index)
  assert.equal(heldSection(graph, index, held, remote), prior.index)
  const redacted = { ...graph, branches: branches.filter(b => b !== held.entries[0].branch) }
  const next = sectionIndex(redacted, p)
  assert.equal(heldSection(redacted, next, held, held.entries[0].branch.id), next.latest)
  assert.equal(heldSection(redacted, next, held, remote), prior.index)
})
