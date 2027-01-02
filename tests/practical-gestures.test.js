import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { illustrationCue, inkSubject, literalSubject, penCatalog } from '../src/pen/library.js'
import { penDrawing, stampDrawing } from '../src/pen/drawing.js'
import labNotes from '../src/pen/library/labNotes.js'
import workingHands from '../src/pen/library/workingHands.js'

const labs = [
  ['cylinderSight','我平视量筒里的液面','老师读了量筒上的刻度','实验记录里有量筒的刻度'],
  ['dropperSwirl','她用滴管滴了一滴墨水','我用滴管往水里滴入了色素','他拿着滴管观察色素'],
  ['prismFan','我用手电筒照着三棱镜','老师让阳光穿过三棱镜','她画了一幅三棱镜分光的图'],
  ['stopwatchPress','队友按下了手里的秒表','我按动了机械秒表','我按下了手机里的秒表'],
  ['sowByHand','我把种子放进土里','妹妹往土里撒了几颗豆子','她在同学心里播种'],
  ['leafFrottage','老师用蜡笔拓印了树叶','我拓印出了一片叶子','我照着树叶画了轮廓'],
]
const workshop = [
  ['scorePaddles','两位评委同时亮出了评分牌','我们俩举牌打分','我举起评分牌'],
  ['turnLeaf','妹妹捻起书页','老师把课本翻到了下一页','他翻到网页的下一页'],
  ['projectionPull','老师拉下了投影幕布','她把投影幕拉下来','主持人站在投影幕前'],
  ['clipSqueeze','我捏开了一个长尾夹','她用燕尾夹夹住一叠纸','他买了两盒长尾夹'],
  ['paperStamp','她在纸上盖了个章','我用印章在卡片上盖章','他在网上盖了个章'],
  ['micCollar','我调整了话筒架的高度','主持人拧紧麦克风支架的旋钮','我调节了麦克风的音量'],
]
const rows = [...labs,...workshop]
const art = [...labNotes,...workingHands]
const ids = new Set(art.map(([id])=>id))
const note = (label, flags) => ({id:'x',kind:'note',role:'claim',panel:true,w:640,text:label,label,...flags})

test('实物动作在手动选图中可检索，检索词不会单独触发动作，落笔与静态轮廓一致', () => {
  assert.deepEqual(ids,new Set(rows.map(([id])=>id)))
  for (const entry of art) {
    const [id,title,terms]=entry
    assert.equal(inkSubject(id),entry)
    assert.deepEqual(penCatalog.spokenFor(id),[])
    for(const label of [title,...terms.split(' ')]) {
      assert.ok(penCatalog.search(label).some(h=>h.entry===entry),label)
      assert.ok(!ids.has(illustrationCue(note(label))?.id),label)
    }
    const strokes=penDrawing(entry).strokes
    assert.deepEqual(strokes.map(s=>s.d),stampDrawing(entry).strokes.map(s=>s.d))
    assert.ok(strokes.length>=24,id)
    for (const s of strokes) {
      assert.ok(s.at>=0 && s.span>0 && s.at+s.span<1.0001,id)
      for(const {x,y} of s.line) assert.ok(x>s.size && x<240-s.size && y>s.size && y<210-s.size,id)
    }
  }
})
for(const [id,a,b,other] of rows) {
  test(id+' 只认当前人、动作和道具，画布保留原话和动作范围', () => {
    for(const line of [a,b]){
      const cue=illustrationCue(note(line))
      assert.equal(cue?.id,id,'指令 '+line)
      assert.ok(line.includes(cue.word))
      assert.ok(literalSubject(id,line,cue.word))
      const {graph}=streamProjector('whisper-speakers').advance({final:line+'。',speaker:1,time:3800,at:0,to:3.5})
      const world=layoutField(stabilizeField(graph),{simpleMotion:true})
      const current=world.byId.get(world.activeId)
      assert.equal(current?.penKey,id,'画布 '+line)
      assert.equal(current?.penWord,cue.word)
      assert.equal(current?.label,line)
      assert.equal(illustrationCue(note(line,{penKey:id,penWord:cue.word,detail:line+'。'}))?.id,id)
      for(const flags of [{image:'original'}, {artSlot:{}}, {allowArt:false}, {private:true}, {partial:true},
        {withdrawn:true}, {reactions:false}, {speakerReactions:false}, {paperBlank:true}, {sourceId:'old'},
        {manual:true}, {role:'question'}, {detail:'之前有人说，'+line+'。'}])
        assert.ok(!ids.has(illustrationCue(note(line,flags))?.id),JSON.stringify(flags))
    }
    for (const label of [other,'一位陌生的装置'+a.slice(1), a+'吗？', '听说'+b,'明天'+a,'请不要'+a,'原话是“'+a+'”',a+'，刚才说错了'])
      assert.ok(!ids.has(illustrationCue(note(label))?.id),label)
  })
}
