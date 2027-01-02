import assert from 'node:assert/strict'
import test from 'node:test'
import { collect, liveMarkdown } from '../src/live.js'
import { createShadow } from '../src/engine/adapters.js'
import { documentProof, originalTotal } from '../src/engine/documentTotal.js'
import { earlyCorrection, readCorrections } from '../src/engine/spokenCommands.js'
import { describeAmount } from '../src/engine/spokenValues.js'
import { spokenRevision } from '../src/engine/spokenEdits.js'
import { choiceControls, valueProjection } from '../src/engine/valueProjection.js'
import { screenSources } from '../src/engine/project.js'
import { legacyProjection, modelSource } from '../src/legacyPublication.js'
import { publicReport } from '../src/publicReport.js'

// Synthetic inputs only. Keep an intermediate detail outside the visible
// outline so that hiding the entire branch cannot mask a broken dependency.
const source = '采购单，合计346元'
const detail = '这张采购单第二项24元'
const instruction = '总额改为359元'
const changed = '采购单，合计359元'
const row = (text, fields) => ({ recorded: true, speaker: '甲', text, ...fields })

function fixture(lines = [source, detail, instruction], refs = [0]) {
  const records = lines.map(line => typeof line === 'string' ? row(line) : line)
  const live = {
    id: 'total-review', speech: 'aliyun', writer: 'excerpt', theme: 'ink', title: '现场', records,
    outline: [{ label: '甲·1', topicId: 't1', from: '甲', points: refs.map(i => records[i].text),
      pointSources: [...refs] }],
    sources: { '甲·1': [...refs] },
  }
  const journal = createShadow(live.id, () => 0)
  journal.sync(records)
  const at = records.length - 1
  const edit = () => spokenRevision(live, [at], journal.rows)
  return { live, journal, at, edit }
}

function eligible(d, ref = 0, rows = d.journal.rows, parsed = readCorrections(d.live.records, d.at)) {
  const { live: { records }, at } = d
  const before = records[ref].text
  const amount = describeAmount(before, true)
  assert.ok(amount && originalTotal(before, amount, records[ref]), 'fixture has a literal total')
  assert.equal(parsed.commands.length, 1, 'fixture has one explicit correction')
  return !!documentProof(records, rows, at, ref, before, amount, parsed.commands[0].input)
}

function committed() {
  const d = fixture()
  const result = d.edit()
  assert.equal(result?.spokenEdits?.length, 1, 'positive control must reach the ordinary edit path')
  const e = result.spokenEdits[0]
  assert.ok(e.before === source && e.after === changed && e.priorRef === 0 && e.at === d.at)
  Object.assign(d.live, result)
  return d
}

function withheld(d) {
  const { live, journal, at } = d
  const view = screenSources(live, journal.rows)
  assert.ok(view.blocked.has(at) || view.retired(changed), 'uncertified replacement remains visible')
  const outputs = [view.fallback, publicReport(live), liveMarkdown(live)]
  for (const rows of [journal.rows, undefined]) {
    const model = modelSource(live, rows)
    assert.equal(model.available(at), false, 'stale instruction available to model')
    outputs.push(model, legacyProjection(live, rows).fallback)
  }
  // The saved private edit log is deliberately retained. Inspect only
  // the visible fields of the fallback, not the presenter's saved state.
  for (const out of outputs) {
    const visible = typeof out === 'string' ? out : JSON.stringify([
      out.title, out.subtitle, out.records?.map(r => r.text), out.rows?.map(r => r.text),
      out.outline?.map(b => [b.label, b.points]),
    ])
    assert.ok(!visible.includes('359元'), 'unverified amount escaped')
  }
}

test('单据边界 · 有效明细允许更正，独立同额事实保留，输入记录不改写', () => {
  assert.ok(eligible(fixture()))
  const peer = '车辆租金346元'
  const d = fixture([peer, source, detail, instruction], [0, 1])
  const result = d.edit()
  assert.equal(result?.spokenEdits?.length, 1)
  assert.equal(result.spokenEdits[0].priorRef, 1)
  assert.deepEqual(result.outline.flatMap(b => b.points), [peer, changed])
  assert.deepEqual(d.live.records.map(r => r.text), [peer, source, detail, instruction])
})

test('单据边界 · 序数、否认、问句和其他主体的明细不能单独证明连续性', () => {
  // Exercise proof rejection even where context vetoes the parser first.
  const explicit = readCorrections([row(instruction)], 0)
  const counts = []
  for (const gap of ['第一项议程是人员调度', '这张采购单的明细只是反例',
    '这张采购单的第二项要核实吗？', '乙组的第一笔预算为24元', '明细请不要记录']) {
    const d = fixture([source, gap, instruction])
    assert.equal(eligible(d, 0, d.journal.rows, explicit), false, 'unrelated or disallowed intervening text')
    const parsed = readCorrections(d.live.records, d.at)
    counts.push(parsed.commands.length)
    if (!parsed.commands.length) {
      assert.equal(parsed.quoted, 'example')
      assert.equal(parsed.review, true)
    }
    assert.equal(d.edit()?.spokenEdits?.length || 0, 0)
    assert.equal(modelSource(d.live, d.journal.rows).available(d.at), false)
  }
  assert.deepEqual(counts, [1, 0, 1, 1, 1])
})

test('单据边界 · 同名同额前件的空格不应让后一件自动胜出', () => {
  for (const peer of ['采购单，合计346元', '采 购 单，合 计346元', '其他项目总 额346元']) {
    const d = fixture([peer, source, detail, instruction], [1])
    assert.equal(eligible(d, 1), false)
    assert.equal(d.edit()?.spokenEdits?.length || 0, 0)
  }
})

test('单据边界 · 独立同名总额和整句单据竞争，交换先后也不默认选择普通数值槽', () => {
  const scalar = '总额346元'
  for (const pair of [[scalar, source], [source, scalar]]) {
    const d = fixture([...pair, instruction], [0, 1])
    const result = d.edit()
    assert.equal(result?.spokenEdits?.length || 0, 0)
    assert.equal(modelSource(d.live, d.journal.rows).available(d.at), false)
  }
})

test('单据边界 · 明细的待核、不可见及不可公开数字都不得充当跨行凭据', () => {
  for (const fields of [{ hidden: true }, { visibility: 'private' }, { unverified: true },
    { gapReview: true }, { repair: { selfCorrection: true } },
    { text: '明细编号' + '８'.repeat(5) }]) {
    const d = fixture([source, row(detail, fields), instruction])
    assert.equal(d.edit()?.spokenEdits?.length || 0, 0, 'a withheld detail linked two finals')
    assert.equal(modelSource(d.live, d.journal.rows).available(2), false)
  }
})

test('单据边界 · 不能只按明细文本认定日志身份、说话人和顺序', () => {
  const d = fixture()
  const rows = d.journal.rows
  for (const patch of [{ speaker: '乙' }, { sourceId: rows[0].sourceId }, { seq: rows[2].seq },
    { revision: 0 }, { private: true }, { kind: 'withdraw' }]) {
    const stale = rows.map((r, i) => i === 1 ? { ...r, ...patch } : r)
    assert.equal(eligible(d, 0, stale), false)
  }
})

test('单据边界 · 仅中间行被屏蔽，指令不能继续视为已核实', () => {
  const { live, journal, at } = committed()
  const blocked = new Set([1])
  const controls = choiceControls(live, journal.rows, blocked)
  assert.ok(controls.has(at) && controls.get(at) !== 'local', 'missing dependency accepted as committed')
})

test('单据边界 · 单独复核衍生点时也必须检查中间行的屏蔽状态', () => {
  const { live, journal } = committed()
  const retired = valueProjection(live, journal.rows, new Set([1]), new Map())
  assert.ok(retired(changed), 'an unaffected endpoint alone restored a derived total')
})

test('单据边界 · 中间行先改成别的主题再改回同文，旧授权不能自动复活', () => {
  const d = committed()
  const start = d.journal.rows[1].revision
  for (const text of ['转到其他议题', detail]) {
    d.live.records = d.live.records.map((r, i) => i === 1 ? { ...r, text } : r)
    d.journal.sync(d.live.records)
  }
  assert.ok(d.journal.rows[1].revision > start)
  withheld(d)
})

test('单据边界 · 中间行改为另一条看似合规的明细仍需重新核对', () => {
  const d = committed()
  d.live.records = d.live.records.map((r, i) => i === 1 ? row('这张采购单第三项24元') : r)
  d.journal.sync(d.live.records)
  withheld(d)
})

test('单据边界 · 中间行事后转私密，旧改口不得通过无日志出口返回', () => {
  const d = committed()
  d.live.records[1] = { ...d.live.records[1], visibility: 'private' }
  d.journal.sync(d.live.records)
  withheld(d)
})

test('单据边界 · 标签后断句及近似量仍是待核指令，不能变成独立金额', () => {
  for (const text of ['总额改为金额大约是359元', '总额改为金额：大约是359元', '总额改为数值，约359元']) {
    const d = fixture([source, text])
    assert.ok(earlyCorrection(text), 'numeric request lost at punctuation')
    const parsed = readCorrections(d.live.records, 1)
    assert.ok(parsed.review && !parsed.commands.length)
    assert.equal(d.edit()?.spokenEdits?.length || 0, 0)
    assert.equal(modelSource(d.live, d.journal.rows).available(1), false)
  }
})

const repeated = '南区座位24个'
function repeatCount(old, slots = [0, 1, 2]) {
  const current = row(repeated)
  const block = { label: '甲·1', from: '甲', points: ['准备入场', '核对座位', repeated], pointSources: slots }
  return collect([block], current, [row('准备入场'), row('核对座位'), old, current], 3).length
}

test('段末边界 · 只对出处齐全且公开的逐字重复消重', () => {
  assert.equal(repeatCount(row(repeated + '。')), 1)
  for (const flags of [{ visibility: 'private' }, { hidden: true }, { gapReview: true },
    { unverified: true }, { repair: { selfCorrection: true } }])
    assert.equal(repeatCount(row(repeated, flags)), 2, 'an ineligible row consumed a new public final')
})

test('段末边界 · 末位索引恰好相同不能补齐缺失、错位或多余的逐点出处', () => {
  for (const slots of [[0, 2], [0, null, 2], [0, 1, 1, 2]])
    assert.equal(repeatCount(row(repeated), slots), 2)
})

test('跨行更正保留出处编号与版本，重开按原行复核，不能只保留两端', async () => {
  const { snapshotFor } = await import('../src/engine/storage.js')
  const { savedValueRows } = await import('../src/engine/valueProjection.js')
  const { pointEvidence, refFor } = await import('../src/engine/evidence.js')
  const { live, journal, at } = committed()
  live.engineV2 = snapshotFor(live, journal)
  const copy = structuredClone(live)
  const rows = savedValueRows(copy)
  assert.equal(rows.length, 3)
  const edit = copy.spokenEdits[0]
  assert.deepEqual(edit.documentRefs, [[rows[1].sourceId, rows[1].revision]])
  assert.equal(valueProjection(copy, rows, new Set(), new Map())(changed), false)
  assert.equal(choiceControls(copy, rows, new Set()).has(at), false)
  const projection = {
    graph: { branches: [{ groups: [{ items: [{ id: 'visible' }] }] }] },
    publicIds: new Map([['total', 'visible']]),
    fallback: copy,
    knowledge: { nodes: [{ id: 'total', owner: 'single', label: changed, refs: [refFor(rows[at])] }] },
  }
  const links = () => pointEvidence(projection, rows)[0].links
  assert.deepEqual(links().map(x => x.index).sort(), [0, 1, 2])
  const original = edit.documentRefs
  for (const wrong of [[], [[rows[0].sourceId, 1]], [[rows[1].sourceId, 2]], [null]]) {
    edit.documentRefs = wrong
    assert.equal(valueProjection(copy, rows, new Set(), new Map())(changed), true)
    assert.ok(choiceControls(copy, rows, new Set()).has(at))
    assert.deepEqual(links(), [])
  }
  delete edit.documentRefs
  assert.equal(valueProjection(copy, rows, new Set(), new Map())(changed), true)
  assert.ok(choiceControls(copy, rows, new Set()).has(at))
  edit.documentRefs = original
  projection.blocked = new Set([1])
  assert.deepEqual(links(), [])
  assert.equal(valueProjection(copy, rows, projection.blocked, new Map())(changed), true)
})
