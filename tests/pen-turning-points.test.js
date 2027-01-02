import assert from 'node:assert/strict'
import test from 'node:test'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { illustrationCue, inkSubject, literalSubject, penCatalog, playfulInk } from '../src/pen/library.js'
import { penDrawing, stampDrawing } from '../src/pen/drawing.js'
import { waterGesture } from '../src/pen/momentInSpeech.js'
import drawings from '../src/pen/library/turningPoints.js'

const cases = [
  ['shoulderDoor','我用肩膀顶开了门','师傅拿肩把木门顶开了','他用手推开了门'],
  ['cabinetDrive','我们俩把柜子推开了','两位工人一起推动了木柜','我独自推着柜子'],
  ['chairRise','同事从椅子上站了起来','小男孩猛地从那把椅子上站起来了','她在椅子上坐下了'],
  ['noteRelay','妹妹把纸条递给了同桌','哥哥接过同事递来的纸条','老师把纸条递给了大家'],
  ['cupRescue','姐姐把水杯扶正了','我赶紧扶住了要倒的茶杯','我稳稳地端起了杯子'],
  ['haltPalm','他抬手示意停一下','教练伸手示意大家停下来','我按下了暂停键'],
  ['coinFlick','同学抛了个硬币','我用手弹起一枚硬币','我捡起了一枚硬币'],
  ['sandTurn','我把沙漏倒过来了','老师翻转了桌上的沙漏','我看了看沙漏'],
  ['elasticDraw','他用双手拉长了橡皮筋','我把那根皮筋绷紧了','她用皮筋扎头发'],
  ['sealTear','邮递员拆开了一个信封','妈妈撕开了信封','她封好了信封'],
  ['shoulderGlance','我却回过头来看了一眼','他忽然扭头往后看','我回头再说'],
  ['quietFinger','奶奶把食指放在嘴边','队长竖起食指示意大家安静','她竖起了食指'],
]
const ids = new Set(drawings.map(([id])=>id))
const note = (label,flags={}) => ({id:'p',kind:'note',role:'claim',panel:true,w:632,text:label,label,...flags})

function project(line) {
  const {graph}=streamProjector('whisper-speakers').advance({final:line+'。',speaker:1,time:4000,at:0,to:4})
  const world=layoutField(stabilizeField(graph),{simpleMotion:true})
  return world.byId.get(world.activeId)
}

test('手绘只能通过动作短语上屏，浏览词、标题和人物数量保持独立',()=>{
  assert.deepEqual(ids,new Set(cases.map(([id])=>id)))
  assert.equal(ids.size,drawings.length)
  for (const entry of drawings) {
    const [id,title,tags,marks]=entry
    assert.equal(inkSubject(id),entry)
    assert.equal(playfulInk(id),false)
    assert.deepEqual(penCatalog.spokenFor(id),[])
    for (const term of [title,...tags.split(' ')]) {
      assert.ok(penCatalog.search(term).some(row=>row.entry===entry),term)
      assert.ok(!ids.has(illustrationCue(note(term))?.id),term)
    }
    const path=stampDrawing(entry).strokes.map(s=>s.d)
    const {strokes}=penDrawing(entry)
    assert.equal(strokes.length,marks.join('').match(/[MO]/gu).length,id)
    assert.deepEqual(strokes.map(s=>s.d),path)
    let t=0
    for (const s of strokes) {
      assert.ok(s.at>=t && s.span>0 && s.len>0,id)
      t=s.at+s.span
      for (const {x,y} of s.line)
        assert.ok(x>s.size && x<240-s.size && y>s.size && y<210-s.size,id)
    }
    assert.ok(t<1 && strokes.some(s=>s.color==='#203b33' && s.ribbon),id)
    assert.ok(strokes.some(s=>s.fill==='#fff8df') && strokes.some(s=>s.color==='#b94a2b' || s.fill==='#d76843'),id)
  }
})

test('人、动宾及物件在投影和重新显示时仍须对应，不能由另一种接触方式替代',()=>{
  for (const [id,a,b,near] of cases) {
    for (const text of [a,b]) {
      const cue=illustrationCue(note(text))
      const row=project(text)
      assert.equal(cue?.id,id,text)
      assert.equal(row?.penKey,id,text)
      assert.equal(row.penWord,cue.word,text)
      assert.ok(text.includes(cue.word))
      assert.equal(illustrationCue(row)?.id,id)
      assert.equal(illustrationCue(row,new Set([id])),undefined)
      assert.equal(illustrationCue({...row,penWord:'旧动作'}),undefined)
      assert.equal(literalSubject(id,near,cue.word),false)
    }
    assert.ok(!ids.has(illustrationCue(note(near))?.id),near)
    assert.ok(!ids.has(project(near)?.penKey),near)
  }
})

test('计划、转述、否定、严重场景和原图均能阻止动作，裁掉前文的卡片也要核对全文',()=>{
  for (const [id,text] of cases) {
    const {word}=illustrationCue(note(text))
    const saved=note(text,{penKey:id,penWord:word})
    for (const line of [text.replace(word,'没有'+word),text.replace(word,'打算'+word),
      text.replace(word,'要不要'+word),text+'的照片','“'+text+'”','他听说，'+text,'在事故现场，'+text]) {
      assert.ok(!ids.has(illustrationCue(note(line))?.id),line)
    }
    for (const prefix of ['昨天发生了事故，','下周，','视频里面，','通知说，','假设，','在网上，','预告，','别画，']) {
      const detail=prefix+text+'。'
      assert.equal(illustrationCue({...saved,detail}),undefined,detail)
    }
    for (const flags of [
      {manual:true},{live:true},{locked:true},{dictatedName:true},{private:true},{withdrawn:true},
      {paperQuiet:true},{paperProof:true},{paperSober:true},{paperBlank:true},{role:'reported'},
      {speakerReactions:false},{reactions:false},{allowArt:false},{final:false},{sourceId:'ref'},
      {image:'original'},{asset:{}},{artwork:{}},{attachment:{}},{artSlot:{}},{text:'明天，'+text},
      {performance:{id:'p',owner:'p',source:text,phrase:text,kind:'spread',action:'introduce',manual:true}},
    ]) {
      assert.equal(illustrationCue({...saved,...flags}),undefined,text)
      assert.ok(!ids.has(illustrationCue(note(text,flags))?.id),text)
    }
  }
})

test('时间、量词、地点修饰和瞬间动作不改变旧图，水景与转述规则保留',()=>{
  for(const [line,id] of [
    ['赛后，两名球员碰了碰拳','knuckleTap'],['老师握着圆规画了个圈','compassSweep'],
    ['昨天，我把家里的地球仪转了一圈','globeSpin'],['孩子一把捂住了耳朵','palmsOnEars'],
    ['小女孩把自己的耳朵捂了起来','palmsOnEars'],['我和妹妹一起划船','boatInStep'],
  ]) assert.equal(project(line)?.penKey,id,line)
  assert.equal(illustrationCue(note('在讲台上，王老师握着圆规画了个圈'))?.id,'compassSweep')
  assert.equal(illustrationCue(note('王老师握着圆规画了个圈',{role:'reported'})),undefined)
  assert.equal(illustrationCue(note('女孩走着走着突然回过头来'))?.id,'shoulderGlance')
  assert.equal(illustrationCue(note('他刚坐下又从椅子上站了起来'))?.id,'chairRise')
  assert.equal(illustrationCue(note('她把皮筋拉得很紧'))?.id,'elasticDraw')
  assert.equal(illustrationCue(note('突然回过头来',{detail:'我正走着，突然回过头来。'})),undefined)
  assert.ok(waterGesture('boatInStep') && waterGesture('stoneSkips'))
  assert.ok(drawings.every(([id])=>!waterGesture(id)))
})
