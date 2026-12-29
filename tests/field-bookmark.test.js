import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { snapshotFor } from '../src/engine/storage.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { bookmarkTarget, layoutLocks } from '../src/fieldCamera.js'
import { fieldVisit, packFieldBookmark, readFieldBookmark, rebindFieldBookmark, selectedSection,
  restoreFieldBookmark, restoreSectionVisit, recoverSectionBookmark } from '../src/fieldBookmark.js'
import { canvasData } from '../src/sessions.js'
import { publicMap } from '../src/publicMap.js'
import { canvasBackup, readCanvasBackup } from '../src/backupFile.js'

function build() {
  const data = {
    id: 'field-first', title: '讨论', writer: 'deepseek', records: [], outline: [], sources: {},
    photos: { 码头: { src: 'data:image/png;base64,AQ==' } },
  }
  const shadow = createShadow(data.id)
  let graph, projection
  function speak(label, ...points) {
    const index = data.records.length
    const topicId = 't' + data.outline.length
    let row = data.outline.find((v) => v.label === label)
    if (!row) {
      row = { topicId, label, points: [], pointSources: [] }
      data.outline.push(row)
      data.sources[label] = []
    }
    data.records.push({ recorded: true, text: points.join('，') + '。', begin: index * 5, end: index * 5 + 4 })
    row.points.push(...points)
    row.pointSources.push(...points.map(() => index))
    data.sources[label].push(index)
    shadow.sync(data.records, data.outline.map((r) => ({ id: r.topicId, label: r.label })))
    projection = projectStage(data, shadow, {}, projection)
    graph = stabilizeField(projection.graph, graph)
  }
  speak('码头', '码头完成安全巡查', '检查记录已经归档')
  speak('码头', '交接班由现场人员负责')
  speak('步道', '步道正在恢复通行')
  speak('码头', '下周进行复查')
  data.engineV2 = snapshotFor(data, shadow, [], [], projection)
  const target = projection.publicIds.get('p:r4:1')
  const view = { anchor: { ids: [target], primaryId: target, padding: 0.16, revision: 1 } }
  data.fieldBookmark = packFieldBookmark(data, { graph, projection, view, primary: target })
  return { data, projection, graph, target, view }
}

function restore(data) {
  const shadow = createShadow(data.id)
  shadow.sync(data.records, data.outline.map((r) => ({ id: r.topicId, label: r.label })),
    { restoring: true, snapshot: data.engineV2 })
  const projection = projectStage(data, shadow)
  const book = restoreFieldBookmark(data.fieldBookmark, projection, projection.graph)
  const graph = stabilizeField({ ...projection.graph, placements: book.placements, slots: book.slots })
  return { projection, graph, view: book.view }
}

test('重新投影要依结构地址找回分支和手选框，不能依赖原公开序号', () => {
  const { data, projection, graph, target } = build()
  const next = restore(canvasData(data))
  const current = next.projection.publicIds.get('p:r4:1')
  assert.ok(current && target)
  assert.notEqual(target, current)
  assert.equal(next.view.anchor.primaryId, current)
  const before = layoutField(graph), after = layoutField(next.graph)
  for (const [actual, id] of projection.publicIds) {
    const a = before.byId.get(id), b = after.byId.get(next.projection.publicIds.get(actual))
    if (a) assert.deepEqual([b.label, b.x, b.y, b.cue], [a.label, a.x, a.y, a.cue])
  }
  assert.ok(!JSON.stringify(data.fieldBookmark).includes('码头'))
  assert.equal(publicMap(data).fieldBookmark, undefined)
})

test('撤回、改名、其他场次与失效快照不借用取景，导出的本机副本互不串改', () => {
  const { data, graph, projection, target } = build()
  const source = data.fieldBookmark
  for (const changes of [
    { id: 'other' }, { engineV2: null }, { needsReview: true },
    { records: data.records.map((r, i) => i ? r : { ...r, withdrawn: true }) },
    { outline: data.outline.map((r, i) => i ? r : { ...r, label: '改名' }) },
  ]) assert.equal(canvasData({ ...data, ...changes }).fieldBookmark, undefined)
  const fork = rebindFieldBookmark({ ...data, id: 'fork' }, data)
  assert.equal(canvasData(fork).fieldBookmark.id, 'fork')
  assert.equal(source.id, data.id)
  fork.fieldBookmark.points[0][2] = 0
  assert.notEqual(source.points[0][2], 0)
  const others = { ...projection, sessionId: fork.id }
  assert.equal(restoreFieldBookmark(source, others, graph), undefined)
  const reduced = { ...graph, branches: graph.branches.map((b) => ({
    ...b, groups: b.groups.map((g) => ({ ...g, items: g.items.filter((i) => i.id !== target) })),
  })) }
  assert.equal(restoreFieldBookmark(source, projection, reduced).view, null)
})

test('给本机副本换编号不把结构地址转交给已改动的来源、待核稿或别的快照', () => {
  const { data } = build()
  const source = structuredClone(data.fieldBookmark)
  for (const changed of [
    { records: data.records.slice(1) },
    { outline: data.outline.slice(1) },
    { engineV2: { ...data.engineV2, checksum: 'different-source' } },
    { needsReview: true },
  ]) {
    const copy = rebindFieldBookmark({ ...data, id: 'new-id', ...changed }, data)
    assert.equal(copy.fieldBookmark, undefined)
    assert.deepEqual(data.fieldBookmark, source)
  }
})

test('本机位置只接受有限、去重的可见结构地址，丢弃脚本属性和自动播放', () => {
  const { data, graph, projection, target } = build()
  const source = data.fieldBookmark
  for (const tuple of [
    ['未知来源', 1, 0, 0, 1], ['__proto__', 0, 0, 0, 1], ['t3', 0, Infinity, 0, 1],
    ['t4', -1, 0, 0, -1], ['t4', 0, 0, 0, -3], source.points[0],
  ]) assert.equal(readFieldBookmark(data, { ...source, points: [...source.points, tuple] }), undefined)
  const region = { x: 12.5, y: -10, w: 455, h: 309 }
  const view = { region: { ...region, extra: 'ignore' }, autoPlay: true }
  const book = packFieldBookmark(data, { projection, graph, view, primary: target })
  assert.deepEqual(restoreFieldBookmark(book, projection, graph).view, { region })
  assert.equal(packFieldBookmark(data, { projection, graph, view }).view, undefined)
  assert.equal(packFieldBookmark(data, { projection, graph, view: { tour: true, focusId: target } }).view, undefined)
})

test('已有加密备份完整往返，新画布独立继承合法位置且保持静止', async () => {
  const { data } = build()
  data.fieldBookmark.section = data.fieldBookmark.points[0][0]
  const pass = crypto.randomUUID()
  const file = await canvasBackup({ ...data, artGrant: true, recordNow: true }, pass)
  const returned = await readCanvasBackup(file, pass)
  assert.notEqual(returned.id, data.id)
  assert.equal(returned.fieldBookmark.id, returned.id)
  assert.equal(returned.fieldBookmark.section, data.fieldBookmark.section)
  assert.deepEqual(returned.fieldBookmark.points, data.fieldBookmark.points)
  assert.ok(restore(canvasData(returned)).view.anchor)
  assert.equal(returned.recordNow, undefined)
  assert.equal(returned.artGrant, undefined)
})

test('本场段内回访只暂存结构位置，初次拆段时旧点换号仍能保留用户取景', () => {
  const { data, projection, graph, target, view } = build()
  const previous = { graph, projection, primary: target, view }
  const entry = fieldVisit({ ...previous, section: 'p:r4:1' })
  assert.deepEqual(Object.keys(entry).sort(), ['id', 'points', 'primary', 'section', 'view'])
  assert.doesNotMatch(JSON.stringify(entry), /码头|步道|v\d+|data:|png/u)
  const next = restore(canvasData(data))
  const key = next.projection.publicIds.get('p:r4:1')
  const split = { ...next.graph, sessionSection: 1 }
  assert.notEqual(key, target)
  const carried = restoreSectionVisit(previous, view, undefined, next.projection, split)
  assert.equal(carried.view.anchor.primaryId, key)
  assert.equal(restoreSectionVisit(previous, null, entry, next.projection, split).view.anchor.primaryId, key)
  assert.equal(restoreSectionVisit(previous, null, undefined, next.projection, split), undefined)
  assert.equal(restoreSectionVisit(previous, view, entry, next.projection, { ...split, sessionSection: 0 }), undefined)
  assert.equal(restoreSectionVisit(previous, view, entry, { ...next.projection, sessionId: 'other' }, split), undefined)
  const revoked = { ...next.projection, publicIds: new Map(next.projection.publicIds) }
  revoked.publicIds.delete('p:r4:1')
  assert.equal(restoreSectionVisit(previous, view, entry, revoked, split)?.view, null)
  assert.equal(restoreSectionVisit(previous, null, entry, revoked, split), undefined)
})

test('放大后中心恰在两个节点之间，仍可找回实际看见的内容。空白区域不强选', () => {
  const nodes = [{ id: 'v2', x: 180, y: 60, w: 120, h: 180 }]
  const world = { nodes, wires: [], byId: new Map(nodes.map((n) => [n.id, n])) }
  const viewport = { width: 1280, height: 624, world }
  const view = { x: 0, y: 0, k: 1.8 }
  assert.equal(layoutLocks(view, viewport).fixedPoint, undefined)
  assert.equal(bookmarkTarget(view, viewport), 'v2')
  assert.equal(bookmarkTarget({ ...view, x: -4200 }, viewport), undefined)
})

test('手选段的结构入口随本机副本恢复，自动跟随不钉住上次的段', () => {
  const { data, graph, projection, target } = build()
  const primary = target
  const current = { graph, projection, view: { focusId: primary }, primary }
  const section = data.fieldBookmark.points[0][0]
  const book = packFieldBookmark(data, { ...current, section })
  assert.equal(book.section, section)
  const copy = rebindFieldBookmark({ ...data, id: 'alternate' }, { ...data, fieldBookmark: book })
  assert.equal(canvasData(copy).fieldBookmark.section, section)
  const reopened = restore(canvasData(copy))
  assert.equal(reopened.view.focusId, reopened.projection.publicIds.get('p:r4:1'))
  assert.equal(packFieldBookmark(data, { ...current, view: null, section }).section, section)
  assert.equal(packFieldBookmark(data, { ...current, view: null }).section, undefined)
  assert.doesNotMatch(JSON.stringify(book), /码头|步道|v\d+/u)
  assert.equal(publicMap(copy).fieldBookmark, undefined)
})

test('只有手选分段或主动取景能锁住重开的段，临时聚焦与导览不抢占', () => {
  const section = { index: 2, anchor: 't8', manual: false }
  for (const view of [null, { tour: true, focusId: 'v1' }, { temporary: true, fit: true }]) {
    assert.equal(selectedSection(section, view), undefined)
    assert.equal(selectedSection({ ...section, manual: true }, view), section.anchor)
  }
  assert.equal(selectedSection(section, { focusId: 'v1' }), section.anchor)
  assert.equal(selectedSection(section, { fit: true }), section.anchor)
  assert.equal(selectedSection({ manual: true, anchor: 'v5' }, null), undefined)
  assert.equal(selectedSection(undefined, { fit: true }), undefined)
})

test('分段入口不能借用已撤回、跨段、伪造或过期的局部索引', () => {
  const { data, graph, projection, target } = build()
  const section = 'p:r4:1'
  const book = packFieldBookmark(data, { graph, projection, section })
  assert.equal(book.section, section)
  for (const invalid of ['v2', 't9000', 'p:r500:2', '第 3 页', 'constructor', 1, { section }])
    assert.equal(readFieldBookmark(data, { ...book, section: invalid }), undefined)
  const without = {
    ...graph,
    branches: graph.branches.map(b => ({
      ...b, groups: b.groups.map(g => ({ ...g, items: g.items.filter(p => p.id !== target) })),
    })),
  }
  assert.equal(restoreFieldBookmark(book, projection, without), undefined)
  assert.equal(packFieldBookmark(data, { graph: without, projection, section })?.section, undefined)
  assert.equal(readFieldBookmark({ ...data, needsReview: true }, book), undefined)
})

test('无固定分支编号的聚合段用可见原始点恢复，不保存未知坐标和临时标题', () => {
  const { data, projection, graph, target } = build()
  const first = graph.branches.find(b => b.groups.some(g => g.items.some(p => p.id === target)))
  const generated = { ...graph, branches: [{ ...first, id: 'v9000' }],
    slots: { v9000: 0 }, placements: { v9000: { x: 0, y: 0, side: 1 } } }
  const section = 'p:r4:1'
  const entry = { projection, graph: generated, primary: target, section }
  const book = packFieldBookmark(data, { ...entry, view: { focusId: target } })
  assert.equal(book?.section, section)
  assert.deepEqual(book.points, [])
  assert.equal(canvasData({ ...data, fieldBookmark: book }).fieldBookmark.section, section)
  assert.equal(restoreFieldBookmark(book, projection, generated).view.focusId, target)
  const free = packFieldBookmark(data, { ...entry, view: { x: 42, y: 42, k: 2 } })
  assert.equal(restoreFieldBookmark(free, projection, generated).view, null)
  assert.equal(packFieldBookmark(data, { ...entry, section: 'p:r998:1' }), undefined)
  assert.equal(packFieldBookmark(data, { ...entry, section: undefined }), undefined)
  assert.equal(readFieldBookmark(data, { ...book, section: undefined }), undefined)
  for (const flag of ['withdrawn', 'private', 'partial', 'draft', 'speakerReview']) {
    const changed = { ...data, records: data.records.map((r, i) => i !== 3 ? r : { ...r, [flag]: true }) }
    assert.equal(readFieldBookmark(changed, book), undefined)
  }
})

test('重开分段优先保留原段的可见取景，仅在已核实全部目标属于新段后才改落点', () => {
  const { data, projection, graph, target } = build()
  const inverse = new Map([...projection.publicIds].map(([key, value]) => [value, key]))
  const branch = graph.branches.find(b => b.groups.some(g => g.items.some(item => item.id === target)))
  const other = graph.branches.find(b => b.id !== branch.id)
  const a = inverse.get(other.id), b = inverse.get(branch.id)
  const pages = [{ anchor: a }, { anchor: b }]
  const index = { pages, byAnchor: new Map([[a, 0], [b, 1]]), byId: new Map([[target, 1]]) }
  const part = n => ({ ...graph, branches: [n ? branch : other], sessionSection: n })
  const book = { ...data.fieldBookmark, section: a }
  const recover = (source = book, at = part, p = projection) =>
    recoverSectionBookmark(source, index, p, at)
  const next = recover()
  assert.equal(next.section, b)
  assert.deepEqual(next.points, [])
  assert.equal(restoreFieldBookmark(next, projection, part(1)).view.anchor.primaryId, target)
  assert.equal(book.section, a)
  assert.ok(book.points.length > 0)
  assert.equal(recover(book, () => graph), undefined)
  const focus = recover({ ...book, view: { focusId: 'p:r4:1' } })
  assert.equal(focus.section, b)
  for (const entry of [
    { ...book, id: 'elsewhere' }, { ...book, section: 'p:r999:1' },
    { ...book, view: { focusId: 'p:r999:1' } }, { ...book, view: { fit: true } },
    { ...book, view: { anchor: { primaryId: 'p:r4:1', ids: ['p:r4:1', 'p:r3:1'] } } },
    { ...book, view: { x: 7, y: 3, k: 1 } },
  ]) assert.equal(recover(entry), undefined)
  assert.equal(recover(book, part, { ...projection, failed: true }), undefined)
  assert.equal(recover(book, () => part(0)), undefined)
})
