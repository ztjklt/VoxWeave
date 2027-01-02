import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { illustrationCue, inkSubject, literalSubject, penCatalog, playfulInk } from '../src/pen/library.js'
import { penDrawing, stampDrawing } from '../src/pen/drawing.js'
import drawings from '../src/pen/library/liveGestures.js'

const rows = [
  ['knuckleTap','我和队友碰了碰拳','两位同事轻轻碰了一下拳头','我一个人碰了碰拳'],
  ['bannerStretch','两位志愿者一起展开了条幅','我和姐姐把那条横幅拉开了','我和两位同事拉起了横幅'],
  ['compassSweep','老师用圆规画了个圆','她拿着圆规在纸上画了一个圆','他拿着圆规'],
  ['globeSpin','妹妹拨了拨地球仪','老师把地球仪转了一圈','小朋友正在看地球仪'],
  ['ringBell','主持人摇响了手铃','孩子晃了晃手里的小铃铛','门口的铃铛响了'],
  ['planeCrease','哥哥折了一架纸飞机','她用一张纸折了架小飞机','我放飞了纸飞机'],
  ['needleThread','外婆把红线穿过了针眼','我给针穿了根线','我给他们穿针引线'],
  ['twistCap','队友把瓶盖拧了下来','我把瓶盖拧开了','她拧紧了瓶盖'],
  ['palmsOnEars','妹妹双手捂住了耳朵','他把两只耳朵捂上了','她用左手捂住了左耳'],
  ['palmVisor','我手搭凉棚向远处望','爸爸抬手挡住了阳光','我用手搭了个凉棚'],
]
const ids = new Set(drawings.map(([id])=>id))
const note = (label,flags={}) => ({id:'p',kind:'note',role:'claim',panel:true,w:632,text:label,label,...flags})
function project(line) {
  const {graph}=streamProjector('whisper-speakers').advance({final:line+'。',speaker:1,time:4000,at:0,to:4})
  const field=layoutField(stabilizeField(graph),{simpleMotion:true})
  return field.byId.get(field.activeId)
}

test('每张新图只在浏览时展开标题和检索词，笔画顺序、色层和压感可重放',()=>{
  assert.deepEqual(ids,new Set(rows.map(([id])=>id)))
  for (const entry of drawings) {
    const [id,title,terms,marks]=entry
    assert.equal(inkSubject(id),entry)
    assert.equal(playfulInk(id),false)
    assert.deepEqual(penCatalog.spokenFor(id),[])
    for (const phrase of [title,...terms.split(' ')]) {
      assert.ok(penCatalog.search(phrase).some(hit=>hit.entry===entry),phrase)
      assert.ok(!ids.has(illustrationCue(note(phrase))?.id),phrase)
    }
    const stamp=stampDrawing(entry).strokes.map(row=>row.d)
    const {strokes}=penDrawing(entry)
    assert.deepEqual(strokes.map(row=>row.d),stamp)
    assert.equal(strokes.length,marks.join('').match(/[MO]/gu).length)
    assert.ok(strokes.some(row=>row.fill==='#fff8df'))
    assert.ok(strokes.some(row=>row.color==='#203b33' && row.ribbon))
    assert.ok(strokes.some(row=>row.color==='#b94a2b' || row.fill==='#d76843'))
    let last=0
    for (const stroke of strokes) {
      assert.ok(stroke.at>=last && stroke.span>0 && stroke.len>0,id)
      last=stroke.at+stroke.span
      for (const {x,y} of stroke.line) {
        assert.ok(x>stroke.size && x<240-stroke.size && y>stroke.size && y<210-stroke.size,id)
      }
    }
    assert.ok(last<1)
  }
})

test('两种独立说法从投影到回显保持原动宾跨度，重复和旧标记不能借用另一张图',()=>{
  for (const [id,one,two] of rows) for (const text of [one,two]) {
    const cue=illustrationCue(note(text))
    assert.equal(cue?.id,id,text)
    const row=project(text)
    assert.equal(row?.penKey,id,text)
    assert.equal(row.penWord,cue.word,text)
    assert.ok(text.includes(cue.word))
    const saved=note(text,{penKey:id,penWord:cue.word,detail:text+'。'})
    assert.equal(illustrationCue(saved)?.id,id)
    assert.equal(illustrationCue(saved,new Set([id])),undefined)
    assert.equal(illustrationCue({...saved,penWord:'旧词'}),undefined)
    assert.equal(literalSubject(id,text,cue.word.slice(1)),false,text)
    assert.equal(literalSubject(id,one===text?two:one,cue.word),false,text)
  }
})

test('关图、原图、改名、未发布内容与非本人断言均不能插入新动作',()=>{
  for (const [id,text] of rows) {
    const {word}=illustrationCue(note(text))
    const saved=note(text,{penKey:id,penWord:word})
    for(const flags of [
      {manual:true},{locked:true},{dictatedName:true},{private:true},{withdrawn:true},{live:true},
      {reactions:false},{speakerReactions:false},{allowArt:false},{paperQuiet:true},{paperProof:true},
      {paperSober:true},{paperBlank:true},{partial:true},{hidden:true},{draft:true},{role:'example'},
      {image:'original'},{asset:{}},{artwork:{}},{attachment:{}},{sourceId:'original'},{artSlot:{}},
      {performance:{id:'p',owner:'p',kind:'spread',action:'introduce',source:text,phrase:text,manual:true}},
      {performance:{id:'p',owner:'p',kind:'spread',action:'introduce',source:text,phrase:text,cover:true}},
      {text:'明天，'+text},{detail:text+'。'+text+'。'},{detail:'原文是“'+text+'”'},
    ]) {
      assert.equal(illustrationCue({...saved,...flags}),undefined,text+' '+JSON.stringify(flags))
      assert.ok(!ids.has(illustrationCue(note(text,flags))?.id),text)
    }
  }
})

test('否定和计划在长原文中仍有否决权，人数、场所、媒介或动作不符时保留旧画面',()=>{
  for(const [id,text,,near] of rows) {
    const {word}=illustrationCue(note(text))
    for (const prefix of ['听他说，','原话是，','明天，','预告，','我不确定，','在急诊室，','在听证会上，',
      '在演习现场，','在停尸房，','在游戏里，','在网上，','在虚拟会场，','在严肃会议上，']) {
      const full=prefix+text+'。'
      assert.ok(!ids.has(illustrationCue(note(full))?.id),full)
      assert.equal(illustrationCue(note(text,{penKey:id,penWord:word,detail:full})),undefined,full)
    }
    for(const line of [near,word,'“'+text+'”',text+'的照片',text+'吗',text.replace(word,'没'+word),
      text.replace(word,'准备'+word),text.replace(word,'要不要'+word)]) {
      assert.ok(!ids.has(illustrationCue(note(line))?.id),line)
      assert.ok(!ids.has(project(line)?.penKey),line)
    }
  }
  assert.equal(illustrationCue(note('地球仪'))?.id,'globe')
  assert.equal(illustrationCue(note('圆规'))?.id,'math')
})
