import test from 'node:test'
import assert from 'node:assert/strict'
import { privateTurn } from '../server/topicEvents.js'
import { restrictedReading } from '../server/speechPrivacy.js'
import { isPrivate } from '../src/meetingGraph.js'
import { privateWithdrawal, withholdNextScreen } from '../src/withdrawal.js'
import { reportText } from '../src/reportPolicy.js'

function verify(text, scope) {
  const blocked = scope !== 'open'
  for (const check of [isPrivate, privateTurn, restrictedReading])
    assert.equal(!!check(text), blocked, text)
  assert.equal(!!withholdNextScreen(text), scope === 'next', text)
  assert.equal(!!privateWithdrawal({ text, recorded: true }), scope === 'before', text)
  if (blocked) assert.equal(!!reportText(text), false, text)
}

test('口头要求不对外透露，范围只跟随完整原句', () => {
  for (const text of [
    '这段内容先别讲给大家听。', '不要将这个数字透露给别人。', '这是报价，不要说给外人听。',
    '我不想让听众知道这件事。','我下一句先别跟别人讲。这就是整个计划。',
    '这部分别展示。', '两个要分别展示，第三个别展示。','这组先拆分，别展示。',
  ]) verify(text, 'current')
  for (const text of ['请勿将下一句话说给外人听。','下一句不要往外说。','我下一句先别跟别人讲。'])
    verify(text, 'next')
  for (const text of ['别把刚才那句话说给别人听。','刚才我说的话不要让听众听到。','上一句不要转述给别人。'])
    verify(text, 'before')
})

test('副词、台词、问题和收声提醒不会意外改变投屏范围', () => {
  for (const text of [
    '他在课上说：别把这件事说出去。', '例句：不要将这段话转告他人。','请不要跟别人说笑。',
    '下一句不要说出去吗？','别让观众听到杂音。','两组分别展示设备。','大家按类别展示。',
    '这回特别展示一组童画。','下一句说的是故事中那句“别把这件事说出去”。',
  ]) verify(text, 'open')
})
