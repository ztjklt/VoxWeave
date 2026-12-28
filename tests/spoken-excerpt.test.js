import test from 'node:test'
import assert from 'node:assert/strict'
import { collect, fieldTextLimits, asNotes, parseNotes } from '../src/live.js'
import { appendExcerpt } from '../src/corrections.js'

const row = (text, patch = {}) => ({ text, recorded: true, speaker: '甲', ...patch })
const first = (text) => collect([], row(text))[0]
const point = (text) => first(text)?.points[0]

test('a literal name outranks its preamble and its original spelling is retained', () => {
  const named = first('经过讨论我们给它想了个名字，叫灰度索引。')
  assert.equal(named.label, '灰度索引')
  assert.equal(named.points[0], '叫灰度索引')
  const follow = collect([named], row('灰度索引可以同时改变多份样本。'))
  assert.equal(follow.length, 1)
  assert.equal(follow[0].points.length, 2)
  assert.equal(named.points.length, 1)
  assert.equal(first('我们把这种方法称为“平行空间”。').label, '平行空间')
  for (const input of [
    '你觉得它应该叫做灰度索引吗？',
    '也许以后会称为灰度索引。',
    '它不叫灰度索引。',
    '这位老师叫做陈青。',
  ]) {
    assert.equal(first(input)?.spokenTopic, undefined)
  }
})

test('field excerpts keep the action and its subject together and remain editable', () => {
  const action = '旁边的检查程序，既能发现预设参数，又能直接修复已损坏的数据'
  const text = '我们的各种配置文件现在都已经保存在另外一个目录里。' + action + '。之前呢，我们提供帮助。'
  assert.equal(point(text), action)
  const outline = [first(text)]
  assert.deepEqual(parseNotes(asNotes(outline), [], false, fieldTextLimits)[0].points, [action])
  assert.equal(point('如果条件允许，我们就增加三台设备。'), '如果条件允许，我们就增加三台设备')
  assert.equal(
    point('我发现关键不是增加样本，而是先把抽样顺序改掉。'),
    '我发现关键不是增加样本，而是先把抽样顺序改掉',
  )
  assert.equal(point('问题'.repeat(25)), undefined)
})

test('money retains qualifiers, full units and order without deriving a sum', () => {
  const pair = '第一笔约为1,200元，第二笔三百五十块钱'
  assert.equal(point('我们从云端找到原来的销售记录了。' + pair + '。'), pair)
  assert.equal(point('我没有付两次，实际只花了10.8元。'), '我没有付两次，实际只花了10.8元')
  assert.equal(point('总数还在确认。说错了，刚才的数字作废。'), undefined)
  const list = '商户系统里登记了两次扣款第一笔99块付款时间下午一点三十五第二笔付款时间下午一点三十五共计99块'
  assert.ok(list.includes(point(list)))
  assert.match(point(list), /99块/)
})

test('holds a transition or sign-off without reusing the preceding point, keeps later content', () => {
  const firstTurn = appendExcerpt([], {}, row('我们需要提高引擎效率。'), 0)
  for (const text of [
    '更不用说还有。',
    '再举个例子，比如说。',
    '我们想了个名字。',
    '欢迎大家点赞。',
    '下期我们来讲别的内容。',
  ]) {
    const held = appendExcerpt(firstTurn.outline, firstTurn.sources, row(text), 1)
    assert.equal(held.active, -1, text)
    assert.equal(held.outline, firstTurn.outline)
    assert.equal(held.sources, firstTurn.sources)
  }
  const second = appendExcerpt(
    firstTurn.outline,
    firstTurn.sources,
    row('更不用说还有。运行内存也减少了三成。'),
    2,
  )
  assert.deepEqual(second.outline[0].pointSources, [0, 2])
  assert.deepEqual(second.sources[second.outline[0].label], [0, 2])
  assert.equal(second.outline[0].points[1], '运行内存也减少了三成')
  assert.deepEqual(firstTurn.outline[0].pointSources, [0])
})

test('speaker uncertainty, corrections and private material cannot poison an earlier group', () => {
  for (const patch of [
    { speakerReview: 'change' },
    { draft: true },
    { private: true },
    { partial: true },
    { withdrawn: true },
    { final: false },
  ]) {
    assert.deepEqual(collect([], row('我们把它称为新项目。', patch)), [])
  }
  assert.deepEqual(collect([], row('不要公开。我们把它称为新项目。')), [])
  const a = first('刚才讲了工艺流程。')
  const b = collect([a], row('接下来讲物流成本。'))
  assert.equal(b.length, 2)
  assert.equal(b[0].label, a.label)
})
