import test from 'node:test'
import assert from 'node:assert/strict'
import { clockSubject } from '../src/motion/pictureNames.js'
import { pictureFor, retainedPicture } from '../src/motion/album.js'
import { motionPoint } from '../src/motionScore.js'
import { stagePerformances } from '../src/motion/score.js'

const other = [
 ['小时','小时候总去爬树','我小时候经常去海边','小狗小时候也在这里','年纪更小时候的照片','儿子小时候非常喜欢画画'],
 ['手表','选手表现很稳','驻唱歌手表演了舞蹈','我亲手表达了这份祝福','她的右手表面擦破了','骑手表示同意','新助手表态支持','几位水手表演了绳结','投手表现出色','对手表现很克制'],
 ['时代','他临时代课了','我按时代表他出席','请他暂时代为保管','实时代码更新完成','当时代课的人都到了','他们准时代表球队入场'],
 ['方向','双方相互介绍后，对方向我们问好','他从南方向北方出发','买方向卖方确认了收据','甲方向乙方递交申请','另一方向大家道谢'],
 ['时间','设备临时间歇一次'],
 ['计划','我们分头统计划线的次数','这里负责设计划船路线','财务会计划分费用'],
]
const proper = [
 ['小时','走了两个小时','她等了三小时候车','分针每小时走一圈','每个小时登记一次','他用了一小时候机'],
 ['手表','老师的手表是银色的','小手表戴在右手','这是个旧手表','这只手表走得很准'],
 ['时代','新的时代开始了','我们走进新时代','工业时代的工厂更多了','那位作者是同时代的人'],
 ['方向','志愿者指明方向','前进的方向十分明确','风向标给出了方向'],
 ['时间','我们把时间留给自己','过去一段时间记了很多笔记','时间线逐渐清晰'],
 ['计划','明年计划去北方旅行','我们更新了计划','组长制定了详细计划'],
]
test('an incidental join between words cannot supply a time illustration or restore an old one',()=>{
 for(const [word,...rows] of other)for(const text of rows){
   assert.ok(text.includes(word),text)
   assert.equal(clockSubject(text,word,text.indexOf(word)),false,text)
   const cue=pictureFor(text)
   assert.notEqual(cue?.picture==='clock' && cue.word,word,text)
   assert.equal(retainedPicture(text,text,{picture:'clock',word}),false,text)
 }
})
test('genuine objects, directions and durations remain eligible inside a longer statement',()=>{
 for(const [word,...rows] of proper)for(const text of rows)
   assert.equal(clockSubject(text,word,text.indexOf(word)),true,text)
})
test('when a real time cue follows a boundary collision, only the second hit is admissible',()=>{
 for(const [text,key]of [['他小时候戴过手表','手表'],['选手表现稳定，手表还在走','手表'],['临时代课时讲到了工业时代','时代'],['我小时候每周跑两小时','小时']]){
   const got=pictureFor(text)
   assert.equal(got?.word,key,text)
   assert.equal(got?.index,text.lastIndexOf(key))
 }
})
test('a teacher and a real period can coexist without making an adverb into an era',()=>{
 const text='临时代课的老师讲到工业时代'
 assert.equal(clockSubject(text,'时代',text.indexOf('时代')),false)
 assert.equal(clockSubject(text,'时代',text.lastIndexOf('时代')),true)
 assert.equal(pictureFor(text)?.word,'老师')
})
test('do not take a new clock headline from a clipped phrase or a longer suggested label',()=>{
 for(const text of ['小时候','歌手表现','临时代课','甲方向乙方','统计划分']){
  assert.equal(clockSubject(text,text,0),false,text)
 }
 assert.equal(retainedPicture('小时','小明小时候很勇敢',{picture:'clock',word:'小时'}),false)
})
test('the rendered subject can stay blank without inventing a time label',()=>{
 for(const [word, ...rows]of other)for(const text of rows){
  const graph={id:'g',theme:'ink',sceneMode:'talk',engineVersion:2,reactions:true,narrated:true,activeId:'p',title:'',links:[],branches:[{id:'b',label:'片段 1',groups:[{id:'g1',label:'',items:[{id:'p',role:'claim',text}]}]}]}
  stagePerformances(graph,['p'])
  const item=graph.branches[0]?.groups[0]?.items?.[0]
  assert.notEqual(item?.performance?.picture==='clock' && item.performance.word, word, text)
  assert.notEqual(graph.branches[0]?.subjectTitle,word,text)
 }
})
test('the presenter keeps the judgment after a short scene setting',()=>{
 for(const [label,anchor]of [['小时候，自己跳绳这件事，确实非常困难','困难'],['下班后，自己带饭这件事，确实很让人开心','开心'],['穿过那片草地这件事，相当费劲','费劲']]){
  const shot=motionPoint({kind:'note',label,panel:true,narratedExcerpt:true,compact:true},{id:'topic',label:'片段 2'})
  assert.equal(shot.parts.join(''),label)
  assert.equal(shot.parts[shot.anchor],anchor,label)
 }
})

test('a short negative remains in the accent and an incidental time is not the point',()=>{
 for(const [label,target]of [
   ['下课后，带走自己的小纸船这件事，确实很让人开心','开心'],
   ['这项改变，确实不方便','不方便'],
   ['他的说明，真的不够清楚','不够清楚'],
   ['修房顶的事，真的不容易','不容易'],
   ['这台升降机，相当不稳定','不稳定'],
   ['这种方法，实在不合适','不合适'],
 ]){
   const s=motionPoint({kind:'note',label,panel:true,narratedExcerpt:true,compact:true},{id:'t',label:'片段 2'})
   assert.equal(s.parts.join(''),label)
   assert.equal(s.parts[s.anchor],target,label)
 }
})
