import test from 'node:test'
import assert from 'node:assert/strict'
import { stagePerformances } from '../src/motion/score.js'
import { layoutField } from '../src/fieldLayout.js'
import { inkSubject, penCatalog, spreadDrawing } from '../src/pen/library.js'
import variants from '../src/pen/library/sceneVariants.js'
import sceneObjects from '../src/pen/library/sceneObjects.js'
import sceneKnowledge from '../src/pen/library/sceneKnowledge.js'
import sceneLiving from '../src/pen/library/sceneLiving.js'

function actual(text, sceneMode) {
  const item = { id:'p', role:'claim', text, detail:text }
  const graph = { engineVersion:2, theme:'ink', sceneMode, narrated:true, activeId:'p', links:[],
    branches:[{id:'b',label:'章节',groups:[{id:'g',label:'',items:[item]}]}] }
  stagePerformances(graph,['p'])
  const card = layoutField(graph,{simpleMotion:true}).byId.get('p')
  return { card, drawing:spreadDrawing(card.performance)?.[0] }
}

const scenes = [
  ['processLine','workshop','工厂把质检接进了工作流。','编辑部正在试用自动化。','我们需要一名智能助手。'],
  ['installKit','engine','博物馆的导览安装包已经备好。','乐团的安装包已制作完毕。','风扇为发动机降温。'],
  ['editTimeline','cut','制片助理刚刚画好分镜。','设计师用分镜解释新流程。','今天练习剪辑。'],
  ['fieldRecorder','sound','采访时带上录音笔。','林间的录音笔收到了鸟叫。','我没有带录音笔。'],
  ['ecgPrinter','vital','运动医学课展示了心电图。','工程团队在调试心电图设备。','这个医生带着听诊器。'],
  ['yogaTree','sport','社区有瑜伽活动。','排练前先练瑜伽。','校运会正在准备跑步比赛。'],
  ['contactIndex','mail','志愿队刚更新了通讯录。','新手机保留了旧通讯录。','这次不讨论通讯录。'],
  ['packetShield','safe','工厂的防火墙刚完成升级。','校园里在做网络安全培训。','金库里还有一台保险箱。'],
  ['searchStack','orbit','研究员用搜索引擎查文献。','市场部也在使用搜索引擎。','卫星沿着轨道运动。'],
]
test('画册可选，新增画稿不参与改写语音词典',()=>{
  for (const entry of [...variants,...sceneObjects,...sceneKnowledge,...sceneLiving]) {
    const [id,,tags] = entry
    assert.equal(inkSubject(id),entry)
    assert.deepEqual(penCatalog.spokenFor(id),[])
    for (const word of tags.split(' '))
      assert.ok(penCatalog.search(word).some(row=>row.entry===entry),word)
  }
})
for (const sceneMode of ['auto','talk']) test('只替换同一公开画面的笔触 · '+sceneMode,()=>{
  for (const [id,picture,a,b,other] of scenes) {
    for (const text of [a,b]) {
      const { card, drawing } = actual(text,sceneMode)
      assert.equal(card.performance.picture,picture,text)
      assert.equal(drawing,id,text)
      assert.equal(card.performance.owner,'p')
    }
    assert.notEqual(actual(other,sceneMode).drawing,id,other)
  }
})
test('撤回、旧场、私密、引用、复核、手选与资料图不被逐笔场景挤走',()=>{
  const {card:{performance:shot},drawing} = actual('排练前先练瑜伽。','talk')
  assert.equal(drawing,'yogaTree')
  for (const fields of [
    {phrase:'《瑜伽》',source:'《瑜伽》'}, {source:'上一段瑜伽'}, {layout:'quote'}, {id:'new'},
    {manual:true}, {cover:true}, {live:true}, {partial:true}, {hidden:true}, {removed:true},
    {private:true}, {public:false}, {captionCheck:true}, {speakerReview:true}, {revoked:true},
    {action:'revise'}, {picture:'orbit'}, {phrase:'不想练瑜伽',source:'不想练瑜伽'},
  ]) assert.equal(spreadDrawing({...shot,...fields})?.[0],undefined,JSON.stringify(fields))
})
