import assert from 'node:assert/strict'
import test from 'node:test'
import { conditionalClause, hasConditionalContext } from '../src/captionScope.js'
import { voiceMotionChange } from '../src/fieldVoice.js'
import { voicePhrase } from '../src/voicePhrase.js'
import { liveSourceSafe, livingDetail } from '../src/motion/album.js'

const voice = (text, flags) => ({ final: false, serial: 8, text, ...flags })
const mark = (prefix, body = '海边栈道已经重新开放', flags) => {
  const a = voice(prefix + body, flags)
  const b = voice(prefix + body + '，接着我们', flags)
  return voicePhrase(a, b, voiceMotionChange(a, b))
}

test('完整原话仍有条件、传闻、否定、改口或疑问时不能只取出地名', () => {
  for (const prefix of [
    '若安排落实，', '假使大家都赞同，', '假定人员到齐，', '倘若春季开放，',
    '仅当值班人员在场时，', '这只是我的猜想，', '推测是', '有人传言，', '据称',
    '尚且难以确定，', '暂缓公布，', '审批仍待确认，', '前提是得到允许，',
    '只有全部表决通过，', '只 要风势转弱，', '如\u200b果有人到场，', '无需讨论吗？',
    '这里没有开放，', '本来想去', '举个例子，比如', '我收回。', '应该会到',
  ]) assert.equal(hasConditionalContext(prefix + '南边的码头。'), true, prefix)
  for (const value of [null, {}, 12, [], '', '  ', '\u200b', 'If the gate opens, go to the pier.',
    'Maybe we should see the river.', '你能去海边吗？', '先不去西岸，去东岸。', '“东岸”。'])
    assert.equal(hasConditionalContext(value), true, String(value))
})

test('若干、主要是、时间、数目和普通叙述没有被单个字误拦', () => {
  for (const phrase of [
    '备有若干件行李', '这里一如既往地安静', '这里主要是湿地', '运营团队当场决定',
    '看到这里的讲解说明', '运输通道十分重要', '这里有几棵树', '出口只有两扇门',
    '这条道路连接码头和车站', '看台的功能是容纳观众', '登记员已正式批准',
    '前方如图所示', '车厢里只有三把椅子', '湖面依然平静',
  ]) {
    assert.equal(conditionalClause(phrase + '。'), false, phrase)
    assert.equal(hasConditionalContext(phrase + '。'), false, phrase)
    assert.equal(mark(phrase + '，')?.kind, 'clause', phrase)
  }
  assert.equal(conditionalClause('车厢里只有三把椅子，才能通过验收。'), true)
})

test('并列新句可以自行反馈，前句条件本身、指代和旧图均不提升', () => {
  const origin = '如果明天天晴，就照常出发。'
  for (const prefix of [origin, '  ' + origin, '假如雨势减弱，那么开放通道！']) {
    const body = '山区道路已经恢复通车'
    assert.equal(mark(prefix, body)?.kind, 'clause')
    assert.equal(mark(prefix, '它已经恢复通车'), undefined)
    assert.equal(mark(prefix, body, { withdrawn: true }), undefined)
    assert.equal(mark(prefix, body, { final: true }), undefined)
    assert.equal(hasConditionalContext(prefix + body), true)
    assert.equal(liveSourceSafe(prefix + body), false)
    const a = voice(prefix + '大家都喜欢花园')
    assert.equal(livingDetail(a, voice(a.text + '里的鲜花')), undefined)
  }
  for (const prefix of [
    '如果天气好，', '如果条件具备。', '如果大家同意，就按时出发，',
    '暂缓公开。' + origin, '有人猜测。' + origin, '这次说错了。' + origin,
    origin + '请不要对外公开。', origin + '这是内部讨论。', origin + '现在可以走吗？',
  ]) assert.equal(mark(prefix), undefined, prefix)
})
