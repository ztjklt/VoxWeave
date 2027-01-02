import assert from 'node:assert/strict'
import test from 'node:test'
import { stories } from './fixtures/motion-actions29.js'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { createShadow } from '../src/engine/adapters.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { projectStage, screenSources } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'
import { pointEvidence, refFor } from '../src/engine/evidence.js'
import { documentProof } from '../src/engine/documentTotal.js'
import { readCorrections } from '../src/engine/spokenCommands.js'
import { describeAmount } from '../src/engine/spokenValues.js'
import { savedValueRows, valueProjection } from '../src/engine/valueProjection.js'
import { snapshotFor } from '../src/engine/storage.js'
import { canvasData } from '../src/sessions.js'
import { modelSource, legacyProjection } from '../src/legacyPublication.js'
import { liveMarkdown } from '../src/live.js'
import { publicReport } from '../src/publicReport.js'

const opening = '展示一份结算单，总计281元'
const first = '第三项17元'
const second = '第四项二十一元'
const quotation = '「第三项修正为61元」仅为引用。'
const change = '第三项更正为26元'
const instruction = '总金额改为409元'
const expected = '展示一份结算单，总计409元'
const row = (text, flags) => ({ text, speaker: '甲', recorded: true, ...flags })
const points = live => live.outline.flatMap(b => b.points)
const order = quote => [opening, first, first + '。', '不要改第四项', second, quote, change, instruction]

function read(lines) {
  const live = { id: 'document-audit', title: '现场', speech: 'whisper', theme: 'ink',
    writer: 'excerpt', records: [], outline: [], sources: {} }
  const journal = createShadow(live.id, () => 0)
  function append(line) {
    const index = live.records.length
    const record = typeof line === 'string' ? row(line) : line
    const records = [...live.records, record]
    journal.sync(records)
    const result = recordedExcerpt(live, record, index, journal.rows)
    Object.assign(live, { records, outline: result.outline, sources: result.sources },
      result.spokenEdits && { spokenEdits: result.spokenEdits })
  }
  lines.forEach(append)
  return { live, journal, append, get rows() { return journal.rows } }
}

// Isolate document continuity from all the parser's contextual vetoes.
function proof({ live, rows }) {
  const at = live.records.length - 1
  const { commands } = readCorrections([row(instruction)], 0)
  assert.equal(commands.length, 1)
  return documentProof(live.records, rows, at, 0, opening, describeAmount(opening, true), commands[0].input)
}

function denied(d) {
  const { live, rows } = d
  assert.equal(proof(d), undefined)
  assert.ok(!live.spokenEdits?.some(e => e.after === expected || e.at === rows.length - 1))
  assert.ok(points(live).includes(opening) && !points(live).includes(expected))
  assert.equal(modelSource(live, rows).available(rows.length - 1), false)
}

function hidden(live, rows, at, value) {
  const view = screenSources(live, rows)
  assert.ok(view.blocked.has(at))
  assert.ok(!view.masked.some(r => r.order === at))
  assert.ok(!view.fallback.records[at]?.text)
  assert.ok(!points(view.fallback).some(text => text.includes(value)))
  for (const sources of [rows, undefined]) {
    assert.equal(modelSource(live, sources).available(at), false)
    assert.equal(legacyProjection(live, sources).available(at), false)
  }
  assert.ok(!liveMarkdown(live).includes(value))
  assert.ok(!JSON.stringify(publicReport(live)).includes(value))
}

test('整段单据 · 既有剧本逐步检查归属、停顿、明细、修订、核对和回访', () => {
  for (const provider of ['whisper', 'aliyun']) {
    const stream = streamProjector(provider)
    const lines = stories.receipt.map(([text]) => text)
    const frames = lines.map((final, i) => {
      const { graph } = stream.advance({ final, at: i * 2, to: i * 2 + 1, time: i * 2000 + 1000 })
      const items = graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
      const receipts = items.filter(p => p.performance?.kind === 'receipt')
      assert.equal(receipts.length, 1, provider + ' / ' + (i + 1))
      return { shot: receipts[0].performance, active: graph.activeId, count: stream.session().spokenEdits?.length || 0 }
    })
    let main, changes = 0
    for (const [i, [, owner, action, values, extra]] of stories.receipt.entries()) {
      const { shot, active, count } = frames[i]
      const step = provider + ' / ' + (i + 1)
      if (owner === '-') {
        const prior = frames[i - 1].shot
        assert.deepEqual(shot, prior, step)
      } else {
        main = extra?.main ?? main
        if (action === 'revise') changes++
        assert.equal(shot.owner, frames[owner].shot.owner, step)
        assert.equal(active, shot.owner, step)
        assert.equal(shot.action, action, step)
        assert.equal(shot.main, main, step)
        assert.deepEqual(shot.items.map(s => s.value), values, step)
        if (extra?.inspectIndex != null) assert.equal(shot.inspectIndex, extra.inspectIndex, step)
      }
      assert.equal(count, changes, step)
    }
    const live = stream.session()
    assert.deepEqual(live.records.map(r => r.text), lines)
    assert.deepEqual(live.spokenEdits.map(e => [e.priorRef, e.at]), [[2, 7], [0, 8]])
    assert.equal(live.spokenEdits[1].documentRefs.length, 7)
  }
})

test('整段单据 · 明示引语只提供上下文，改口只动该项，总数只来自最后的指令', () => {
  for (const quote of [quotation, '“第三项调整为六元”仅是引述', '引用：“第四项改为49元”', '“第三项改为八元”只是转述']) {
    const lines = order(quote)
    const prefix = read(lines.slice(0, -1))
    assert.deepEqual(prefix.live.spokenEdits?.map(e => [e.before, e.after]), [[first, '第三项26元']])
    assert.ok(points(prefix.live).includes(opening))
    const d = read(lines)
    const { live, rows } = d
    const refs = rows.slice(1, -1).map(r => [r.sourceId, r.revision])
    assert.deepEqual(proof(d), refs)
    assert.deepEqual(live.records.map(r => r.text), lines)
    assert.deepEqual(live.spokenEdits.map(e => [e.priorRef, e.at]), [[1, 6], [0, 7]])
    assert.deepEqual(live.spokenEdits[1].documentRefs, refs)
    assert.equal(live.spokenEdits[1].after, expected)
    assert.equal(points(live).filter(p => p === expected).length, 1)
    assert.ok(points(live).includes(second) && points(live).includes('第三项26元'))
    assert.ok(!points(live).includes(quote) && !points(live).includes(opening))
    assert.equal(modelSource(live, rows).available(5), false)
    assert.equal(legacyProjection(live, rows).available(5), false)
    assert.ok(!liveMarkdown(live).includes(quote))
    const view = screenSources(live, rows)
    assert.ok(!view.masked.some(r => r.order === 5))
    assert.ok(!view.retired(expected) && !view.blocked.has(7))
  }
})

test('整段单据 · 同币跨单、同名第二单、外部主体和币种变化一律中断', () => {
  for (const gap of ['订单，合计182元', '结算单，合计182元', '另一张结算单第三项17元',
    '这张发票的明细', '这张清单第三项17元', '第四项17美元', '核对其他项目的第三项明细',
    row(second, { speaker: '乙' })]) {
    denied(read([opening, first, quotation, gap, instruction]))
  }
})

test('整段单据 · 新单据出现后仅凭行号既不能改旧单，也不能再用旧引文', () => {
  for (const gap of ['订单，合计182元', '结算单，合计182元', '下一张结算单的明细',
    '“另一张结算单第三项改为39元”只是引述', '核对这张发票的明细']) {
    const d = read([opening, first, gap, change, instruction])
    denied(d)
    assert.equal(d.live.spokenEdits?.length || 0, 0)
    assert.ok(points(d.live).includes(first))
    assert.equal(modelSource(d.live, d.rows).available(3), false)
  }
})

test('整段单据 · 省略单位或扩展行名不能绕过跨单边界', () => {
  for (const [detail, edit] of [[first, '第三项更正为26'], ['第三项金额17元', '第三项金额改为26元'],
    ['第三项费用17元', '第三项费用改成26元'], ['第三项金额17元', '第三项改为26元']]) {
    const { live, rows } = read([opening, detail, '另一张结算单的明细', edit])
    assert.equal(live.spokenEdits?.length || 0, 0, edit)
    assert.ok(points(live).includes(detail))
    assert.equal(modelSource(live, rows).available(3), false)
  }
})

test('整段单据 · 行级保留可前置或后置，币种、明细和每次改动都取自明确原句', () => {
  const doc = '报价单，合计184美元'
  for (const hold of ['请不要修改第二行', '第二行先不要动', '禁止修改第二行', '保留第二行']) {
    const lines = [doc, '第二行12美元', hold, '第五行35美元', '“第五行改成42美元”仅为引述',
      '第五行修正成36美元', '合计改为219美元']
    const { live } = read(lines)
    assert.deepEqual(live.spokenEdits?.map(e => [e.priorRef, e.at, e.value]), [[3, 5, '36'], [0, 6, '219']], hold)
    assert.ok(points(live).includes('第二行12美元'))
    assert.ok(points(live).includes('报价单，合计219美元'))
  }
  for (const gap of ['禁止修改总金额', '请勿修改另一张结算单的第三项', '第三项不要动，合计换成19元'])
    denied(read([opening, first, gap, instruction]))
  // Existing privacy policy reserves 请勿 even when it precedes a line number.
  const guarded = read([doc, '第二行12美元', '请勿修改第二行', '第五行35美元', '“第五行改成42美元”仅为引述',
    '第五行修正成36美元', '合计改为219美元'])
  assert.equal(guarded.live.spokenEdits?.length || 0, 0)
  for (const at of [2, 4, 5, 6]) assert.equal(modelSource(guarded.live, guarded.rows).available(at), false)
})

test('整段单据 · 普通转述、未闭合引语及无关命令不因上一句带引号而恢复', () => {
  for (const [prefix, last] of [
    [[opening, first, '以下是转述'], change],
    [[opening, first, '“第三项改为八元只是转述'], change],
    [[opening, first, '“第五项改为八元”只是转述'], change],
    [[first, '“第三项改为八元”只是转述'], change],
    [['展台租金19元', opening, first, '“第三项改为八元”只是转述'], '展台租金改为20元'],
  ]) {
    const { live, rows } = read([...prefix, last])
    assert.equal(live.spokenEdits?.length || 0, 0)
    assert.equal(modelSource(live, rows).available(prefix.length), false)
  }
})

test('整段单据 · 禁止用不成对、无归属、复合或跨单引述证明总额', () => {
  for (const gap of ['“第三项改为61元”', '“第三项改为61元」只是引述', '“第三项改为61元只是引述',
    '“总计改为61元”只是引述', '“第七项改为61元”仅为引用', '“第三项改为61美元”仅为引用',
    '“这张订单第三项改为61元”只是引述', '“第三项改为61元，另一单合计19元”只是引述',
    '“第三项改为61元”只是引述，先别改总额', '“第三项改为61元吗”只是引述', '第三项改为61元只是引述']) {
    const d = read([opening, first, gap, instruction])
    denied(d)
    assert.equal(d.live.spokenEdits?.length || 0, 0)
  }
  denied(read([opening, '先别改第三项', quotation, instruction]))
  denied(read([opening, quotation, first, instruction]))
  denied(read([opening, first, '第三项19元', quotation, instruction]))
  for (const line of ['“总金额改为409元”只是引述', '“第三项改为61元”只是引述']) {
    const { live } = read([opening, first, line])
    assert.equal(live.spokenEdits?.length || 0, 0)
  }
})

test('整段单据 · 私密、长数字、待核、回放或已撤回的引语不能搭桥', () => {
  for (const flags of [{ private: true }, { visibility: 'private' }, { withdrawn: true }, { gapReview: true },
    { replayed: true }, { imported: true }, { repair: { selfCorrection: true } },
    { text: quotation.replace('61', '７'.repeat(5)) }, { text: quotation.replace('61', '8'.repeat(5)) }]) {
    const d = read([opening, first, row(quotation, flags), second, instruction])
    denied(d)
    assert.equal(modelSource(d.live, d.rows).available(2), false)
  }
})

test('整段单据 · 后续撤回或不公开既能切断引语，也能撤掉已改总额', () => {
  for (const cancel of ['撤回上一句。', '上一句不要公开。']) {
    const d = read([opening, first, quotation, cancel, instruction])
    denied(d)
    hidden(d.live, d.rows, 2, '61元')
    const { live, rows } = read([...order(quotation), cancel])
    assert.equal(live.spokenEdits?.at(-1)?.after, expected)
    hidden(live, rows, 7, '409元')
  }
})

function links(live, rows, blocked) {
  const edit = live.spokenEdits.at(-1)
  const projection = {
    graph: { branches: [{ groups: [{ items: [{ id: 'card' }] }] }] },
    knowledge: { nodes: [{ id: 'source', label: expected, owner: 'single', refs: [refFor(rows[edit.at])] }] },
    publicIds: new Map([['source', 'card']]), fallback: live, blocked,
  }
  return pointEvidence(projection, rows)[0].links
}

test('整段单据 · 实时与恢复都逐行校验，延迟遮挡、篡改引述版本不会保留旧授权', () => {
  const d = read(order(quotation))
  assert.equal(d.live.spokenEdits?.at(-1)?.after, expected)
  const saved = canvasData(structuredClone({ ...d.live, engineV2: snapshotFor(d.live, d.journal) }))
  const restored = savedValueRows(saved)
  assert.equal(restored?.length, d.rows.length)
  for (const [live, rows] of [[d.live, d.rows], [saved, restored]]) {
    const complete = links(live, rows, new Set())
    assert.deepEqual(complete.map(link => link.index).sort((a,b) => a-b), rows.map((_, i) => i))
    assert.equal(complete.find(link => link.index === 5).role, '引述')
    assert.ok(!valueProjection(live, rows, new Set(), new Map())(expected))
    const blocked = new Set([5])
    assert.deepEqual(links(live, rows, blocked), [])
    assert.ok(valueProjection(live, rows, blocked, new Map())(expected) && blocked.has(7))
    live.spokenEdits.at(-1).documentRefs[4][1]++
    assert.deepEqual(links(live, rows, new Set()), [])
    hidden(live, rows, 7, '409元')
  }
})

test('整段单据 · 公开回退无引述原文，讲者仍可查证，序列化副本不能凭空恢复凭据', () => {
  const d = read(order(quotation))
  const saved = canvasData(structuredClone({ ...d.live, engineV2: snapshotFor(d.live, d.journal) }))
  for (const [live, rows] of [[d.live, d.rows], [saved, savedValueRows(saved)]]) {
    const view = screenSources(live, rows)
    assert.ok(!view.fallback.records[5].text && !JSON.stringify(view.fallback).includes('61元'))
    assert.ok(!JSON.stringify(publicReport(live)).includes('61元'))
    assert.ok(!liveMarkdown(live).includes('61元'))
    assert.ok(points(view.fallback).includes(expected))
    assert.equal(links(view.fallback, rows, view.blocked).length, rows.length)
    assert.deepEqual(links(structuredClone(view.fallback), rows, view.blocked), [])
    const unrelated = pointEvidence({
      ...view, graph: { branches: [{ groups: [{ items: [{ id: 'other' }] }] }] },
      publicIds: new Map([['proposed', 'other']]),
      knowledge: { nodes: [{ id: 'proposed', owner: 'single', label: '第三项61元', refs: [refFor(rows[5])] }] },
    }, rows)
    assert.deepEqual(unrelated[0].links, [])
    assert.equal(live.records[5].text, quotation)
    const stale = { ...live, title: quotation, subtitle: quotation }
    const front = screenSources(stale, rows).fallback
    assert.ok(!front.title.includes('61元') && !front.subtitle.includes('61元'))
  }
})

test('整段单据 · 真实投影上能按新总额找到全链，撤销后不再显示或回指它', () => {
  const lines = stories.receipt.map(([text]) => text)
  const { live, rows, journal } = read(lines)
  const projected = projectStage(stageView(live), journal, { playable: () => false })
  const current = live.spokenEdits.at(-1)
  assert.equal(current.priorRef, 0)
  const evidence = pointEvidence(projected, rows).find(node => node.label === current.after)
  assert.deepEqual(evidence?.links.map(x => x.index).sort((a, b) => a - b),
    Array.from({ length: current.at + 1 }, (_, i) => i))
  assert.ok(!JSON.stringify(projected.graph).includes(lines[6]))
  for (const undo of ['撤回上一句。', '上一句不要公开。', '撤销这次修改']) {
    const d = read(lines.slice(0, current.at + 1))
    const stage = previous => projectStage(stageView(d.live), d.journal, { playable: () => false }, previous)
    const before = stage()
    const totals = view => view.graph.branches.flatMap(b => b.groups.flatMap(g =>
      g.items.filter(p => p.performance?.kind === 'receipt').map(p => p.performance.main)))
    assert.deepEqual(totals(before), [current.value])
    d.append(undo)
    const removed = stage(before)
    assert.ok(!totals(removed).includes(current.value))
    assert.ok(!JSON.stringify(removed.graph).includes(current.after))
    assert.ok(!pointEvidence(removed, d.rows).some(node => node.label === current.after))
    hidden(d.live, d.rows, current.at, current.value + current.unit)
  }
})

test('整段单据 · 更正成立后，明细、引述、修订任一转为私密即收回派生总额', () => {
  for (const index of [1, 4, 5, 6]) {
    const { live, rows } = read(order(quotation))
    assert.equal(live.spokenEdits?.at(-1)?.after, expected)
    live.records[index] = { ...live.records[index], private: true }
    hidden(live, rows, index, live.records[index].text)
    hidden(live, rows, 7, '409元')
    assert.deepEqual(links(live, rows, new Set()), [])
  }
})
