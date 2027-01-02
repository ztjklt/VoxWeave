import { strict as assert } from 'node:assert'
import test from 'node:test'
import { isPrivate } from '../src/meetingGraph.js'
import { privateTurn } from '../server/topicEvents.js'
import { privateWithdrawal, withholdNextScreen } from '../src/withdrawal.js'
import { printRestriction } from '../src/materialPrivacy.js'
import { displayContext } from '../src/displayAdverb.js'
import { withheldIntent } from '../src/presentationIntent.js'
import { matchPresentation } from '../src/presentationMatch.js'

const expectScope = (text, scope) => {
  assert.equal(!!isPrivate(text), !!scope, text)
  assert.equal(!!privateTurn(text), !!scope, text)
  assert.equal(!!withholdNextScreen(text), scope === 'next', text)
  assert.equal(!!privateWithdrawal({ text, recorded: true }), scope === 'prior', text)
}

test('recipient and medium restrictions only affect an adjacent utterance with a standalone anchor', () => {
  for (const action of ['先不要向观众展示', '不允许让其他人看见', '先别拿去投影', '禁止对公众公开', '不许给同事听']) {
    expectScope('上一句' + action + '。', 'prior')
    expectScope('下一句话' + action + '。', 'next')
    expectScope('这一部分' + action + '。', 'current')
    expectScope('下一句话' + action + '，交接地点在观测台。', 'current')
  }
  for (const line of ['请不要向游客收费。','请不要跟观众说话。','我没有让同事看见。']) expectScope(line)
})

test('nouns ending in 分 are not permission, even with two instructions and no space', () => {
  for (const noun of ['新产品的成分','评委的评分','这部分','满分','刚才的得分']) {
    for (const part of ['', '，', ' ', '\u200b']) {
      const line = noun + part + '别展示'
      expectScope(line, 'current')
      assert.ok(printRestriction(line), line)
      assert.ok(withheldIntent(line), line)
    }
  }
  for (const line of ['特别展示区', '两位同学分别展示作品。', '按类别展示。','照片里分别展示旧址和新馆。']) {
    expectScope(line)
    assert.ok(!printRestriction(line), line)
  }
})

test('ignoring an adverb must not shift the offsets used to veto the following image', () => {
  const name = '公园全景图'
  const card = { title: name, name, id: 'frame', visibility: 'auto' }
  const line = '两位同学分别展示，' + name + '别展示。'
  const context = displayContext(line)
  assert.equal(context.length, line.length)
  assert.equal(context.indexOf(name), line.indexOf(name))
  expectScope(line, 'current')
  assert.equal(matchPresentation(line, [card], { localNames: true }), null)
})
