import test from 'node:test'
import assert from 'node:assert/strict'
import { transferSubject } from '../src/pen/transferSubject.js'
import { illustrationCue, inkSubject, spreadDrawing } from '../src/pen/library.js'
import { stagePerformances } from '../src/motion/score.js'
import { layoutField } from '../src/fieldLayout.js'

const row = label => ({id:'t',kind:'note',label,role:'claim',panel:true,w:632})
const samples = [
  ['她把麦克风交给了同学。','microphone','麦克风'],
  ['叔叔把一箱书寄给妈妈。','book','一箱书'],
  ['昨天我把展台拍了两张照片发给了弟弟。','camera','拍了两张照片'],
  ['我把地图交给助理。','map','地图'],
  ['妈妈把键盘还给爸爸。','keyboard','键盘'],
  ['老师把录音传给了助理。','microphone','录音'],
  ['同事把一段旁白分享给编辑。','microphone','一段旁白'],
  ['姐姐把新做的饼干拍了张照给我们看。','camera','拍了张照'],
  ['我把手机递给志愿者。','phone','手机'],
]
test('同句交接物比接收者优先，动词和单字宾语取原文完整词组',()=>{
  for(const [label,id,word] of samples) {
    assert.deepEqual(transferSubject(label),{id,word},label)
    const cue=illustrationCue(row(label))
    assert.ok(inkSubject(id))
    assert.deepEqual([cue?.id,cue?.word],[id,word],label)
    assert.equal(illustrationCue({...row(label),penKey:id,penWord:word})?.word,word)
    assert.equal(illustrationCue(row(label),new Set([id])),undefined)
  }
})

test('自动画面保留事实、数量和原始话语，不把交接动作写回存档',()=>{
  for (const [text,id,word] of samples) {
    const item={id:'t',text,role:'claim'}
    const graph = {id:'g', theme:'ink', sceneMode:'talk', engineVersion:2, reactions:true, narrated:true,
      activeId:'t', title:'', links:[], branches:[{id:'b', label:'片段 1',groups:[{id:'g1',label:'',items:[item]}]}]}
    stagePerformances(graph,['t'])
    const copy=structuredClone(graph)
    const n=layoutField(graph,{scenes:true,simpleMotion:true}).byId.get('t')
    assert.deepEqual(graph,copy)
    assert.equal(n.label,text)
    const selected=n.performance ? [spreadDrawing(n.performance)?.[0],n.performance.word] : [n.penKey,n.penWord]
    assert.deepEqual(selected,[id,word],text)
  }
})

test('命令、讲解、假设、未发生、宾语换位、引语或私密内容不可变成交接',()=>{
  for (const label of [
    '我没把一箱书寄给编辑。','哥哥会把话筒交给助理吗？','学生希望把地图交给老师。',
    '我把录音片段放进了书包。','她递给哥哥一本书。','我把商品拍照给助手的方法做成了课件。',
    '我想把这件事拍照给老师看。','他把机器人交给了摄影师。','请把相机交给同学。',
    '把麦克风交给助手。','你把相机递给编辑。','他演示如何拍照给别人看。','我把手机交给我。',
    '我把抽奖办法拍照给同学看。','我拍照给他做张海报。','我把这些密码拍照给助手看。',
    '我说“她把录音传给了老师”。','老师把录音传给了助理，后来取消了。','她把地图交给了手机壳。',
  ]) assert.equal(transferSubject(label),undefined,label)
  const label='我把现场的展板拍张照发给了老师。'
  for (const extra of [
    {manual:true},{live:true},{paperSober:true},{paperProof:true},{image:'a'},{artSlot:'held'},{private:true},
    {role:'question'},{draft:true},{partial:true},{provisional:true},{withdrawn:true},{hasNotes:true},
    {detail:'这句话是反例。'+label},{detail:'明天的任务是'+label},{detail:'请不要公开。'+label},
  ]) assert.notEqual(illustrationCue({...row(label),...extra})?.word,'拍张照')
})

test('拿着物件走动时，保留原话中的物品，不重复画领头角色',()=>{
  for (const [text,id,word] of [
    ['那台机器人正拿着一串钥匙下楼。','key','钥匙'],
    ['那个小助手拿着录音笔跑到楼下去了。','fieldRecorder','录音笔'],
    ['主持人握着话筒走上台。','microphone','话筒'],
    ['这个机器人又拿着相机跑到外面去了。','camera','相机'],
    ['姐姐捧着地图走了进来。','map','地图'],
    ['机器人背着双肩包跑到了楼下。','backpack','双肩包'],
  ]){
    const label=text.slice(0,-1)
    assert.deepEqual(transferSubject(label),{id,word},label)
    const node={...row(label),text:label,detail:text}
    const cue=illustrationCue(node)
    assert.deepEqual([cue?.id,cue?.word],[id,word],label)
    assert.equal(illustrationCue({...node,penKey:id,penWord:word})?.word,word)
    assert.ok(!illustrationCue({...node,detail:'这是一个假设。'+text})?.transfer)
    assert.ok(!illustrationCue({...node,manual:true})?.transfer)
  }
  for(const text of [
    '机器人还没拿着相机走出去。','老师拿着相机说明书走上台。','你拿着话筒走过去。',
    '我请老师拿着手机下楼。','哥哥想拿着钥匙走到门口。','老师拿着相机配件走上台。',
    '我在游戏里拿着一台相机跑到外面去了。','他拿着手机走进了软件界面。',
    '他不是拿着话筒跑出来的。','妈妈问是不是拿着相机走出门。','机器人拿着地图模型上楼。',
  ])assert.equal(transferSubject(text),undefined,text)
})
