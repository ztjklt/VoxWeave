import assert from 'node:assert/strict'
import test from 'node:test'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { createShadow } from '../src/engine/adapters.js'
import { documentLineMatches, verifiedDocument } from '../src/engine/documentTotal.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { savedValueRows } from '../src/engine/valueProjection.js'
import { snapshotFor } from '../src/engine/storage.js'
import { canvasData } from '../src/sessions.js'
import { modelSource } from '../src/legacyPublication.js'
import { publicReport } from '../src/publicReport.js'
import { correctRecording } from '../src/recordingSpan.js'

const heading = '这张收据合计86.50元'
const count = '查到两笔交易', first = '第一笔23.40元'
const opening = count + '，' + first
const second = '第二笔63.10元', edit = '第二笔改成62.10元'
const words = [heading, opening, second, edit]

function run(lines, pause = 0, speech = 'whisper-speakers') {
  const app = streamProjector(speech)
  const frames = lines.map((line, i) => {
    const at = i + (i === lines.length - 1 ? pause : 0)
    const event = typeof line === 'string' ? { final: line } : line
    const { graph } = app.advance({ speaker: 1, at, to: at + .8, time: at * 1000 + 800, ...event })
    return graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
      .find(p => p.performance?.kind === 'receipt')?.performance
  })
  return { live: app.session(), frames, bill: frames.at(-1) }
}

test('笔数连首笔与拆开说都只改第二笔，停顿不改变来源或原总额', () => {
  for (const gap of [0, 14]) for (const start of [[opening], [count, first]]) {
    const lines = [heading, ...start, second, edit]
    const { live, frames, bill } = run(lines, gap)
    const at = lines.length - 1
    assert.equal(documentLineMatches(live.records, at, '第二笔', '元'), true)
    assert.deepEqual(live.records.map(r => r.text), lines)
    assert.deepEqual(live.spokenEdits.map(e => [e.priorRef, e.at, e.before, e.after]),
      [[at - 1, at, second, '第二笔62.10元']])
    assert.deepEqual(frames.at(-2).items.map(x => x.value), ['23.40', '63.10'])
    assert.equal(bill.owner, frames[0].owner)
    assert.deepEqual([bill.action, bill.main, bill.expected], ['revise', '86.50', 2])
    assert.deepEqual(bill.items.map(x => x.value), ['23.40', '62.10'])
    assert.equal(modelSource(live).available(at), true)
  }
})

test('同价、中文金额、无标点和更多明细均按已陈述序号绑定', () => {
  for (const separator of ['：', ',', '；', '。', '']) {
    const { live, bill } = run(['这张发票合计六十元。', '我们核实了两笔支出' + separator + '第一笔是三十元。',
      '第二笔三十元。', '第二笔更正为二十九元。'])
    assert.equal(live.spokenEdits[0].priorRef, 2)
    assert.deepEqual(bill.items.map(x => x.value), ['30', '29'])
  }
  const { live, bill } = run([heading, '找出3笔支付:第1笔的金额为21元', second, '第三笔12元',
    '第二笔从63.10元改成62.10元'])
  assert.deepEqual(live.spokenEdits.map(e => [e.priorRef, e.at]), [[2, 4]])
  assert.deepEqual(bill.items.map(x => x.value), ['21', '62.10', '12'])
})

test('首笔没有独立来源，缺新值、越界、歧义、插话、跨单与错误旧值不能补证', () => {
  const invalid = [
    '又查到两笔交易，第一笔23元', '找到两笔交易，第二笔23元', '查到一笔交易，第一笔23元',
    '核实两笔交易，第一笔23美元', '查到两笔付款，第一笔23元，费用四元',
    '确认两笔交易，第一笔大约23元', '找到两笔交易，第一笔2 3元', '查到两笔交易，第一笔12345元',
    '查到两笔交易，第一笔九点三十元', '两笔交易，第一笔23元', '“查到两笔交易，第一笔23元”',
  ]
  for (const lines of [
    ...invalid.map(x => [heading, x, second, edit]),
    ...['另一张发票合计九十元', '等一下', '第三笔20元', '第二笔96元', '查到两笔交易'].map(x =>
      [heading, opening, x, second, edit]),
    ...['第二笔说错了', '第二笔改成62.10美元', '第二笔改成62.10', '第二笔改成62.10元吗？',
      '第一笔改成62.10元', '合计改成62.10元', '“第二笔改成62.10元”只是引述', '另一张发票，第二笔改成62.10元',
      '第二笔改成62.109元'].map(x => [heading, opening, second, x]),
    ['第二笔64元', heading, opening, second, '第二笔从64元改成62.10元'],
    ['以下是一个例子。', ...words], ['有人说', '嗯', ...words],
  ]) {
    const { live, bill } = run(lines)
    assert.equal(live.spokenEdits?.length || 0, 0, lines.join('/'))
    assert.ok(!bill?.items.some(item => item.value === '62.10'))
  }
})

test('同一发言不跨人、不跨隐私缺口，显式断开的顺序与旧版本也不可用', () => {
  for (const i of [0, 1, 2, 3]) for (const flags of [
    { private: true }, { speaker: 2 }, { withdrawn: true }, { draft: true }, { speakerReview: 'change' },
  ]) {
    const lines = words.map((final, k) => k === i ? { final, ...flags } : final)
    assert.equal(run(lines).live.spokenEdits?.length || 0, 0)
  }
  const records = words.map((text, order) => ({ recorded: true, speaker: '甲', text, order }))
  for (const extra of [{ order: 5 }, { imported: true }, { replayed: true }, { verifiedShort: true },
    { event: 'replace' }, { revision: 2 }, { partial: true }, { final: false }, { gapReview: true }]) {
    const next = records.map((r, i) => i === 1 ? { ...r, ...extra } : r)
    assert.equal(documentLineMatches(next, 3, '第二笔', '元'), false)
  }
  assert.equal(documentLineMatches(records, 3, '第二笔', '元', new Set([1])), false)
})

function logged() {
  const live = { id: 'counted-lines', title: '明细', writer: 'excerpt', speech: 'whisper-speakers',
    theme: 'ink', records: [], outline: [], sources: {} }
  const book = createShadow(live.id, () => 0)
  const append = text => {
    const record = { text, speaker: '甲', recorded: true }
    const records = [...live.records, record]
    book.sync(records)
    const next = recordedExcerpt(live, record, records.length - 1, book.rows)
    Object.assign(live, { records, outline: next.outline, sources: next.sources, spokenEdits: next.spokenEdits })
  }
  words.slice(0, 3).forEach(append)
  const replace = i => {
    live.records = live.records.map((r, k) => k === i ? correctRecording(r, r.speaker) : r)
    book.sync(live.records)
  }
  return { live, book, append, replace }
}

test('日志原位同字换版使合句失效，即使目标和更正两个端点未变', () => {
  for (const index of [0, 1, 2]) {
    const pending = logged()
    pending.replace(index)
    assert.equal(pending.book.rows[index].revision, 2)
    pending.append(edit)
    assert.equal(pending.live.spokenEdits?.length || 0, 0)
    assert.equal(modelSource(pending.live).available(3), false)
  }
  for (const index of [0, 1, 2, 3]) {
    const { live, book, append, replace } = logged()
    append(edit)
    assert.equal(live.spokenEdits.length, 1)
    replace(index)
    assert.equal(verifiedDocument(live, book.rows, live.spokenEdits[0]), false)
    assert.equal(modelSource(live, book.rows).available(3), false)
    assert.equal(modelSource(live).available(3), false)
    assert.ok(!JSON.stringify(publicReport(live)).includes('62.10'))
  }
})

test('只用原日志或已核实存档，不能交换、插入或借用别处的合句凭证', () => {
  const { live, book, append } = logged()
  append(edit)
  const step = live.spokenEdits[0], rows = book.rows
  assert.equal(verifiedDocument(live, rows, step), true)
  assert.deepEqual([step.priorSourceId, step.sourceId], [rows[2].sourceId, rows[3].sourceId])
  assert.equal(verifiedDocument(live, rows, step, new Set([1])), false)
  assert.equal(verifiedDocument(live, rows, { ...step, documentRefs: [] }), false)
  for (const extra of [{ sourceId: 'r99' }, { sourceId: rows[0].sourceId }, { seq: 7 },
    { revision: 2 }, { imported: true }, { event: 'split' }])
    assert.equal(verifiedDocument(live, rows.map((r, i) => i === 1 ? { ...r, ...extra } : r), step), false)
  const swapped = rows.map((r, i) => i < 2 ? { ...r, sourceId: rows[1 - i].sourceId } : r)
  assert.equal(verifiedDocument(live, swapped, step), false)
  const saved = canvasData(structuredClone({ ...live, engineV2: snapshotFor(live, book) }))
  const archived = savedValueRows(saved)
  assert.equal(verifiedDocument(saved, archived, saved.spokenEdits[0]), true)
  assert.equal(verifiedDocument(saved, structuredClone(archived), saved.spokenEdits[0]), false)
  assert.equal(modelSource(saved).available(3), true)
  saved.records[1].private = true
  assert.equal(verifiedDocument(saved, archived, saved.spokenEdits[0]), false)
  assert.equal(modelSource(saved).available(3), false)
})

test('明细撤销、禁用、否定示例均退出当前收据，旁人和引语不冒充本人', () => {
  for (const speech of ['whisper-speakers', 'aliyun']) {
    for (const next of ['撤回上一句。', '上一句不要公开。', '撤销这次修改。', '这次更正请撤销。',
      '上一句别分享给其他人', '这次更正请不要写进报告', '上一句只是一个例子。']) {
      const { live, frames, bill } = run([...words, next], 0, speech)
      assert.equal(frames.at(-2).action, 'revise')
      assert.ok(!bill?.items.some(x => x.value === '62.10'), speech + next)
      assert.equal(modelSource(live).available(3), false, speech + next)
    }
    for (const next of [{ final: '这次更正请撤销。', speaker: 2 }, '“这次更正请撤销”只是引述。']) {
      const { live } = run([...words, next], 0, speech)
      assert.equal(modelSource(live).available(3), true)
    }
  }
})
