import test from 'node:test'
import assert from 'node:assert/strict'
import { captureReview, gapNotice, retainReview } from '../src/captureReview.js'

const defaults = { speech: 'whisper-speakers', review: true, elapsed: 85.6 }
const gap = { emptyFinal: true, at: 3.2, to: 3.7, warning: '未能完成' }
const text = '阁楼的窗户需要加固。'
function row(stream, patch = {}) {
  const input = { at: 3.2, to: 3.7, review: text, ...patch }
  const segment = { at: '01:28', to: '01:29', text: input.review }
  stream.bind(input, segment)
  return segment
}

test('an empty final can lead only to the matching existing local review, after stop', () => {
  const stream = captureReview(defaults)
  stream.observe(gap)
  const hit = row(stream, { gapReview: true })
  const rows = [row(stream, { to: 3.6 }), hit, row(stream, { at: 3.7, to: 3.9 })]
  assert.equal(stream.find(rows).status, 'waiting')
  assert.equal(stream.find(rows).index, undefined)
  stream.finish()
  const match = stream.find(rows)
  assert.equal(match.time, '01:28.8–01:29.3')
  assert.equal(match.reviewTime, match.time)
  assert.equal(match.index, 1)
  assert.equal(match.status, 'exact')
  assert.equal(JSON.stringify(match).includes(text), false)
  assert.equal(stream.find([{ ...hit }]).status, 'missing')
  assert.equal(stream.find([]).status, 'missing')
})

test('boundaries are exact and a whole surrounding group is explicitly labelled as such', () => {
  const stream = captureReview(defaults)
  const group = row(stream, { at: 1.4, to: 9.1 })
  const exact = row(stream)
  const overlap = row(stream, { at: 3.3, to: 12 })
  const earlier = row(stream, { at: 2.9, to: 3.2 })
  const duplicate = row(stream)
  const secondGroup = row(stream, { at: 1, to: 5 })
  stream.observe(gap)
  stream.finish()
  assert.equal(stream.find([earlier, overlap]).status, 'missing')
  assert.equal(stream.find([group]).status, 'group')
  assert.equal(stream.find([group]).reviewTime, '01:27.0–01:34.7')
  assert.equal(stream.find([earlier, group, exact]).index, 2)
  assert.equal(stream.find([group, secondGroup]).status, 'ambiguous')
  assert.equal(stream.find([exact, duplicate]).status, 'ambiguous')
})

test('a new capture, reconnected stream, cancellation or late callback cannot inherit a target', () => {
  const first = captureReview(defaults)
  const old = row(first)
  first.observe(gap)
  first.finish()
  const late = row(first)
  assert.equal(first.find([late]).status, 'missing')
  const other = captureReview(defaults)
  other.observe(gap)
  other.finish()
  assert.equal(other.find([old]).status, 'missing')
  const stream = captureReview(defaults)
  const before = row(stream)
  stream.observe(gap)
  stream.observe({ restart: true })
  assert.equal(stream.find([before]), null)
  stream.observe(gap)
  stream.finish()
  assert.equal(stream.find([before]).status, 'missing')
  const aborted = captureReview(defaults)
  aborted.observe(gap)
  const segment = row(aborted)
  aborted.finish('interrupted')
  assert.equal(aborted.find([segment]).index, undefined)
  assert.equal(aborted.observe(gap), false)
})

test('never infer a correspondence for malformed ranges, imported or other recognition sources', () => {
  for (const args of [[defaults, false], [{ ...defaults, speech: 'aliyun' }], [{ ...defaults, speech: 'local' }]]) {
    const stream = captureReview(...args)
    stream.observe(gap)
    assert.equal(stream.find([]), null)
  }
  const stream = captureReview(defaults)
  for (const patch of [{ at: -1 }, { at: NaN }, { at: '0' }, { to: 3.2 }, { to: Infinity },
    { private: true }, { replayed: true }, { withdrawn: true }, { cancelled: true }]) {
    stream.observe({ ...gap, ...patch })
    assert.equal(stream.find([]), null)
  }
  const disabled = captureReview({ ...defaults, review: false })
  disabled.observe(gap)
  const injected = row(disabled)
  disabled.finish()
  assert.equal(disabled.find([injected]).status, 'disabled')
})

test('privacy and omission restrictions cannot be used as shortcuts into another transcript', () => {
  for (const patch of [{ review: '请不要记录这段话。' }, { review: '候选甲\n别记这句话' },
    { omittedReview: true }, { cancelled: true }, { canceled: true }, { review: ' ' },
    { private: true }, { withdrawn: true }]) {
    assert.equal(retainReview({ review: text, ...patch }), false)
  }
  for (const patch of [{ private: true }, { withdrawn: true }, { speakerReview: 'short' },
    { captionCheck: true }, { provisional: true }, { draft: true }, { checking: true },
    { replayed: true }, { review: '这是保密材料。' }, { review: '我撤回上一句' }]) {
    const stream = captureReview(defaults)
    stream.observe(gap)
    const candidate = row(stream, patch)
    stream.finish()
    assert.equal(stream.find([candidate]).index, undefined, JSON.stringify(patch))
  }
})

test('idle guidance follows this input only, including draft-only and empty recognition', () => {
  for (const event of [{ partial: '屋顶' }, { final: '检查门锁' }, gap]) {
    const stream = captureReview({ ...defaults, records: [{ text }] })
    assert.equal(stream.spoken, false)
    for (const packet of [{ ready: true }, { elapsed: 180 }, { partial: '' }, { final: '' }, { review: text }])
      stream.observe(packet)
    assert.equal(stream.spoken, false)
    stream.observe(event)
    assert.equal(stream.spoken, true)
    stream.observe({ final: '' })
    assert.equal(stream.spoken, true)
    assert.equal(captureReview(defaults).spoken, false)
  }
})

test('multiple gaps use their source order, deduplicate and never jump to the closest wrong phrase', () => {
  const s = captureReview(defaults)
  s.observe({ ...gap, at: 17, to: 19 })
  s.observe(gap)
  s.observe(gap)
  const candidate = row(s)
  s.finish()
  const recent = s.find([candidate])
  assert.equal(recent.count, 2)
  assert.equal(recent.status, 'missing')
  assert.equal(s.find([candidate], recent.previous).index, 0)
  assert.equal(s.find([candidate], recent.previous).next, recent.ticket)
})

test('an already reviewed row that becomes restricted cannot keep an active jump', () => {
  const stream = captureReview(defaults)
  stream.observe(gap)
  const hit = row(stream)
  stream.finish()
  assert.equal(stream.find([hit]).index, 0)
  for (const field of ['private', 'withdrawn', 'captionCheck', 'speakerReview']) {
    hit[field] = true
    assert.equal(stream.find([hit]).index, undefined)
    delete hit[field]
  }
  hit.text = '我撤回上一句。'
  assert.equal(stream.find([hit]).index, undefined)
})

test('an earlier or partially covering review never substitutes for an unrecognized sound', () => {
  const stream = captureReview({ ...defaults, speech: 'whisper' })
  stream.observe({ at: 1, to: gap.at, final: '展柜的钥匙在门口。' })
  stream.observe(gap)
  const prior = row(stream, { at: 1, to: gap.at })
  const partial = row(stream, { at: gap.at + 0.1, to: gap.to })
  stream.finish()
  assert.equal(stream.find([prior, partial]).status, 'missing')
  assert.equal(stream.find([prior, partial]).index, undefined)
})

test('同一时段已有临时听写，后续静音不能遮住它，也不能把整组当成单句', () => {
  const stream = captureReview(defaults)
  const tagged = { ...gap, hadDraft: true }
  stream.observe(tagged)
  stream.observe({ ...gap, at: 8, to: 9 })
  const group = row(stream, { at: 1, to: 5 })
  assert.equal(stream.find([group]).status, 'waiting')
  stream.finish()
  const hit = stream.find([group])
  assert.equal(hit.hadDraft, true)
  assert.equal(gapNotice(hit), '这段有临时听写，未能定稿。')
  assert.equal(gapNotice(stream.gapRange(tagged)), gapNotice(hit))
  assert.doesNotMatch(gapNotice(stream.find([group], hit.next)), /临时|停顿|环境声/)
  assert.equal(hit.number, 1)
  assert.equal(hit.status, 'group')
  assert.equal(hit.short, undefined)
  assert.equal(stream.find([group], hit.next).hadDraft, undefined)
  assert.equal(stream.find([group], hit.next).number, 2)
  assert.equal(JSON.stringify(hit).includes(text), false)
})

test('临时听写标志只说明缺口来源，不开放复听权限或覆盖原来的分歧', () => {
  const stream = captureReview({ ...defaults, review: false })
  stream.observe({ ...gap, hadDraft: true })
  const exact = row(stream)
  stream.finish()
  const disabled = stream.find([exact])
  assert.equal(disabled.hadDraft, true)
  assert.equal(disabled.status, 'disabled')
  assert.equal(disabled.index, undefined)
  const other = captureReview(defaults)
  other.observe({ ...gap, hadDraft: 'true' })
  assert.equal(other.find().hadDraft, undefined)
  other.observe({ reconnecting: true })
  assert.equal(other.find(), null)
  other.observe({ ...gap, private: true, hadDraft: true })
  assert.equal(other.find(), null)
  other.observe({ ...gap, hadDraft: true })
  other.observe({ at: gap.at, to: gap.to, review: '两行的前文。\n另一行的前文。', reviewReason: 'conflict', gapReview: true })
  assert.equal(other.find().conflict, true)
  assert.equal(other.find().hadDraft, undefined)
})
