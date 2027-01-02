import assert from 'node:assert/strict'
import test from 'node:test'
import { layoutField } from '../src/fieldLayout.js'
import { stagePerformances } from '../src/motion/score.js'
import { spreadDrawing } from '../src/pen/library.js'
import { penDrawing } from '../src/pen/drawing.js'

function plate(picture, word, phrase) {
  return { id:'p', owner:'p', kind:'spread', action:'introduce', layout:'map', picture, word, phrase, source:phrase }
}
function project(lines, sceneMode) {
  const items = lines.map((text,i) => ({ id:'i'+i, role:'claim', text, detail:text }))
  const graph = {
    engineVersion:2, theme:'ink', sceneMode, narrated:true, activeId:items.at(-1).id, links:[],
    branches:[{ id:'b', label:'片段 1', groups:[{ id:'g', label:'', items }] }],
  }
  stagePerformances(graph,items.map(item=>item.id))
  const last = layoutField(graph,{simpleMotion:true}).byId.get(graph.activeId)
  return { last, original:graph.branches[0].groups[0].items.at(-1).performance }
}
const samples = [
  ['spark','构思','创作构思已经成形。','idea','这还不能算构思。'],
  ['spark','发明','新的发明给大家带来方便。','creativity','发明专利申请已提交。'],
  ['clock','方向','工作方向已经明确。','direction','打印方向已经确定。'],
  ['clock','进度','项目进度稳步推进。','progress','进度条一点点变长。'],
  ['clock','计划','出行计划已经确定。','plan','出行计划书已经交了。'],
  ['garden','成长','我们在交流中共同成长。','growth','个人成长档案袋在柜里。'],
  ['book','教材','这册教材刚刚出版。','book','这是一套数字教材。'],
  ['book','读者','读者正在专心阅读。','study','读者证可以用来借阅。'],
  ['book','课程','新课程由讲师现场授课。','teacher','课程安排表由老师发放。'],
  ['sound','讲解','讲解时老师在板书。','teacher','老师带队参观时要找讲解员。'],
  ['sound','录音','我刚开始录音。','fieldRecorder','我开始听录音。'],
  ['sound','歌声','歌声从舞台上传来。','microphone','舞台上的歌声来自音响。'],
  ['mail','寄出','我寄出了一封家书。','mail','我寄出了电子邮件。'],
  ['orbit','连接起来','把两段线缆连接起来。','connection','把观点连接起来。'],
]

test('A selected public scene can reuse an ordered drawing in the literal reading only', () => {
  for (const [picture,word,phrase,id,other] of samples) {
    const shot = plate(picture,word,phrase)
    const entry = spreadDrawing(shot)
    assert.equal(entry?.[0],id,phrase)
    const { strokes } = penDrawing(entry)
    assert.ok(strokes.length>1)
    let end = 0
    for (const stroke of strokes) {
      assert.ok(stroke.at>=end && stroke.span>0)
      end = stroke.at+stroke.span
    }
    assert.ok(end<=1)
    assert.equal(spreadDrawing(plate(picture,word,other)),undefined,other)
    assert.equal(spreadDrawing({...shot,picture:'verse'}),undefined)
    assert.equal(spreadDrawing({...shot,word:'别的词'}),undefined)
    assert.equal(spreadDrawing({...shot,source:other}),undefined)
  }
})

test('A veto, a competing slot, a correction or a changed public source cannot supply optional art', () => {
  const shot = plate('clock','方向','工作方向已经明确。')
  for (const flag of [
    'private','revoked','withdrawn','partial','paperQuiet','paperBlank','paperProof','paperSober',
    'image','generated','artSlot','poster','artwork','hasNotes','manual','live','cover','mark',
    'annotation','ordinal','listPart','paired','actorId','formula','variable',
  ]) assert.equal(spreadDrawing({...shot,[flag]:true}),undefined,flag)
  for (const omit of [
    {owner:'other'},{action:'revise'},{role:'question'},{allowArt:false},{items:[{}]},
    {layout:'wide'},{detail:'这句话已经撤回。'},{source:''},
  ]) assert.equal(spreadDrawing({...shot,...omit}),undefined)
  for (const text of [
    '如果工作方向已经明确。','工作方向还没明确。','请核实原始凭证。工作方向已经明确。',
    '工作方向已经明确。撤回。','工作方向从左往右排列。','《工作方向已经明确》是标题。',
    '工作方向已经明确。工作方向已经明确。','工作方向已经明确。请看现场照片。',
  ]) assert.equal(spreadDrawing(plate('clock','方向',text)),undefined,text)
})

for (const mode of ['auto','talk']) {
  test(mode+' retains the public subject and existing card when applying optional ink', () => {
    const line = '工作方向已经明确。'
    const { last, original } = project([line],mode)
    assert.equal(last.performance.picture,'clock')
    assert.equal(last.performance.word,'方向')
    assert.equal(last.performance.source,line)
    assert.equal(last.label,line)
    assert.equal(spreadDrawing(last.performance)?.[0],'direction')
    assert.equal(original.layout,undefined)
    const longer = project(['我们的前进方向更清楚了。'],mode).last
    assert.equal(longer.penKey,'direction')
    assert.equal(longer.performance,undefined)
  })

  test(mode+' keeps the adjacent quiet veto on the projection without changing a stored shot', () => {
    const text = '创作构思已经成形。'
    const { last, original } = project(['发生了严重事故。',text],mode)
    assert.equal(last.performance.picture,'spark')
    assert.equal(last.performance.paperQuiet,true)
    assert.equal(original.paperQuiet,undefined)
    assert.equal(spreadDrawing(last.performance),undefined)
    assert.equal(project(['请看这几张现场照片。',text],mode).last.performance,undefined)
    assert.equal(spreadDrawing(project([text],mode).last.performance)?.[0],'idea')
  })
}
