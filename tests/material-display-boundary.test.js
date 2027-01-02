import test from 'node:test'
import assert from 'node:assert/strict'
import {
  printNotice, printRestriction, scanReview, sensitivePrint, sparseSensitive,
} from '../src/materialPrivacy.js'

const limits = [
  '禁止上大屏', '请勿拿去投影', '谢绝转载', '严禁外泄',
  '不要向观众展示', '禁止对公众展示', '仅限团队内部', '非授权勿展示',
  '未经许可请勿向外部人员转发', '请不要把该页给他人传阅', '仅供本部门内部使用',
]

test('an explicit distribution or display restriction survives a caption, a short line or sparse high-confidence OCR', () => {
  for (const phrase of limits) {
    const line = [...phrase].join(' \n')
    assert.equal(printRestriction(line), true, phrase)
    assert.equal(sensitivePrint(line), true, phrase)
    assert.equal(sparseSensitive(line, []), true, phrase)
    assert.equal(scanReview({ text: line, confidence: 96 }), 'sensitive', phrase)
  }
})

test('only a standalone instruction carries the scope to a file or a following image', () => {
  for (const phrase of limits) {
    assert.equal(printNotice('本报告：' + phrase + '。'), 'file', phrase)
    assert.equal(printNotice('下一张图，' + phrase + '。'), 'next', phrase)
    assert.equal(printNotice('他说“本报告' + phrase + '”。'), undefined)
    assert.equal(printNotice('上图' + phrase + '。'), undefined)
  }
})

test('an audience, channel, display device or unrelated negation does not create a restriction alone', () => {
  for (const s of [
    '向观众展示流程', '对公众展示原理', '节目分别展示', '面向团队', '给其他人介绍',
    '投影仪开关', '不可接通投影仪', '不允许使用高音喇叭', '机构内部结构图',
    '拿去检查', '不在大屏幕旁停留', '将图片投到大屏上', '切勿触摸',
    '未经剪裁的图像', '不同类型的投影机', '外部人员登记', '仅限身高一米以上',
  ]) {
    assert.equal(printRestriction(s), false, s)
    assert.equal(printNotice('本报告' + s), undefined, s)
    assert.equal(scanReview({ text:s, confidence:95 }), '', s)
  }
})
