import assert from 'node:assert/strict'
import test from 'node:test'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { spokenExcerpt } from '../src/spokenExcerpt.js'
import { nameReviews } from '../src/nameReview.js'
import { motionFocus,soloName } from '../src/motionScore.js'
import { layoutField,stabilizeField } from '../src/fieldLayout.js'

const lead = '我们给这套工艺想了个名字。'
const intro = '叫叠彩。'
function cut(prev={},now={},gap=0) {
  const records=[
    {text:lead,recorded:true,speaker:'甲',at:'00:00',to:'00:04',...prev},
    {text:intro,recorded:true,speaker:'甲',at:4+gap,to:6+gap,...now}]
  return spokenExcerpt(records[1],40,records,1)
}
test('同一人把起名和名称说成两口气，标题与校字范围仍来自当前终稿',()=>{
  for(const [context,term] of [
    [lead,'叠彩'],['这个周末我们做了新的实验。我为它起了个名字。','清露仪'],
    ['展厅布置好了。我们给这幅画取了个名字。','远山'],
    ['这套方法我也琢磨了个词。','飞鸟算法'],['我造了一个新词。','蓝格效应'],
    ['这次我们开发了一个新工具。我们想了一个名字。','星海 3'],
    ['我为这个项目想了个名字。','自行车'],
  ]){
    const p=streamProjector('whisper-speakers')
    p.advance({time:4000,at:0,to:4,final:context,speaker:1})
    const phrase='叫'+term
    const {graph}=p.advance({time:6200,at:4.1,to:6.1,final:phrase+'。',speaker:1})
    const s=p.session()
    const topic=s.outline.find(b=>b.label===term)
    assert.deepEqual(topic?.points,[phrase],context)
    assert.deepEqual(topic.pointSources,[1])
    const b=graph.branches.find(b=>b.label===term)
    assert.ok(b,context)
    const [record]=b.groups[0].items
    assert.equal(record.dictatedName,true,context)
    assert.equal(record.image,undefined,context)
    const focus=layoutField(stabilizeField(graph),{simpleMotion:true})
    assert.equal(motionFocus(focus)?.naming?.label,term,context)
    assert.ok(soloName(focus),context)
    assert.equal(nameReviews(s,graph).has(s.records[1]),true,context)
    assert.equal(nameReviews(s,graph).has(s.records[0]),false)
  }
})

test('同名开头不连线到上一位发言人、重播、暂停、非公开和换过的记录',()=>{
  for(const patch of [
    {speaker:'乙'},{speaker:''},{speakerId:'other'},{recorded:false},{draft:true},{unverified:true},
    {private:true},{captionCheck:true},{pending:true},{verifiedShort:true},{review:true},
    {withdrawn:true},{final:false},{replayed:true},{imported:true},{partial:true},{speakerReview:'short'},
    {hidden:true},{revoked:true},{public:false},{typed:true},{repair:{}},{omittedReview:true},
    {heard:'下句私下说。',private:true},{noRecord:true},{text:null},{text:''},{to:null},
  ]){
    assert.notEqual(cut(patch)?.label,'叠彩',JSON.stringify(patch))
    if (!('text' in patch)) assert.notEqual(cut({},{...patch,text:intro,at:patch.to===null?null:'00:04'})?.label,'叠彩',JSON.stringify(patch))
  }
  for(const n of [-3,-1,4,60])assert.equal(cut({},{},n)?.label,undefined)
})

test('单独叫人、点单、转述、拒绝和未定提议不能抬成专名',()=>{
  for(const text of [
    '他们为我们起了个名字。','他叫我想了个名字。','我给自己想了个名字。','他帮我想了个名字。',
    '她给客户起了个名字。','请给这套软件想一个名字。','要不给它想个名字。','我们还没起名字。',
    '我想给孩子起了个名字。','其实我想到了一个办法。','我正在考虑一个名字。',
    '他告诉我想了一个名字。','我们本来想了个名字。','不要公开。我们想了个名字。',
    '我也不知道一个词。','他说：“我起了个名字。”','如果我们发明一个新词。','故事里有人想了一个名字。',
  ])assert.equal(cut({text})?.label,undefined,text)
  for(const text of [
    '叫你过去。','叫我取件。','叫你起床。','叫他们回家。','叫了辆车。','叫辆出租车。','叫朋友把相机拿来。','叫同事来接我。',
    '叫停订单。','叫醒家人。','叫好多人。','叫我回电。','叫外卖。','叫叠彩吗？',
    '叫叠彩，然后改成拾彩。','叫司机等我。','叫小明进来。','叫过来。','叫人帮忙。',
  ])assert.equal(cut({},{text})?.label,undefined,text)
  assert.equal(spokenExcerpt({text:intro,recorded:true,speaker:'甲'},40)?.label,undefined)
})
