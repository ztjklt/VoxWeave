import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { stageView } from '../src/editorial.js'
import { projectStage } from '../src/engine/project.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { identifyTopics } from '../src/topicFlow.js'
import { spokenExcerpt } from '../src/spokenExcerpt.js'
import { fieldTextLimits } from '../src/outlineText.js'

const sentences = [
  '我没说，新船已经完成安全检查。',
  '天气站否认，近海能见度已经恢复正常。',
  '管理员从未宣布，本周末可以使用旧礼堂。',
  '档案无法证明，这套装置叫做广陵。',
  '馆长不同意，周末取消讲解。',
  '我没有要求，明天必须清空仓库。',
  '演奏厅下个月全部免费开放，这个说法不成立。',
  '样品已经支持自动修复，这个结论是错的。',
  '本周末允许免费停车，这个通知是假的。',
  '每组已经领取了三份工具， 这并不属实。',
  '我没说。新船已经完成安全检查。',
  '码头已经恢复夜航；这个消息是假的。',
]

function visible(text, flags = {}) {
  const live = { id: 'local', writer: 'excerpt', speech: 'whisper-speakers', title: '', theme: 'ink',
    records: [], outline: [], sources: {} }
  const record = { recorded: true, speaker: '发言人1', text, ...flags }
  const shadow = createShadow(live.id, () => 0)
  shadow.sync([record], [], { begin: 0, end: 4 })
  const next = recordedExcerpt(live, record, 0, shadow.rows)
  const session = { ...live, records: [record], sources: next.sources, outline: identifyTopics(next.outline, []) }
  const projection = projectStage(stageView(session), shadow)
  return projection.graph.branches.flatMap(b => b.groups.flatMap(g => g.items.map(p => p.text)))
}

for (const text of sentences) test('单次定稿的否定和所指不可拆开 · ' + text, () => {
  assert.deepEqual(visible(text), [text.slice(0, -1)])
})

test('不能缩短范围使被否认的声明恰好装进一个点', () => {
  const text = '检验员否认，北岸这批需要重新分类包装并放入低温室暂存的冷藏样品已经由临时值班的员工完成了全部抽检。'
  assert.ok(Array.from(text).length > fieldTextLimits.point)
  assert.equal(spokenExcerpt({ text, recorded: true }, fieldTextLimits.point), undefined)
  assert.deepEqual(visible(text), [])
})

test('连贯的同一条原文可以跨一个短停顿，但换话题、问句和换行保持边界', () => {
  for (const text of [
    '我没说。嗯。新船已经完成安全检查。',
    '明天可以继续开放游泳馆，我不同意这个说法。',
    '明天可以继续开放游泳馆，这个说法我不同意。',
    '明天可以继续开放游泳馆，这是假消息。',
    '新馆能容纳三千人， 我不同意。',
  ]) assert.deepEqual(visible(text), [text.slice(0, -1)])
  for (const text of [
    '值班员否认。接下来我要介绍仓库布局。',
    '值班员否认。现场可以恢复夜航吗？',
    '管理员没有停工，码头已经恢复通行。',
    '这不对称，所有工具已经按规格完成改装。',
    '值班员否认\n新船已经完成安全检查。',
  ]) {
    const points = visible(text)
    assert.equal(points.length, 1, text)
    assert.ok(text.includes(points[0]) && points[0].length < text.length - 1, text)
  }
})

test('不可因此命名、扩展、放出未定或受限内容', () => {
  const text = '档案无法证明，这套装置叫做广陵。'
  const excerpt = flags => spokenExcerpt({ text, recorded: true, ...flags }, fieldTextLimits.point)
  assert.equal(excerpt({}).label, undefined)
  for (const flags of [{ private: true }, { withdrawn: true }, { speakerReview: 'short' },
    { draft: true }, { partial: true }, { final: false }]) assert.equal(excerpt(flags), undefined)
  for (const prefix of ['不要上屏，', '我撤回，', '口误，', '说错了，'])
    assert.deepEqual(visible(prefix + text), [], prefix)
})

test('过长的驳斥不泄出短肯定句，另一句完整原话仍可按原规则选用', () => {
  const denial = '负责人从未宣布，先行完成试用并提交全部登记表的试用住户已经获准将自家天台改造为私人花园。'
  const next = '大家已在大厅领到查阅证'
  assert.deepEqual(visible(denial + next + '。'), [next])
})
