import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { stageView } from '../src/editorial.js'
import { projectStage } from '../src/engine/project.js'
import { spokenRevision } from '../src/engine/spokenEdits.js'
import { canvasData } from '../src/sessions.js'
import { snapshotFor } from '../src/engine/storage.js'
import { publisher, subscriber, publicationRights, revoked } from '../src/engine/publication.js'
import {
  closingSummary,
  prepareClosing,
  currentClosing,
  allowClosing,
  revokeClosing,
  closingDisplay,
} from '../src/engine/closingSummary.js'

function session() {
  const records = [],
    outline = [],
    sources = {}
  const live = {
    id: 'local',
    title: '山谷绿道',
    theme: 'ink',
    speech: 'aliyun',
    writer: 'deepseek',
    records,
    outline,
    sources,
  }
  const shadow = createShadow(live.id, () => 0)
  function add(text, label, point = text, extra = {}) {
    const ref = records.length
    records.push({ speaker: '演讲者甲', text, recorded: true, ...extra })
    if (label) {
      let b = outline.find((x) => x.label === label)
      if (!b) {
        b = { topicId: 't' + (outline.length + 1), label, points: [], pointSources: [] }
        outline.push(b)
      }
      b.points.push(point)
      b.pointSources.push(ref)
      ;(sources[label] ??= []).push(ref)
    }
    shadow.sync(
      records,
      outline.map((b) => ({ id: b.topicId, label: b.label })),
    )
    return ref
  }
  add('主要结论是，绿道保留碎石路。', '绿道', '绿道保留碎石路')
  add('实测数据显示，雨后地面积水减少。', '绿道', '雨后地面积水减少')
  add('南桥预算19万元。', '南桥', '南桥预算19万元')
  add('北桥是否延长开放时间？', '北桥')
  add('我支持夜间开放。', '开放时间')
  add('我反对夜间开放。', '开放时间', '我反对夜间开放。', { speaker: '演讲者乙' })
  add('所以我猜会下雨。', '天气')
  add('我接着问他，何时下雨？', '天气')
  add('谢谢大家，记得点赞。', '片尾')
  add('内部项目别给外面看。', null, null, { private: true })
  const edit = spokenRevision(live, [add('南桥预算改为24万元。')], shadow.rows)
  assert.ok(edit?.outline)
  Object.assign(live, edit)
  const projection = projectStage(stageView(live), shadow)
  const rows = shadow.rows
  const pages = prepareClosing(projection, rows)
  const page = (token, p = projection, g = projection.graph, r = rows) =>
    currentClosing(token, pages, p, r, g)
  return { live, projection, graph: projection.graph, shadow, rows, pages, page }
}
const message = (graph) => ({ type: 'show', data: { infinite: { graph } } })
const frame = (packet) => packet.data.infinite?.graph

test('停收只产生讲者预览，有依据的结论、更正、待核和相反意见各归其位', () => {
  const { projection: p, graph, rows, pages } = session()
  assert.equal(graph.closing, undefined)
  assert.equal(pages.length, 2)
  const all = closingSummary(p, rows)
  assert.deepEqual(
    all.map((e) => e.section),
    ['main', 'support', 'revision', 'debate', 'debate', 'pending'],
  )
  assert.equal(pages[1].filter((e) => e.section === 'debate').length, 2)
  assert.doesNotMatch(JSON.stringify(all), /演讲者|19万元|内部项目|谢谢|猜|问他/)
  const edit = all.find((e) => e.section === 'revision')
  assert.equal(edit.text, '南桥预算24万元')
  assert.deepEqual(edit.links, [
    { index: 10, role: '更正' },
    { index: 2, role: '原话' },
  ])
  assert.equal(allowClosing(structuredClone(pages), 0), undefined)
  assert.equal(allowClosing(pages, -1), undefined)
  assert.equal(allowClosing(pages, 1.1), undefined)
})

test('缺原话、改版、撤权和同一公开编号冲突时，只保留仍能验证的内容', () => {
  const { projection: p, rows } = session()
  for (const field of ['private', 'withdrawn', 'draft', 'speakerReview']) {
    const revised = rows.map((r, i) => (i === 2 ? { ...r, [field]: true } : r))
    assert.equal(
      closingSummary(p, revised).some((e) => e.section === 'revision'),
      false,
    )
  }
  const changed = rows.map((r, i) => (i ? r : { ...r, revision: r.revision + 1 }))
  assert.equal(
    closingSummary(p, changed).some((e) => e.section === 'main'),
    false,
  )
  assert.deepEqual(closingSummary({ ...p, failed: true }, rows), [])
  assert.deepEqual(closingSummary({ ...p, fallback: { ...p.fallback, needsReview: true } }, rows), [])
  const duplicate = structuredClone(p.graph)
  duplicate.branches.push(duplicate.branches[0])
  assert.ok(closingSummary({ ...p, graph: duplicate }, rows).length < closingSummary(p, rows).length)
})

test('确认后只传公开编号与类别，补图不得改文或让已失效的选择复活', () => {
  const { projection: p, graph, rows, pages, page } = session()
  const t = allowClosing(pages, 0)
  const active = page(t)
  const edited = structuredClone(graph)
  const entry = edited.branches
    .flatMap((b) => b.groups.flatMap((g) => g.items))
    .find((n) => n.id === active.items[0].id)
  entry.image = 'public-thumbnail'
  entry.artSlot = true
  assert.deepEqual(Object.keys(active).sort(), ['items', 'number', 'total'])
  assert.ok(active.items.every((n) => Object.keys(n).sort().join(',') === 'id,section'))
  assert.equal(page(t, p, edited), active)
  const audience = closingDisplay({ ...edited, closing: active })
  assert.deepEqual(
    audience.entries.map((n) => n.text),
    pages[0].map((n) => n.text),
  )
  assert.equal(
    closingDisplay({ ...edited, closing: { ...active, items: [active.items[0], active.items[0]] } }),
    undefined,
  )
  entry.text = '旧内容'
  assert.equal(page(t, p, edited), undefined)
  assert.equal(page(t), undefined)
  for (const mode of ['source', 'projection', 'explicit']) {
    const t = allowClosing(pages, 0)
    assert.ok(page(t))
    if (mode === 'source')
      assert.equal(
        page(
          t,
          p,
          graph,
          rows.map((r, i) => (i ? r : { ...r })),
        ),
        undefined,
      )
    if (mode === 'projection') assert.equal(page(t, { ...p }), undefined)
    if (mode === 'explicit') revokeClosing(t)
    assert.equal(page(t), undefined)
  }
})

test('投影重连、黑屏和讲者返回画布后，旧授权不跟随后续补图或旧消息', () => {
  const { pages, page, graph } = session()
  const send = publisher(),
    read = subscriber('screen-1', () => 0)
  const present = () => ({ ...graph, closing: page(allowClosing(pages, 0)) })
  const first = present()
  send.connect(read.challenge)
  const before = send.issue(message(first))
  assert.ok(read.accept(before))
  assert.ok(frame(before).closing)
  read.renew('screen-2')
  send.connect(read.challenge)
  assert.equal(read.accept(before), false)
  const next = send.issue(message(first))
  assert.ok(read.accept(next))
  assert.equal(frame(next).closing, undefined)
  const renewed = present()
  assert.ok(frame(send.issue(message(renewed))).closing)
  const off = send.issue({ type: 'show', data: { blackout: true, infinite: { graph: renewed } } })
  assert.equal(frame(off).closing, undefined)
  assert.equal(frame(send.issue(message({ ...renewed, resources: {} }))).closing, undefined)
  const third = present()
  assert.ok(frame(send.issue(message(third))).closing)
  send.issue(message(graph))
  assert.equal(frame(send.issue(message({ ...third, resources: {} }))).closing, undefined)
  assert.equal(frame(send.issue(message(structuredClone(present())))).closing, undefined)
  const t = allowClosing(pages, 1),
    fourth = { ...graph, closing: page(t) }
  assert.ok(frame(send.issue(message(fourth))).closing)
  revokeClosing(t)
  assert.equal(frame(send.issue(message(fourth))).closing, undefined)
})

test('撤销回顾覆盖投影锁定，存档重开可复核但必须重新确认', () => {
  const { live, projection: p, shadow, rows, graph, pages, page } = session()
  const visible = { ...graph, closing: page(allowClosing(pages, 0)) }
  const rights = (g) => publicationRights(live, p, rows, false, g)
  assert.equal(revoked(rights(visible), rights({ ...visible })), false)
  assert.equal(revoked(rights(visible), rights(graph)), true)
  const saved = canvasData(
    JSON.parse(JSON.stringify({ ...live, engineV2: snapshotFor(live, shadow, [], [], p) })),
  )
  assert.doesNotMatch(JSON.stringify(saved), /"closing":/)
  const reopened = createShadow(saved.id, () => 0)
  reopened.sync(
    saved.records,
    saved.outline.map((b) => ({ id: b.topicId, label: b.label })),
    { snapshot: saved.engineV2, restoring: true },
  )
  const projection = projectStage(stageView(saved), reopened)
  assert.equal(projection.graph.closing, undefined)
  assert.deepEqual(closingSummary(projection, reopened.rows), closingSummary(p, rows))
})
