import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { projectStage } from '../src/engine/project.js'
import { identifyTopics } from '../src/topicFlow.js'
import { stageView } from '../src/editorial.js'
import { fieldIndex } from '../src/fieldIndex.js'
import { layoutField } from '../src/fieldLayout.js'
import { recordedSubject } from '../src/spokenSubject.js'
import { stagePerformances } from '../src/motion/score.js'

function capture(...sentences) {
  const shadow = createShadow('desk', () => 0)
  let live = { id: 'desk', writer: 'excerpt', speech: 'whisper-speakers', theme: 'ink',
    title: '', records: [], outline: [], sources: {} }
  let frame
  for (const [i, input] of sentences.entries()) {
    const row = { recorded: true, speaker: '发言人1', ...(typeof input === 'string' ? { text: input } : input) }
    const records = [...live.records, row]
    shadow.sync(records, live.outline.map(b => ({ id: b.topicId, label: b.label })), { begin: i * 4, end: i * 4 + 3 })
    const next = recordedExcerpt(live, row, i, shadow.rows)
    live = { ...live, records, outline: identifyTopics(next.outline, live.outline), sources: next.sources }
    frame = projectStage(stageView(live), shadow, {}, frame)
  }
  const world = layoutField(frame.graph, { simpleMotion: true })
  const rows = fieldIndex(world, { width: 760, height: 390, top: 0 }, { current: { id: world.activeId } })?.rows || []
  return { live, frame, world, rows }
}
const next = [
  { text: '拱廊内的长凳已经移到西侧。', speaker: '发言人2' },
  { text: '仓库外墙的灯具今天需要检修。', speaker: '发言人3' },
]
// Initially the anonymous chapter inherited the illustration's building
// label twice, even though both literal points referred to a person.
const cases = [
  ['图书馆员表示，这套装置叫做归舟。', '图书馆'],
  ['图书馆员已经整理完成。', '图书馆'],
  ['我的教练提醒我，练习前先热身。', '教练场'],
  ['教练场的围栏需要加固。', '教练'],
  ['出版社会计正在核算下一期的预算。', '出版社'],
  ['博物馆馆长说，下午暂停参观。', '博物馆'],
  ['机场工作人员已经完成安全检查。', '机场'],
  ['消防站值班员告诉我，西侧楼梯不能使用。', '消防站'],
  ['美术馆志愿者需要参加周六的讲解培训。', '美术馆'],
  ['轮船驾驶员已经完成交接。', '轮船'],
  ['图书馆已经恢复开放。', null],
  ['教练确认今天照常训练。', null],
]

for (const [text, wrong] of cases) test('自动标题应有独立身份 · ' + text, () => {
  const { frame, world, rows } = capture(text, ...next)
  const b = frame.graph.branches[0]
  const p = b.groups[0].items[0]
  assert.ok(rows[0])
  assert.ok(rows[0].members.some(id => world.byId.get(id).label === p.text))
  assert.ok(text.includes(p.text))
  if (wrong) {
    assert.notEqual(b.subjectTitle, wrong)
    assert.notEqual(rows[0].label, wrong)
  }
  if (text.startsWith('图书馆员')) assert.equal(rows[0].label, p.text)
  if (text.startsWith('图书馆已经')) assert.equal(rows[0].label, '图书馆')
})

for (const [subject, text] of [
  ['图书馆', '图书馆员已完成巡查。'],
  ['教练', '教练场的照明需要维修。'],
  ['博物馆', '博物馆馆长周五才回来。'],
  ['轮船', '轮船驾驶员已经完成交接。'],
  ['仓库', '仓库管理员临时请假。'],
  ['电台', '电台主持人负责颁奖。'],
  ['机场', '机场工作人员已经完成安全检查。'],
  ['试验室', '试验室研究者正在调制染料。'],
  ['出版社', '出版社会计负责此次结算。'],
  ['美术馆', '美术馆志愿者下周回来。'],
  ['展厅', '展厅讲解员休假一天。'],
  ['客服中心', '客服中心副主任负责带领新人。'],
  ['车站', '车站站长下周过来。'],
  ['档案馆', '档案馆员工都在培训。'],
  ['足球', '足球场的门锁需要更换。'],
  ['建筑', '建筑设计师下周出差。'],
  ['绘画', '绘画爱好者来到码头。'],
  ['花卉', '花卉种植者开始备料。'],
  ['市集', '市集负责人来取文件。'],
  ['摄影', '摄影师在楼梯上等候。'],
  ['化学', '化学家发表了新论文。'],
  ['游泳', '游泳馆临时闭馆。'],
  ['舞蹈', '舞蹈室已经装修完毕。'],
  ['冰球', '冰球场将在周六开放。'],
  ['广播', '广播站需要设置字幕。'],
  ['咖啡', '咖啡店下午两点开门。'],
  ['火车', '火车站的照明已经修好。'],
  ['公交', '公交驾驶员正在调休。'],
  ['雕塑', '雕塑家需要一把梯子。'],
  ['乐团', '乐团指挥说今晚有排练。'],
  ['邮局', '邮局局长走进大厅。'],
  ['乐器', '乐器修理师今天上班。'],
  ['茶叶', '茶叶销售员搬走了箱子。'],
  ['报社', '报社记者在入口等候。'],
  ['铸造', '铸造厂要清理车间。'],
]) test('已有章节也不能凭词中一段挂靠 · ' + subject, () => {
  const { live } = capture('先聊聊' + subject + '。', text)
  const topic = live.outline.find(b => b.label === subject)
  assert.ok(topic)
  assert.equal(topic.points.length, 1)
  assert.deepEqual(live.outline.at(-1).pointSources, [1])
  assert.deepEqual(live.outline.at(-1).points, [text.slice(0,-1)])
})

for (const [subject, text] of [
  ['教练', '我的教练每天都来。'],
  ['教练场', '教练场的跑道上需要除雪。'],
  ['图书馆员', '图书馆员今天来得很早。'],
  ['图书馆', '图书馆已经重新开放。'],
  ['图书馆', '图书馆的管理员来上班了。'],
  ['图书馆', '我们在图书馆集合。'],
  ['书店', '书店需安排员工值班。'],
  ['学校', '学校派人参加活动。'],
  ['车站', '车站临时安排了工作人员。'],
  ['仓库', '仓库管理员工档案。'],
  ['博物馆', '博物馆会计划下周的活动。'],
  ['展厅', '展厅只有工作人员能进去。'],
  ['电台', '电台主持人回到电台工作。'],
  ['球场', '今天球场全天开放。'],
  ['工厂', '工厂今年新招了十名技术员。'],
  ['办公室', '办公室的暖气暂时停用。'],
  ['总收入', '总收入增长了一倍。'],
  ['保质期', '保质期延长了两个月。'],
  ['课程', '课程时长增加了十分钟。'],
  ['团队', '团队成员还需要休息。'],
  ['工厂', '工厂裁员已经结束。'],
  ['商场', '商场招聘员工。'],
  ['仓库', '仓库临时安排人员值守。'],
  ['俱乐部', '俱乐部动员家属参加活动。'],
  ['港口', '港口组织人员清理积水。'],
  ['车站', '车站雇用人员检查设备。'],
  ['水库', '水库长期保持低水位。'],
  ['选手', '选手擅长数独。'],
  ['教练', '我的教练在场外指导。'],
  ['书架', '书架上长满了灰尘。'],
  ['球场', '球场内场地平整。'],
  ['图书馆', '图书馆长期开放。'],
  ['操场', '操场面积翻了一番。'],
  ['摄影', '摄影工作已经结束。'],
  ['教练', '我的教练刚才说天气很好。'],
  ['教练', '教练明确说下午训练。'],
  ['电台', '电台上周说今天会直播。'],
  ['乐团', '乐团正式说巡演将如期进行。'],
  ['书店', '书店家具都换了。'],
  ['教练', '我的教练大声说今天要进步。'],
  ['教练', '教练笑着说下午出发。'],
  ['教练', '教练开口说比赛已经结束。'],
  ['教练', '我的教练再次说下午休息。'],
  ['教练', '我的教练轻声说还有机会。'],
  ['公司', '公司负责人才培训。'],
  ['公司', '公司负责人事调动。'],
  ['公司', '公司负责人力资源培训。'],
]) test('已有完整主体继续归属原章 · ' + text, () => {
  const topic = { label: subject, spokenTopic: true }
  const row = { text, recorded: true, speaker: '发言人1' }
  assert.equal(recordedSubject([topic], row, [row], 0), subject)
})

test('已明确的长标题独立于它包含的地点，回访和多义仍遵循旧规则', () => {
  const { live } = capture('先聊聊图书馆。', '再聊聊图书馆员。', '图书馆员今天值班。')
  const branches = live.outline.map(b => [b.label, b.pointSources])
  assert.deepEqual(branches, [['图书馆', [0]], ['图书馆员', [1, 2]]])
  const row = { text: '图书馆员和图书馆都参与评奖。', recorded: true, speaker: '发言人1' }
  assert.equal(recordedSubject(live.outline, row, [row], 0), undefined)
  const owner = capture('先聊聊我的教练。', '我的教练今天休息。')
  assert.deepEqual(owner.live.outline.map(b => [b.label, b.pointSources]), [['我的教练', [0, 1]]])
})

test('同一公开图重新排画时，已经失去依据的旧图标题不会留下', () => {
  const { frame } = capture('图书馆今天闭馆了。', ...next)
  const graph = frame.graph
  assert.equal(graph.branches[0].subjectTitle, '图书馆')
  const p = graph.branches[0].groups[0].items[0]
  p.text = '图书馆员今天调休'
  p.detail = p.text + '。'
  stagePerformances(graph)
  assert.equal(graph.branches[0].subjectTitle, undefined)
  assert.equal(graph.branches[0].groups[0].items[0].text, p.text)
})

test('新词界不能把私密、撤回或身份待核的内容重新开放', () => {
  for (const status of [{ private: true }, { withdrawn: true }, { draft: true }, { speakerReview: 'uncertain' }]) {
    const { frame, rows } = capture('先聊聊教练。', { text: '教练场今天清场。', ...status }, ...next)
    assert.doesNotMatch(JSON.stringify([frame.graph, rows]), /教练场|清场/)
  }
})
