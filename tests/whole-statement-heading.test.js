import assert from 'node:assert/strict'
import test from 'node:test'
import { createShadow } from '../src/engine/adapters.js'
import { closingSummary } from '../src/engine/closingSummary.js'
import { projectStage } from '../src/engine/project.js'
import { spokenRevision } from '../src/engine/spokenEdits.js'
import { stageView } from '../src/editorial.js'
import { legacyProjection, modelSource } from '../src/legacyPublication.js'
import { publicReport } from '../src/publicReport.js'

function read(live, journal = createShadow(live.id)) {
  journal.sync(live.records)
  const p = projectStage(stageView(live), journal, { editorProjection: legacyProjection })
  const visible = p.graph.branches.flatMap(b => b.groups.flatMap(g => g.items.map(x => x.text)))
  const closing = closingSummary(p, journal.rows)
  const exits = [p.graph, p.editor.fallback.outline, closing, publicReport(live).outline, modelSource(live).outline]
  return { p, visible, closing, exits }
}
const turn = (text, speaker = '乙') => ({ text: text + '。', speaker, recorded: true })
const branch = (n, label, points, pointSources) => ({ topicId: 't' + n, label, points, pointSources })
function measure({ subject = '远峰', other = '涛谷', metric = '采购', old = '22套', value = '17套',
  marker = '调整为', hold = '不变', reverse = false } = {}) {
  const first = subject + metric + old, second = other + metric + old
  const request = [subject + marker + value, other + hold]
  if (reverse) request.reverse()
  const live = {
    id: 'correct', speech: 'aliyun', writer: 'deepseek', title: '现场',
    records: [turn(first), turn(second), turn(request.join('，'))],
    outline: [branch(1,subject,[first],[0]),branch(2,other,[second],[1])],
    sources: { [subject]: [0], [other]: [1] },
  }
  const journal = createShadow(live.id)
  journal.sync(live.records)
  const change = spokenRevision(live, [2], journal.rows)
  assert.equal(change?.spokenEdits?.length, 1, request)
  Object.assign(live, change)
  return { live, journal, first, second, next: subject + metric + value }
}
test('另一主体保持原状不抹掉已核更正的主体，证据与版本完整', () => {
  for (const variant of [
    {},
    { subject:'锐达',other:'云冠',metric:'成本',old:'88元',value:'92元',marker:'改为' },
    { subject:'雨巷',other:'北岸',metric:'里程',old:'3.8公里',value:'5.2公里',marker:'修正到' },
    { subject:'橘海',other:'青谷',metric:'数量',old:'120株',value:'86株',hold:'不动' },
  ]) for (const reverse of [false,true]) {
    const { live, first, second, next } = measure({ ...variant, reverse })
    const previous = structuredClone(live)
    const { p, visible, exits } = read(live)
    for (const point of [second, next]) assert.ok(visible.includes(point), point)
    const node = p.knowledge.nodes.find(n => n.label === next)
    assert.equal(node.refs[0].sourceId, 'r3')
    for (const exit of exits) assert.ok(!JSON.stringify(exit).includes(first))
    assert.deepEqual(live, previous)
  }
})
test('旧版本、旁句冲突、说话人变化或待核来源不能作为更正题名凭据', () => {
  for (const change of [
    s => { s.records[0].private = true },
    s => { s.records[0].withdrawn = true },
    s => { s.records[2].withdrawn = true },
    s => { s.records[1].private = true },
    s => { s.records[2].speaker = '丙' },
    s => { s.records[2].speakerReview = 'short' },
    s => { s.records[2].imported = true },
    s => { s.records[2].text = '有人说' + s.records[2].text },
    s => { s.records[2].text = '如果' + s.records[2].text },
    s => { s.records[2].text = s.records[2].text.replace('涛谷','远峰') },
    s => { s.records[2].text += '这个说法不成立。' },
    s => { s.records[0].text = s.records[0].text.replace('22','23') },
    s => { s.records[0].text = '有人说' + s.records[0].text },
    s => { s.spokenEdits[0].priorRef = 1 },
    s => { s.spokenEdits[0].subject = '涛谷' },
    s => { s.spokenEdits[0].quote = '调整为' },
    s => { s.spokenEdits[0].unit = '元' },
    s => {
      s.records.push(turn('远峰产量15套'))
      s.outline.push(branch(3,'产量',['远峰产量15套'],[3]))
      s.sources.产量 = [3]
    },
    s => { s.outline[0].points[0] = '远峰成本17套' },
  ]) {
    const { live, first, next } = measure()
    change(live)
    for (const exit of read(live).exits)
      for (const v of [first, next, '远峰成本17套']) assert.ok(!JSON.stringify(exit).includes(v), change.toString())
  }
  const {live, journal, next} = measure()
  live.records[2] = { ...live.records[2], text: '重新核对。' }
  read(live, journal)
  live.records[2] = turn('远峰调整为17套，涛谷不变')
  assert.ok(!read(live, journal).visible.includes(next))
})

function debate(label, target, yes = '我们赞成', no = '我反对', reverse = false) {
  const args = [yes + target, no + target]
  if (reverse) args.reverse()
  return {
    id: 'opinions', speech: 'aliyun', writer: 'deepseek', title: '现场',
    records: [turn(args[0],'甲'),turn(args[1],'乙')], outline: [branch(1,label,args,[0,1])], sources:{ [label]:[0,1] },
  }
}
test('立场相反的完整原句归在已核的同一对象，回顾保留各自的原话', () => {
  for (const pair of [
    ['车间','车间加装通风装置'], ['医院','医院延长门诊时间','我支持','本人不支持'],
    ['学校','学校增加阅读课','我赞同','我们不赞成'], ['场馆','场馆增设急救点','本人明确支持','我坚决反对'],
  ]) for (const reverse of [false,true]) {
    const live = debate(pair[0], pair[1], pair[2], pair[3], reverse)
    const previous = structuredClone(live)
    const { exits, closing } = read(live)
    for (const v of live.outline[0].points)
      for (const exit of exits) assert.ok(JSON.stringify(exit).includes(v), v)
    assert.deepEqual(closing.map(c => c.section), ['debate','debate'])
    assert.deepEqual(closing.map(c => c.links[0].index).sort(), [0,1])
    assert.deepEqual(live, previous)
  }
})
test('转述、条件、截断结论和伪造立场不能因两句表面相似而被批准', () => {
  for (const change of [
    s=>{s.records[1].text='据说'+s.records[1].text},
    s=>{s.records[1].text='如果'+s.records[1].text},
    s=>{s.records[1].text=s.records[1].text.replace('。','吗？')},
    s=>{s.records[1].text+='这只是一个反例。'},
    s=>{s.records[1].text=s.records[1].text.replace('增加','取消')},
    s=>{s.records[1].speakerReview='short'},
    s=>{s.records[0].private=true},
    s=>{s.records[1].withdrawn=true},
    s=>{s.records[1].imported=true},
    s=>{s.records[1].speaker=s.records[0].speaker},
    s=>{s.outline[0].pointSources=[1,1]},
  ]) {
    const live = debate('学校','学校增加阅读课')
    change(live)
    for (const exit of read(live).exits)
      assert.ok(!JSON.stringify(exit).includes('我反对学校增加阅读课'),change.toString())
  }
  for (const [name,target] of [
    ['学校关闭','学校关闭晚自习室'], ['延期','延期开业计划'], ['关闭','关闭设备电源'],
    ['医院停诊','医院停诊'], ['公共','公共交通延长运营时间'], ['公立','公立学校增加艺术课'],
  ]) {
    const live = debate(name,target)
    assert.equal(read(live).visible.length, 0, name)
  }
})
