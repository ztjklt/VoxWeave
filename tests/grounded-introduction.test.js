import test from 'node:test'
import assert from 'node:assert/strict'
import { localCard, localTurnBoundary, splitLiveTurn } from '../src/engine/liveTurns.js'
import { mergeTopics } from '../src/topicFlow.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'

function live(text, hints, properties = {}) {
  const row = { text, recorded: true, speaker: '甲', at: '00:00', to: '00:03', ...properties }
  return { id: 'test', writer: 'deepseek', speech: 'aliyun', hints, outline: [], sources: {}, records: [row] }
}
const cases = [
  ['这项技术叫做交叉渲染。', '交叉渲染'],
  ['大家好，今天给各位介绍我们的新系统，叫夜航。', '夜航'],
  ['各位好，我们是青禾社，今天介绍一款工具，叫做春雨。', '春雨'],
  ['我们把这种方法称作逐层筛选。', '逐层筛选'],
  ['这个项目取名为星图。', '星图'],
  ['我们刚发明的工艺叫做多重套色。', '多重套色'],
  ['这套软件名为Page Garden。', 'Page Garden'],
  ['本次课程名称是颜色科学。', '颜色科学'],
]
for (const [text, name] of cases)
  test('首句明确指称，能追溯和撤回 · ' + name, () => {
    const s = live(text, '别的词，' + name)
    const item = localCard(s, [0])
    assert.equal(item?.label, name)
    assert.equal(item.points.length, 1)
    assert.ok(text.includes(item.points[0]) && item.points[0].includes(name))
    assert.ok(item.points[0].length > name.length + 3)
    assert.deepEqual(item.pointSources, [0])
    const projected = { ...s, ...mergeTopics(s, [item], [0]) }
    const shadow = createShadow(s.id, () => 0)
    shadow.sync(s.records)
    const stage = projectStage(stageView(projected), shadow)
    assert.ok(JSON.stringify(stage.graph).includes(name))
    assert.deepEqual(projected.sources[name], [0])
    const revoked = { ...projected, records: [{ ...s.records[0], withdrawn: true }] }
    shadow.sync(revoked.records)
    const after = projectStage(stageView(revoked), shadow, { hidden: true }, stage)
    assert.ok(!JSON.stringify(after.graph).includes(name))
    assert.equal(localCard(live(text, ''), [0]), undefined)
  })
const notFirst = [
  '这个工具可以用来观察夜航。', '这个工具曾经叫夜航。', '请记住这个工具，它叫夜航。还有一件事。',
  '这个系统叫夜航，可以记录轨迹。', '如果这个系统名为夜航。', '这个工具名为日出，另一个系统叫夜航。',
  '这项技术不叫夜航。', '大家说这个工具叫夜航。', '他们说系统名为夜航。', '同事名叫夜航。',
  '这位讲者叫夜航。', '我们的合作方叫做夜航。', '这个工具是叫夜航吗？', '这个工具暂定名为夜航。',
  '只是举个例子，这项技术称为夜航。', '这个软件叫夜行。', '这款软件叫做夜航版。', '我打算把软件叫夜航。',
  '工具叫夜航，还是别的？', '保密，这个程序叫夜航。', '他引用的话是这个项目名为夜航。',
  '目前还在讨论系统叫夜航。', '这个系统以后会叫夜航。', '刚才说错了，软件名为夜航。', '我们希望产品叫夜航。',
  '今天是真冷啊，这个系统叫夜航。', '参与者共十五人，软件叫夜航。', '我们同学的名字叫夜航。',
  '我正在读这份报告，新系统名为夜航。', '这个系统叫做夜航，', '是不是就叫夜航。',
  '举例来说这种系统叫夜航。', '老师认为这个项目叫夜航。', '据客户反映软件叫夜航。', '虚构的项目名为夜航。',
  '设若这个工具叫夜航。', '他听见这个系统叫夜航。', '明年或可让项目名为夜航。', '错误地把方案称为夜航。',
  '他只是在朗读这段话这项技术叫夜航。', '我们会把这个工具称作夜航。', '这款工具别名为夜航。',
  '考试要求把这种方法称为夜航。', '代为转达这项技术名为夜航。', '这款系统原本叫夜航。',
  '这项技术已经停用新的技术叫夜航。', '这个工具可以叫夜航。', '系统据称叫夜航。',
]
for (const text of notFirst)
  test('不跳过正常判断 · ' + text, () => {
    assert.equal(localCard(live(text, '夜航，日出'), [0]), undefined)
  })
test('临时、待核、旧批次与非当前许可不能抢先公开', () => {
  const s = live('我们把这套方案称为双向校验。', '双向校验')
  assert.ok(localCard(s, [0]))
  for (const args of [
    { partial: true }, { private: true }, { repair: true }, { speakerReview: '待核' }, { withdrawn: true },
    { final: false }, { recorded: false }, { imported: true }, { draft: true },
  ]) assert.equal(localCard(live(s.records[0].text, s.hints, args), [0]), undefined)
  for (const fields of [
    { needsReview: true }, { summaryReview: '待核' }, { writer: 'excerpt' }, { outline: [{ label:'已有' }] },
    { hints: '双项校验' }, { hints: '双项校验=双向校验' }, { hints: '超'.repeat(610) + '，双向校验' },
  ]) assert.equal(localCard({ ...s, ...fields }, [0]), undefined)
  for (const refs of [[0, 1], [1], [0]])
    assert.equal(localCard({ ...s, records: [...s.records, ...s.records] }, refs), undefined)
})

const leads = [
  '我来介绍一下新模型。', '今天要展示一款软件。', '现在给大家演示我们的实验。',
  '各位好，我们是风筝队，这次分享一下我们的新方法。', '这一节我们来介绍一个算法。',
  '今天我想给各位介绍一个项目。', '我们给大家介绍一下我们做的设备。',
]
for (const lead of leads)
  test('只有开头时，短暂等下一句再整理 · ' + lead, () => {
    const s = live(lead, '')
    const boundary = (batch, i) => localTurnBoundary(s, batch, i)
    assert.deepEqual(boundary([], 0), { flush:false, ready:false, wait:1200 })
    assert.equal(localCard(s, [0]), undefined)
    const next = { recorded:true, text:'叫做转轴。', speaker:'甲' }
    s.records.push(next)
    assert.deepEqual(boundary([0], 1), { flush:false, ready:true })
    assert.equal(localCard(s, [0, 1]), undefined)
    assert.equal(boundary([], 1), undefined)
    for (const change of [
      { speaker:'乙' }, { speakerReview:'待核' }, { repair:true },
      { text:'更正一下。' }, { text:'我们换个话题。' }, { text:'先别展示。' },
      { text:'还没确定名字。' }, { text:'他的名字叫风吹。' }, { text:'叫雨声，我说错了。' },
    ]) {
      s.records[1] = { ...next, ...change }
      const rule = boundary([0], 1)
      assert.ok(rule?.flush || splitLiveTurn(s.records[0], s.records[1]))
    }
  })

test('不得延后有实质内容的句子、未获准的记录、其他模型或已进入正题的开头', () => {
  for (const text of [
    '今年推出的新系统。','我们首次实现了这个算法。','今天介绍的工具比旧系统节能。','介绍一种方法可以节约成本。',
    '总投资十万，现在介绍这个项目。','大家好。','准备展示一款软件吗？','今天我来反对这个方案。','今天介绍一下这个新模型，名为晨星。',
  ]) assert.equal(localTurnBoundary(live(text,''),[],0),undefined)
  const s=live(leads[0], '')
  for (const patch of [{ recorded:false }, { private:true }, { speakerReview:'待核' }, { imported:true }, { repair:true }])
    assert.equal(localTurnBoundary(live(leads[0],'',patch),[],0),undefined)
  for (const patch of [{writer:'excerpt'},{needsReview:true},{summaryReview:'在核对'},{outline:[{label:'上一项'}]}])
    assert.equal(localTurnBoundary({...s,...patch},[],0),undefined)
})
