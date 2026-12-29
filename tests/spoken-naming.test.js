import test from 'node:test'
import assert from 'node:assert/strict'
import { spokenExcerpt } from '../src/spokenExcerpt.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'

const row = text => ({ text, recorded: true, speaker: '甲' })
const excerpt = text => spokenExcerpt(row(text), 40)

const statements = [
  ['我们给这种工艺起了个名字，叫：拓纸套色。', '拓纸套色'],
  ['这种操作称为回火处理，主要用于控制硬度。', '回火处理', '控制硬度'],
  ['我们把这套工序叫做“分层筛选”，它能避免重复检查。', '分层筛选', '避免重复检查'],
  ['这一层的正式名称是热压复合层。', '热压复合层'],
  ['这种技术名为声纹编码。', '声纹编码'],
  ['这个算法简称为 QRS。', 'QRS'],
  ['我们的新系统叫做「Leaf Cache」，用于缓存街区数据。', 'Leaf Cache', '街区数据'],
  ['这个工序叫作分批过筛，可以同时筛出三种粒度。', '分批过筛', '三种粒度'],
  ['新站点的全称是雁栖开放实验站。', '雁栖开放实验站'],
  ['大家给这种技术想了一个词，叫，轻量编织。', '轻量编织'],
  ['这种机器人的名字叫圆圆。', '圆圆'],
  ['项目的名字是流沙观察站。', '流沙观察站'],
  ['给这个算法新取了个名，叫四次拟合。', '四次拟合'],
]
for (const [text, expected, detail] of statements) {
  test('完整命名保留原字和出处 · ' + expected, () => {
    const choice = excerpt(text)
    assert.equal(choice?.label, expected)
    assert.ok(text.includes(choice.point))
    assert.ok(choice.point.includes(expected))
    if (detail) assert.ok(choice.point.includes(detail))
    const result = recordedExcerpt({ writer:'excerpt', records:[], outline:[], sources:{} }, row(text), 0)
    assert.equal(result.outline.at(-1)?.label, expected)
    assert.deepEqual(result.outline.at(-1)?.pointSources, [0])
    assert.deepEqual(result.sources[expected], [0])
  })
}
const cases = [
  '他说这项技术叫做交叉渲染。', '这个产品暂时叫作云上校样。', '新来的同事叫做张海洋。',
  '我们有人提议把这个项目命名为青苔实验。', '这个项目称为指间剧场，或者叫手写舞台。',
  '功能叫做合并分支吗？', '这是一种名为静态守候的新工艺。', '有人说这台设备叫做红叶。',
  '他把小组负责人称为张老师。', '他们在谈论一位名为叶青的学生。', '旧系统曾经叫做深水潜航。',
  '我们引用一句话，这套方法称为虚拟校对。', '我们一度打算称为干冰实验。',
  '如果没有重名就取名为河岸公园。', '我朋友的名字是周立安。', '我的全称是周正林。',
  '这个技术名称是第一个。', '系统叫做层叠扩散，后来又改名了。', '这里曾叫做蓝桥。',
  '这个提案叫做星空图册，可能还会换个名字。', '这个项目的代号是暂定。', '这项技术名为多点光谱的应用。',
  '这种工序名为冷却过程可以提高韧性。', '这种操作名为分水或者分流。', '我的术语叫做结果不确定。',
  '我们给女儿取了个名字，叫做莫青禾。', '这位新同学的名字叫小图。', '这个人名为卢西。',
  '给我们团队的设计师起了个名字，叫流川。', '小男孩的名字叫文雨。', '这个患者叫做宋晨。',
  '这个街区之前的名字是飞雪路。', '这个编剧名为胡远。', '这位新员工他的名字是小光。',
  '客户名为刘宁远。', '姓名为李晓明。', '本次演讲者的姓名为周远。', '发言人叫做张老师。',
  '初审人名为陆晨。', '编剧名为刘宇泽。', '员工姓名叫周子山。', '经理的名字是杨明。',
  '他还没确定这个术语。叫交互收束。', '软件叫做「霜桥”。', '我听说它称为林间计数。',
]
for (const text of cases) {
  test('不能升为无条件概念标题 · ' + text, () => assert.equal(excerpt(text)?.label, undefined))
}

test('隐私、过渡和撤回不留占位名', () => {
  for (const text of ['我给这个过程造了一个新词。', '这项工艺名为。', '名称是。', '我们给实体起了个名字。'])
    assert.equal(excerpt(text), undefined)
  for (const flag of ['private', 'withdrawn', 'partial', 'speakerReview', 'draft'])
    assert.equal(spokenExcerpt({ ...row(statements[0][0]), [flag]: true }, 40), undefined)
})
