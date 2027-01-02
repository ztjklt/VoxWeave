import test from 'node:test'
import assert from 'node:assert/strict'
import { collect } from '../src/live.js'
import { spokenExcerpt } from '../src/spokenExcerpt.js'
import { appendExcerpt } from '../src/corrections.js'
import { detectRepair } from '../server/asrRepair.js'

const row = (text, patch) => ({ text, recorded: true, speaker: '甲', ...patch })
const pick = (text, limit = 40) => spokenExcerpt(row(text), limit)?.point

test('只有同粒度、递进的两段短日程整句保留，原逗号、空格和时段照录', () => {
  for (const text of [
    '清晨出发，傍晚返回。', '中午开幕，下午散场。', '早晨进货, 下午送货。',
    '星期二培训，星期天讨论。', '礼拜二上课，周四考试。', '周一备课，周日复习。',
    '前天动工，今天完工。', '今天彩排，明天演出。',
  ]) {
    const literal = text.slice(0, -1)
    const branch = collect([], row(text))[0]
    assert.equal(pick(text, literal.length), literal)
    assert.deepEqual(branch.points, [literal])
    assert.equal(branch.label, '甲·1')
    assert.equal(branch.spokenTopic, undefined)
    assert.notEqual(pick(text, literal.length - 1), literal)
  }
})

test('不并入单侧主角、改口、命名、明确否定或不公开的后文', () => {
  assert.equal(pick('昨天演出，今天把书还给邻居。'), '今天把书还给邻居')
  assert.equal(pick('上午开会，下午不排练。'), '下午不排练')
  assert.equal(pick('上午开会，下午排练？'), '上午开会，下午排练？')
  assert.equal(pick('今天开会，明天上课。后半句不要公开。'), undefined)
  assert.equal(pick('今天开会，明天上课。刚才说错了。'), undefined)
  assert.deepEqual(spokenExcerpt(row('上午出发，下午排练。给活动起了名字，叫海风会。'), 40),
    { label: '海风会', point: '叫海风会' })
  for (const text of [
    '上午开会，早上排练。','当天开会，明天排练。','明天开会，昨天排练。',
    '周一开会，下午排练。','上午开会，下午开会。','上午花园，下午码头。',
    '上午开会，下午急救。','上午开会，下午手术。','周一报名，周二取消。',
    '上午开会，下午排练，晚上演出。','上午开会。下午排练。','上午开会，下午排练，',
  ]) assert.notEqual(pick(text), text.replace(/[。，]$/u, ''), text)
})

test('不跨说话人转述边界或修订状态扩大摘录，无关后句不改变先前重点', () => {
  const current = row('周四讨论，周六汇报。')
  for (const flags of [{ public: false }, { visible: false }, { hidden: true }, { review: true },
    { captionCheck: true }, { gapReview: true }, { noRecord: true }, { repair: { selfCorrection: true } }])
    assert.equal(spokenExcerpt({ ...current, ...flags }, 40)?.point, '周四讨论')
  for (const flags of [{ private: true }, { draft: true }, { partial: true }, { withdrawn: true }, { final: false }])
    assert.equal(spokenExcerpt({ ...current, ...flags }, 40), undefined)
  const after = extra => spokenExcerpt(current, 40, [current, extra], 0)?.point
  assert.equal(spokenExcerpt(current, 40, [row('他说。'), current], 1).point, '周四讨论')
  assert.equal(after(row('刚才说错了。')), '周四讨论')
  for (const extra of [row('刚才说错了。', { private: true }), row('刚才说错了。', { speaker: '乙' }),
    row('下面谈一下建议。'), row('如果有票，我们就走。')])
    assert.equal(after(extra), current.text.slice(0, -1))
})

test('重复起句待核时，先前的完整日程仍绑定原来的一条来源', () => {
  const first = row('今天签到，明天考试。')
  const second = row('今天签到，明天开会。')
  second.repair = detectRepair(second.text, [first.text])
  assert.equal(second.repair?.falseStart, true)
  const a = appendExcerpt([], {}, first, 0, [first])
  const b = appendExcerpt(a.outline, a.sources, second, 1, [first, second])
  assert.deepEqual(b.outline[0].points, [first.text.slice(0, -1)])
  assert.deepEqual(b.outline[0].pointSources, [0])
  assert.deepEqual(b.sources, a.sources)
})
