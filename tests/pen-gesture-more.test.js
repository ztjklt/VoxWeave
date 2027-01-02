import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { motionFocus } from '../src/motionScore.js'
import { illustrationCue, inkSubject, penCatalog, spreadDrawing } from '../src/pen/library.js'
import { penDrawing, stampDrawing } from '../src/pen/drawing.js'
import { sharedMoment } from '../src/pen/momentInSpeech.js'
import { startsExchange } from '../src/pen/actionScope.js'
import signals from '../src/pen/library/handSignals.js'

// Synthetic speech. A lone object on a card is not a successful handoff.
const note = (label,extra) => ({id:'p',kind:'note',panel:true,w:640,role:'claim',
  text:label,label,detail:label+'。',...extra})
const shown = cue => cue?.pose || cue?.id
function canvas(line,patch) {
  const {graph}=streamProjector('whisper-speakers').advance({final:line+'。',speaker:1,time:4000,at:0,to:4})
  const item=graph.branches[0].groups[0].items[0]
  if (patch) patch(item)
  const copy=structuredClone(graph)
  const world=layoutField(stabilizeField(graph),{simpleMotion:true})
  assert.deepEqual(graph,copy)
  const rows=world.nodes.filter(n=>n.kind==='note')
  assert.equal(rows.length,1,line)
  return {node:rows[0],shot:motionFocus(world)}
}
const exchanges=[
  ['book','handBook','我接过同学递给我的那本书'],
  ['map','handAtlas','我把手里的那张地图递到了哥哥掌心'],
  ['microphone','handMic','主持人用双手把一支话筒递给了老师'],
  ['phone','handPhone','我从邻居的手中接过了一台手机'],
  ['headphones','handHeadphones','下课后，同桌递了一副耳机给我'],
  ['keyboard','handKeyboard','小林接过了同事手里的键盘'],
  ['camera','handCamera','记者伸手接过了同伴递过来的一台照相机'],
  ['fieldRecorder','handRecorder','小李把录音笔轻轻递回给记者'],
  ['parcel','handParcel','她从快递员手里接过了一个包裹'],
  ['laptop','handLaptop','在车间里，师傅把这台手提电脑递到我手上'],
  ['penOffer','handPencil','小朋友递给老师一支铅笔'],
  ['penOffer','penOffer','我拿过队友递来的钢笔'],
  ['noteRelay','noteRelay','她伸手接过了同学手里的小纸条'],
  ['waterHandoff','waterHandoff','我双手递给了哥哥一杯水'],
  ['petalOffer','petalOffer','她把一束鲜花递到了教练手里'],
  ['keyLoopPass','keyLoopPass','我伸手递给了邻居一串钥匙'],
  ['keyLoopPass','keyLoopPass','我接过房东递来的一把钥匙'],
  ['wrenchHandover','wrenchHandover','学徒拿过师傅递来的扳手'],
]
const gestures=[
  ['pointLeft','我用右手朝左边指了指'],
  ['pointRight','他们家的孩子伸手往右边一指'],
  ['highFive','我跟伙伴举起手击了一掌'],
  ['jumpingFive','我们俩击掌','highFive'],
  ['jumpingFive','两名队员跳起来互相击了个掌'],
  ['knuckleTap','我和邻居伸出拳头碰了一下'],
  ['cupClink','她们俩端起茶杯轻轻碰了碰'],
  ['bannerStretch','同学俩一人一头把那条横幅拉开了'],
  ['sharedCanopy','她跟同桌一起打着一把雨伞'],
  ['walkingPartners','他跟老师两个人肩并肩走了几步'],
  ['colleagueTalk','我和同学面对面坐着谈了一阵'],
  ['discussionCircle','我和两位同学围坐在桌边讨论问题'],
  ['groupPortrait','两名同学和两位老师凑在一起拍了张合影'],
  ['quietFinger','我伸出食指放到了嘴边示意大家别出声'],
  ['haltPalm','小张朝我做了个暂停的手势'],
  ['thumbsUp','我冲队友比了个拇指'],
  ['shoulderPat','朋友在我肩头上轻轻拍了两下'],
  ['shoulderGlance','小李扭过头往身后望了一眼'],
  ['palmsOnEars','妹妹举起双手捂住了自己的耳朵'],
  ['twistCap','爸爸用手拧下了瓶盖'],
].map(([key,line,pose=key])=>[key,pose,line])
const actions=new Set([...gestures,...exchanges].map(([,pose])=>pose))

function checkChoice([key,pose,line]) {
  const original=illustrationCue(note(line))
  assert.deepEqual([original?.id,shown(original)],[key,pose],line)
  assert.ok(line.includes(original.word),line)
  const {node,shot}=canvas(line)
  assert.equal(shot?.node?.id,node.id,line)
  assert.ok(!shot.featured && !shot.amounts.length && node.w>=540 && node.h>=215,line)
  assert.deepEqual([node.penKey,node.penWord],[key,original.word],line)
  const second=illustrationCue(node)
  assert.deepEqual([second?.id,shown(second)],[key,pose],line)
  assert.equal(stampDrawing(inkSubject(shown(second)))?.id,pose,line)
  assert.equal(illustrationCue(node,new Set([key])),undefined,line)
  assert.equal(illustrationCue({...node,penWord:'另一个动作'}),undefined,line)
}

test('交接顺序可以改变，物件原词、手中姿势和交接方向都经得起重绘',()=>{
  for (const example of exchanges) checkChoice(example)
  assert.equal(startsExchange('我接过房东递来的一把钥匙'),false)
  const spoken=illustrationCue(note('我把一支 ＭＩＣ 递给同学'))
  assert.deepEqual([spoken?.word,spoken?.pose],['ＭＩＣ','handMic'])
  for (const [line,key,pose] of [
    ['姐姐合上了那台电脑','laptop','foldComputer'],
    ['弟弟举起了一支话筒','microphone','upMic'],
    ['我端起那台相机','camera','upCamera'],
  ]) assert.deepEqual([illustrationCue(note(line))?.id,shown(illustrationCue(note(line)))],[key,pose],line)
})

test('同一类手势按方位、接触点、是否跳起和出场人数选图',()=>{
  for (const example of gestures) checkChoice(example)
  for (const [key,,line] of gestures) assert.equal(sharedMoment(line)?.id,key,line)
})

test('不把人名、物件、介质、声称或不同数量的人画成动作',()=>{
  for (const line of [
    '同事把两台笔记本电脑递给了我','我把一支键盘递给了小张','她把一部话筒递给我',
    '我把笔记本电脑文件交给同学','她把包裹寄给同事','爸爸递给我一份快递单','我接过一段录音',
    '她接过他递给我的书','我接过他递给她的笔','我把手里的地图交给机器人','我接过平台发来的电子书',
    '你把手机递给同事','我把这台相机还给我','我伸手接过了同学递来的铅笔盒','妹妹说她拿过姐姐递来的纸条',
    '她只是抬起了左手','他抬手往右边看了看','我拿起指针往左一指','交通标志指向了右边','他指的是右侧',
    '我用右手指了指屏幕','我指了指左右两边','我问他是否向右指了一下','他还没伸手往右边指了指',
    '她一个人在雨中撑伞','三个人在雨中撑伞','同学们各自打着一把伞','三个人同撑一把伞','我和两名同学击了个掌','同事在网上面对面聊了几句',
    '我和同学围着桌子讨论了几句','一群人围着桌子讨论工作','三位同事拍了张合影','我们和两个同学拍了合照',
    '两名同学和三位老师拍了张合影','我和她们俩人碰杯','她一个人端起杯子碰了一下',
    '我回头看一眼','我回头再讲','我准备伸手做个暂停的手势','他示意我别说话','明天我和同事并肩走',
    '如果我向右一指','下一段演示的是伸出拳头碰一下','他在事故现场伸手往左一指',
    '我给你们递过来一支笔','同事伸手递给了智能助手一串钥匙','他把钥匙递给我后我就走了',
  ]) {
    const {node}=canvas(line)
    for(const id of [shown(illustrationCue(note(line))),shown(illustrationCue(node)),node.penKey,spreadDrawing(node.performance)?.[0]])
      assert.ok(!actions.has(id),line+' '+id)
  }
})

test('长原文只能否决。手选、禁用或不属于当前点的内容不授权新姿势',()=>{
  for (const [key,pose,line] of [...exchanges,...gestures]) {
    const {word}=illustrationCue(note(line))
    for(const fields of [
      {role:'reported'},{locked:true},{manual:true},{asset:{}},{image:'original'},{reactions:false},
      {private:true},{allowArt:false},{paperProof:true},{paperQuiet:true},{paperSober:true},{actorId:'other'},
      {detail:'听说，'+line+'。'},{detail:line+'，这只是一个例子。'},{detail:'下周，'+line+'。'},
      {detail:'这是题目，《'+line+'》。'},{detail:'请保留原图，'+line+'。'},
      ...[{owner:'other'},{private:true},{manual:true},{source:'旧句'},{action:'revise'}].map(f=>({
        performance:{id:'p',owner:'p',kind:'spread',action:'introduce',source:line,phrase:line,...f},
      })),
    ]) {
      const saved=note(line,{penKey:key,penWord:word,...fields})
      assert.notEqual(shown(illustrationCue(saved)),pose,line+' '+JSON.stringify(fields))
    }
  }
  for(const line of ['妈妈把包裹递到了我手里','爸爸伸手往右边一指','我接过了她递来的钢笔']) {
    const {node}=canvas(line,item=>{
      item.performance={kind:'spread',id:item.id,owner:item.id,source:item.text,phrase:item.text,action:'introduce',private:true}
    })
    assert.equal(node.penKey,undefined,line)
  }
})

test('独立物件只画物件。保留短词、目录手选和笔画顺序',()=>{
  for(const [line,key] of [['一本书','book'],['那支录音笔','fieldRecorder'],['一台相机','camera'],['一件包裹','parcel']]){
    const cue=illustrationCue(note(line))
    assert.equal(cue?.id,key,line)
    assert.equal(cue.pose,undefined)
    assert.equal(illustrationCue(note(line,{penKey:key,penWord:cue.word}))?.id,key,line)
    const {node}=canvas(line)
    assert.equal(node.penKey || spreadDrawing(node.performance)?.[0],key,line)
  }
  for(const [key,phrases] of [
    ['sharedCanopy',['同撑一把伞','共撑一把伞','合打一把伞','一起打伞','雨中撑伞']],
    ['waterHandoff',['给她递了一杯水','递给我一杯水']],
    ['discussionCircle',['小组讨论']],['groupPortrait',['团队合影']],
  ]) for(const line of phrases) assert.equal(illustrationCue(note(line))?.id,key,line)
  for(const entry of signals) {
    const [id,title,tags,commands]=entry
    assert.equal(inkSubject(id),entry)
    assert.equal(penCatalog.search(title)[0].entry,entry)
    assert.deepEqual(penCatalog.spokenFor(id),[])
    for(const word of tags.split(' ')){
      assert.ok(penCatalog.search(word).some(h=>h.entry===entry))
      assert.notEqual(shown(illustrationCue(note(word))),id)
    }
    const still=stampDrawing(entry).strokes
    const {strokes}=penDrawing(entry)
    assert.ok(strokes.length>=commands.length && commands.length>20)
    let end=0
    for(const [i,s] of strokes.entries()){
      assert.ok(s.at>=end && s.span>0 && s.len>0 && (s.size || s.fill))
      assert.deepEqual([s.d,s.ribbon],[still[i].d,still[i].ribbon])
      end=s.at+s.span
      for(const {x,y,u,v} of s.line)
        assert.ok(x-Math.abs(u)>0 && x+Math.abs(u)<240 && y-Math.abs(v)>0 && y+Math.abs(v)<210,id)
    }
    assert.ok(end>.90 && end<=1)
  }
})
