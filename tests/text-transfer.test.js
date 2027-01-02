import test from 'node:test'
import assert from 'node:assert/strict'
import { transcriptText } from '../src/listen.js'
import { textTransferNotice } from '../src/textTransfer.js'

const row = { speaker: '讲者甲', at: '00:16', recorded: true, text: '一起讨论社团招新。' }
const live = {
  id: 'local-notice', title: '社团活动', records: [row], outline: [],
  reviews: [{ text: '讲者校对稿' }], interruptedDrafts: [{ text: '未完成的发言' }],
  desk: { notes: '台前备忘' },
}

test('未选中的本机材料不影响公开原文和公开速览', () => {
  for (const copying of [true, false]) {
    assert.equal(textTransferNotice(live, 'original', false, copying), '')
    const anonymous = { ...live, records: [{ ...row, speaker: '' }] }
    assert.equal(textTransferNotice(anonymous, 'original', true, copying), '')
    const privateRow = { ...live, records: [{ ...row, private: true }] }
    assert.equal(textTransferNotice(privateRow, 'outline', true, copying), '')
  }
})

test('隐去的署名来自本场、存档或讲者设置，原文确认后仍可完整保留', () => {
  for (const copying of [true, false]) {
    for (const data of [live, { ...live, hideNames: true }, { ...live, desk: { hideNames: true } }]) {
      const note = textTransferNotice(data, 'original', data === live, copying)
      assert.match(note, /隐藏.*署名/u)
      assert.doesNotMatch(note, /讲者甲|社团招新|待核对/u)
      assert.match(transcriptText(data.records), /讲者甲/u)
    }
  }
  const awaiting = { ...live, records: [{ ...row, speakerReview: true }] }
  assert.doesNotMatch(transcriptText(awaiting.records), /讲者甲/u)
  assert.doesNotMatch(textTransferNotice(awaiting, 'original', true), /署名/u)
})

test('按公开原话规则识别私密、待核、已撤回和口头撤回，确认文案不引用原句', () => {
  for (const records of [
    ...[{ private: true }, { visibility: 'private' }, { captionCheck: true }, { speakerReview: true },
      { gapReview: true }, { withdrawn: true }, { final: false }].map(flag => [{ ...row, ...flag }]),
    [row, { ...row, text: '撤回上一句。' }],
  ]) {
    for (const copying of [true, false]) {
      const note = textTransferNotice({ ...live, records }, 'original', false, copying)
      assert.match(note, /未公开|待核对/u)
      assert.doesNotMatch(note, /讲者甲|社团招新|台前备忘|撤回上一句/u)
    }
  }
})

test('本机复听和临时稿均提示，隐藏标题仅在写入文件名时提示', () => {
  assert.match(textTransferNotice(live, 'reviews'), /未公开.*复听/u)
  assert.match(textTransferNotice(live, 'drafts'), /临时稿/u)
  const hidden = { ...live, title: '留给讲者的备注', records: [row, { ...row, text: '留给讲者的备注', private: true }] }
  const note = textTransferNotice(hidden, 'outline', false)
  assert.match(note, /文件名.*标题/u)
  assert.doesNotMatch(note, /留给讲者/u)
  assert.equal(textTransferNotice(hidden, 'outline', false, true), '')
})

test('讲者刚刚隐藏署名，文件名不得沿用旧存档的公开范围', () => {
  const data = { ...live, title: '讲者甲的建议', desk: { hideNames: false },
    outline: [{ label: '进展', points: [row.text] }], sources: { 进展: [0] } }
  assert.equal(textTransferNotice(data, 'outline', false), '')
  assert.match(textTransferNotice(data, 'outline', true), /文件名.*标题/u)
  assert.equal(textTransferNotice(data, 'outline', true, true), '')
})
