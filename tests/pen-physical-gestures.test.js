import test from 'node:test'
import assert from 'node:assert/strict'
import { visibleHandAction } from '../src/pen/inHands.js'
import { illustrationCue, inkSubject, penCatalog } from '../src/pen/library.js'
import { lineGroups } from '../src/motion/wordJoins.js'
import { layoutField } from '../src/fieldLayout.js'
import { stagePerformances } from '../src/motion/score.js'

const note = label=>({id:'n',role:'claim',panel:true,kind:'note',w:640,label})
const examples = [
  ['camera','handCamera','老师把照相机转交给了我。','同事从队长手里接过了这台相机。'],
  ['book','handBook','编辑把一本书交给记者。','我从姐姐手里接过书本。'],
  ['map','handAtlas','导游把地图递给游客。','妹妹从哥哥手中接过了那张地图。'],
  ['microphone','handMic','同学把话筒交给了主持人。','我从老师手里接过麦克风。'],
  ['headphones','handHeadphones','姐姐把这副耳机还给我。','爸爸从同事手里接过耳机。'],
  ['keyboard','handKeyboard','我把键盘还给了同桌。','他从我手中接过了键盘。'],
  ['phone','handPhone','教练把手机递给队员。','他从同学手里接过一部手机。'],
  ['fieldRecorder','handRecorder','记者把录音笔交给同事。','队长从记者手中接过了这支录音笔。'],
  ['laptop','foldComputer','哥哥合上了笔记本电脑。','会议结束，她合起了 laptop。'],
  ['microphone','upMic','主持人举起了一支 MIC。','我拿起了麦克风。'],
  ['camera','upCamera','记者端起了相机。','我轻轻举起一台照相机。'],
]
test('交接与取放只更换物件的画法，保留原词、原图类别与重复限制',()=>{
  for (const [id,pose,...rows] of examples) {
    const [key,title] = inkSubject(pose)
    assert.equal(key,pose)
    assert.equal(penCatalog.search(title)[0].entry[0],pose)
    assert.deepEqual(penCatalog.spokenFor(pose),[])
    for (const label of rows) {
      const n = note(label), cue=illustrationCue(n)
      assert.equal(cue?.id,id,label)
      assert.equal(cue.pose,pose,label)
      assert.ok(label.includes(cue.word),label)
      assert.equal(illustrationCue(n,new Set([id])),undefined,label)
    }
  }
})
test('照片、数字副本、未完成动作、口头引述或不明确的角色不得继承手势',()=>{
  for(const label of [
    '他把相机发给老师。','爸爸把照片递给我。','她把录音交给同事。','她把手机递给我看。',
    '我把一箱书还给大家。','我把笔记本电脑寄给同事。','他打开了电脑。','电脑已经关机。',
    '助手机器人把录音笔递给编辑。','小助手把相机交给我。','我把地图递给我。',
    '你把话筒交给同事。','我把相机递给谁？','我把录音笔交给同事了吗？','她把键盘交给了机器人。',
    '我把手机交给软件。','老师说我举起了相机。','我没举起话筒。','我决定合上电脑。','我举起了 mic.png。',
    '我举起相机的模型。','我想象自己端起照相机。','如果她举起相机。','我从哥哥那里接收地图。',
  ]) {
    assert.equal(visibleHandAction(note(label)),undefined,label)
    assert.equal(illustrationCue(note(label))?.pose,undefined,label)
  }
  const n=note('我把相机递给同学')
  for(const patch of [{paperQuiet:true},{paperProof:true},{paperSober:true},{reactions:false},{manual:true},
      {speakerReactions:false},{private:true},{image:'photo'},{performance:{live:true}},
      {detail:'这是引述，我把相机递给同学。'},{detail:'我把相机递给同学，只是想象。'}])
    assert.equal(illustrationCue({...n,...patch})?.pose,undefined,JSON.stringify(patch))
})
test('画布将符合条件的通用物件换成就地动作，原图和讲稿仍归原来的点',()=>{
  for(const [id,pose,label]of examples){
    const item={id:'n',role:'claim',text:label}
    const graph={id:'g',title:'',theme:'ink',engineVersion:2,narrated:true,sceneMode:'talk',reactions:true,
      activeId:item.id,links:[],branches:[{id:'b',label:'片段 1',groups:[{id:'g1',label:'',items:[item]}]}]}
    stagePerformances(graph,['n'])
    const original=structuredClone(graph)
    const {byId}=layoutField(graph,{simpleMotion:true,scenes:true})
    const node=byId.get('n')
    assert.equal(node.penKey,id,label)
    assert.equal(illustrationCue(node)?.pose,pose,label)
    assert.deepEqual(graph,original)
  }
})
test('交接动词与了同一行，遇到标点、强制断句或窄列可以重排',()=>{
  for(const body of [['递','给','了'],['接','过','了'],['转','交给','了'],['接过','了']]){
    const tokens=['她',...body,'同学']
    assert.equal(lineGroups(tokens,6).length,3,body.join('|'))
    for (const result of [lineGroups(tokens,6,2),lineGroups(tokens,1),lineGroups(tokens,6,-1,2)]) {
      assert.deepEqual(result.flat(),tokens.map((_,i)=>i))
      assert.ok(!result.some(g=>g.includes(1)&&g.includes(2)))
    }
  }
  assert.deepEqual(lineGroups(['接，','过','一天'],6),[[0],[1],[2]])
  assert.deepEqual(lineGroups(['转','给','了','解'],6),[[0,1],[2],[3]])
})
