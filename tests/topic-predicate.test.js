import assert from 'node:assert/strict'
import test from 'node:test'
import { spokenExcerpt } from '../src/spokenExcerpt.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'

function pick(text, extra = {}, limit = 40) {
  const row = { text, final:true, recorded:true, ...extra }
  return spokenExcerpt(row, limit, [row], 0)?.point
}
const examples = [
  '安静读书这件事，还真有点奢侈',
  '换一种材料这个办法，确实很管用',
  '给老楼加电梯的事，真的不容易',
  '孩子们的第一个作品，实在是小巧',
  '大风过后，路上收拾树枝这件事，相当费劲',
  '这么小的音箱,声音却很清楚',
  '听惯了合唱，独自登台这种事，还是有些紧张',
  '十年前的这座桥，确实很漂亮',
  '这么多的图纸，实在很难搬',
  '总在晚上值班这件事，原来如此辛苦',
]
test('a spoken topic and its assessment stay together, including a short lead-in', () => {
  for (const text of examples) assert.equal(pick(text + '。'), text, text)
  const line = '刚下过雪。' + examples[4] + '。'
  assert.equal(pick(line), examples[4])
})
test('a recorded assessment retains a single verbatim evidence link', () => {
  for (const text of examples) {
    const base = {records:[], sources:{}, outline:[], speech:'local', writer:'excerpt'}
    const row = { recorded:true, final:true, text:text + '。' }
    const result = recordedExcerpt(base, row, 0)
    assert.deepEqual(result.outline.map(entry=>entry.points), [[text]])
    assert.deepEqual(result.outline[0].pointSources,[0])
    assert.equal(result.outline[0].links, undefined)
  }
})
test('an unfinished identification leaves no fragment in the public list', () => {
  for (const text of [
    '这个问题的原因是', '我想了解大家到底是', '我们刚核对过，他其实是',
    '项目的目标是', '护士问我们两位是', '再看这张图，左边的数字是',
    '新的截止日期是', '这里的主要工作是', '第二种材料是',
    '他们两个人一直都是', '他先看看咱们俩是', '第五个选项是',
  ]) assert.equal(pick(text+'。'),undefined,text)
  assert.equal(pick('轮值表已经贴好。今天的安排是。'),'轮值表已经贴好')
})
test('questions, proper predicates, affirmatives and idioms remain intact', () => {
  for(const text of ['这个问题的原因是断电','他一直都很自以为是','凡事都要实事求是','大家说得是','他认为这样做才是实事求是','你说的是谁？','要不要换一种材料？','他们原来都是老师','老设备还是能用'])
    assert.equal(pick(text),text,text)
})
test('a prefatory qualification is not erased and scope never crosses a full stop', () => {
  for (const prefix of ['如果天气转好，','听说','也许','并不是说','请问']) {
    const text=prefix+examples[1]
    const p=pick(text+'。')
    assert.ok(!p || p===text)
  }
  for (const flag of ['private','withdrawn','partial','draft','speakerReview'])
    assert.equal(pick(examples[0],{[flag]:true}),undefined)
  assert.equal(pick(examples[4]+'，这句话请不要上屏。'),undefined)
  assert.notEqual(pick('昨天去了郊外。真的特别拥挤。'),'昨天去了郊外。真的特别拥挤')
  assert.ok(!pick(examples[4],{},11))
})
