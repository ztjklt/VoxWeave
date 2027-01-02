// Independent controls for eligibility and recall across stored corrections.
const { default: test } = await import('node:test')
const { default: assert } = await import('node:assert/strict')
const { createShadow } = await import('../src/engine/adapters.js')
const { spokenRevision } = await import('../src/engine/spokenEdits.js')
const { choiceControls, savedValueRows, valueJournal, valueProjection, visibleEdits } =
  await import('../src/engine/valueProjection.js')
const { pointEvidence, refFor } = await import('../src/engine/evidence.js')
const { screenSources } = await import('../src/engine/project.js')
const { snapshotFor } = await import('../src/engine/storage.js')
const { canvasData } = await import('../src/sessions.js')
const { modelSource, legacyProjection } = await import('../src/legacyPublication.js')
const { liveMarkdown } = await import('../src/live.js')

const original = '付款单，合计274元'
const command = '总额更正为286元'
const after = '付款单，合计286元'
const at = 3
function issued() {
  const records = [original, '这张付款单的第一项18元', '核对这张付款单明细', command]
    .map(text => ({ recorded: true, speaker: '甲', text }))
  const live = { id: 'proof-sentinel', title: '现场', theme: 'ink', speech: 'aliyun',
    writer: 'excerpt', records, sources: { '甲·1': [0] },
    outline: [{ topicId: 't1', label: '甲·1', from: '甲', points: [original], pointSources: [0] }] }
  const journal = createShadow(live.id, () => 0)
  journal.sync(records)
  const rows = journal.rows
  const result = spokenRevision(live, [at], rows)
  assert.ok(result?.spokenEdits?.length === 1, 'positive control did not create the intended edit')
  const edit = result.spokenEdits[0]
  assert.ok(edit.after === after && edit.priorRef === 0 && edit.at === at)
  assert.deepEqual(edit.documentRefs, [1, 2].map(i => [rows[i].sourceId, rows[i].revision]))
  Object.assign(live, result)
  return { live, rows, journal }
}
function reopened() {
  const { live, journal, rows: liveRows } = issued()
  const copy = canvasData(structuredClone({ ...live, engineV2: snapshotFor(live, journal) }))
  const rows = savedValueRows(copy)
  assert.ok(copy.engineV2 && !copy.needsReview && rows?.length === at + 1)
  return { live: copy, rows, liveRows }
}
function links(live, rows, blocked = new Set()) {
  const projection = {
    graph: { branches: [{ groups: [{ items: [{ id: 'card' }] }] }] },
    knowledge: { nodes: [{ id: 'entry', label: after, owner: 'single', refs: [refFor(rows[at])] }] },
    publicIds: new Map([['entry', 'card']]), fallback: live, blocked,
  }
  const found = pointEvidence(projection, rows)
  assert.equal(found.length, 1)
  return found[0].links.map(link => link.index).sort((a, b) => a - b)
}
function reject(live, rows) {
  const control = choiceControls(live, rows, new Set())
  assert.ok(control.has(at) && control.get(at) !== 'local', 'control considered committed')
  const blocked = new Set()
  assert.ok(valueProjection(live, rows, blocked, new Map())(after), 'derived amount remains current')
  assert.ok(blocked.has(at), 'raw command was not suppressed')
  // Independent of the screen filter. A stale frame must fail on its own.
  assert.deepEqual(links(live, rows), [])
}

test('单据哨兵 · 两条明细的实时日志与画布存档各自能证明全链', () => {
  for (const { live, rows } of [issued(), reopened()]) {
    assert.equal(choiceControls(live, rows, new Set()).has(at), false)
    assert.equal(valueProjection(live, rows, new Set(), new Map())(after), false)
    assert.deepEqual(links(live, rows), [0, 1, 2, 3])
  }
})

test('单据哨兵 · 缺失、空值、调换或重复引用均不允许只回查两端', () => {
  const { live, rows } = reopened()
  const edit = live.spokenEdits[0]
  const [a, b] = edit.documentRefs
  for (const refs of [undefined, null, [b, a], [a, a]]) {
    if (refs === undefined) delete edit.documentRefs
    else edit.documentRefs = refs
    assert.deepEqual(links(live, rows), [])
  }
})

test('单据哨兵 · 末行缺顺序号时不能借快照绕过中间乱序', () => {
  const { live, liveRows } = reopened()
  const rows = liveRows.map(r => ({ ...r }))
  rows[1].seq = rows[2].seq
  delete rows[at].seq
  reject(live, rows)
})

test('单据哨兵 · 草稿和撤回事件即使还带着原文也不能续接', () => {
  for (const flag of [{ event: 'withdraw' }, { event: 'draft' }, { kind: 'draft' }]) {
    const { live, rows } = issued()
    reject(live, rows.map((r, i) => i === 2 ? { ...r, ...flag } : r))
  }
})

test('单据哨兵 · 初筛通过后明细才被挡，当前值、原指令与旧引用一起失效', () => {
  const { live, rows } = issued()
  const blocked = new Set()
  assert.equal(choiceControls(live, rows, blocked).has(at), false)
  blocked.add(1)
  assert.ok(valueProjection(live, rows, blocked, new Map())(after))
  assert.ok(blocked.has(at))
  assert.equal(visibleEdits(live.spokenEdits, blocked).length, 0)
  assert.deepEqual(links(live, rows, new Set([1])), [])
})

test('单据哨兵 · 其他场次或待复核状态不得沿用同号同文的修订', () => {
  for (const flags of [{ id: 'other-entry' }, { needsReview: true }, { summaryReview: true }]) {
    const { live, rows } = issued()
    reject({ ...live, ...flags }, rows)
  }
})

test('单据哨兵 · 已看到更新的明细版本后，无序号旧档不能重新授权', () => {
  const { live, rows, liveRows } = reopened()
  const newer = liveRows.map((r, i) => i === 1 ? { ...r, revision: r.revision + 1 } : r)
  assert.equal(valueJournal(live, newer), undefined)
  reject(live, rows)
  assert.equal(modelSource(live).available(at), false)
  assert.ok(!liveMarkdown(live).includes('286元'))
})

test('单据哨兵 · 已改口行后来标成导入，不能从公开记录或模型入口再取到', () => {
  const { live, rows } = issued()
  live.records[at] = { ...live.records[at], imported: true }
  const view = screenSources(live, rows)
  assert.ok(view.blocked.has(at) && !view.masked.some(r => r.order === at))
  assert.ok(!view.fallback.records[at]?.text)
  for (const journal of [rows, undefined]) {
    assert.equal(modelSource(live, journal).available(at), false)
    assert.equal(legacyProjection(live, journal).available(at), false)
  }
  assert.ok(!liveMarkdown(live).includes('286元'))
})
