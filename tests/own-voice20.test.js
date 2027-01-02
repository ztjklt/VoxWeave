import assert from 'node:assert/strict'
import test from 'node:test'
import { disclaimedRelation, oralReport, quotedAt, supportedAssertion } from '../src/engine/claimScope.js'
import { evidenceIndex, precedingScope } from '../src/engine/transcript.js'

test('第一人称描述说话过程或回忆说话内容，不引入另一位说话人', () => {
  for (const text of [
    '我说着说着就笑了起来。', '我讲着讲着就忘了自己说到哪儿了。',
    '我说着说着就忘了刚刚在讲什么。', '我终于想起我刚才要说什么了。',
    '我说着说着就...', '我讲着讲着就笑了。', '我说着说着就忘了接下来要讲什么了。',
    '我说着说着就…', '我说着说着就停下来了。', '我们讲着讲着，就走到了河边。',
    '我终于想起要说什么了', '我突然想起来自己准备讲什么了。',
    '我说着说着就忘了自己要说什么了。', '我讲着讲着就想起我本来要讲什么了。',
  ]) assert.equal(oralReport(text), false, text)
})

test('另一位讲者、引用和嵌套转述仍保留归属', () => {
  for (const text of [
    '班长说着说着就停下来了。', '我同事终于想起要说什么了。', '我终于想起他要说什么了。',
    '我终于想起要说什么了，老陈说先关窗。', '我说着说着就发现小周讲明天停课了。',
    '我说着说着就听见有人说门开了。', '我说着说着就转述了他的意见。',
    '我说着说着就听老王宣布改期了。', '我说着说着就念出同学的留言。', '我说着说着就转达了通知。',
    '我说着说着就听到了原话。', '我说着说着就听到导师强调要公开。',
    '我终于想起要说什么了：“明天开会。”', '“我说着说着就停下来了。”',
    '我说着说着就问他要不要走。', '我终于想起要说什么了。小陈指出方案有误。',
  ]) assert.equal(oralReport(text), true, text)
  assert.equal(supportedAssertion('先关窗', '我说着说着就听见老陈说先关窗。'), false)
  const text = '小陈说。我终于想起要说什么了。'
  assert.equal(quotedAt(text, text.indexOf('我')), true)
  assert.equal(precedingScope(['老师说。', '我说着说着就停下来了。'].map(text => ({ text, speaker: '甲' })), 1), 'reported')
})

test('疑问和隐私指令不因第一人称句式放宽', () => {
  assert.equal(oralReport('我说着说着就要不要了'), true)
  assert.equal(oralReport('我说着说着就撤回了'), true)
  assert.equal(oralReport('我说着说着就怎么了'), true)
  for (const text of ['我终于想起要说什么了？', '我说着说着就忘了吗。', '我讲着讲着就跑题了，对吧？']) {
    assert.equal(oralReport(text), true, text)
    assert.equal(disclaimedRelation(text), true, text)
  }
  for (const text of ['我说着说着就别记了。', '我说着说着就提醒大家别上屏。', '我终于想起要说什么了，请不要记录。']) {
    assert.equal(oralReport(text), true, text)
    assert.equal(evidenceIndex([{ text, sourceId: 'a', revision: 1 }]).size, 0, text)
  }
})
