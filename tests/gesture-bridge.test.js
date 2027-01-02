import assert from 'node:assert/strict'
import test from 'node:test'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { illustrationCue } from '../src/pen/library.js'
import { blankDrawing } from '../src/pen/intent.js'

const note = (label, detail = label+'。', fields) => ({
  id:'n', role:'claim', kind:'note', panel:true, w:640, label, text:label, detail, ...fields,
})
const exchange = new Set(['waterHandoff','wrenchHandover','petalOffer','keyLoopPass'])
function projected(final) {
  const {graph} = streamProjector('whisper-speakers').advance({final,time:3600,at:0,to:3.6,speaker:1})
  const before = structuredClone(graph)
  const nodes = [true,false].map(simpleMotion =>
    layoutField(stabilizeField(graph),{simpleMotion}).byId.get(graph.activeId))
  assert.deepEqual(graph,before)
  return {nodes,point:graph.branches[0].groups[0].items.at(-1)}
}

test('离开地点、起身和直接交付保留整段动作，接取仍按外层动词判断',()=>{
  for (const [label,id,word] of [
    ['哥哥从店里出来后递给她一杯水','waterHandoff','递给她一杯水'],
    ['大伙递给他一杯水','waterHandoff','递给他一杯水'],
    ['他递给他一把扳手','wrenchHandover','递给他一把扳手'],
    ['邻居起身来把车钥匙递给同事','keyLoopPass','把车钥匙递给同事'],
    ['老师站起来递给我一串钥匙','keyLoopPass','递给我一串钥匙'],
    ['我接过同事递给我的那把扳手','wrenchHandover','接过同事递给我的那把扳手'],
  ]) {
    const choice=illustrationCue(note(label))
    assert.deepEqual([choice?.id,choice?.word],[id,word],label)
    assert.equal(illustrationCue(note(label,undefined,{penKey:id,penWord:word}))?.id,id,label)
  }
})

test('上句只能作背景，下一句必须有自己的两方和动作',()=>{
  const label='老师把车钥匙交给了同事'
  for (const setup of ['爸爸收起了雨伞','她找到了车票']) {
    const detail=setup+'。'+label+'。'
    assert.equal(illustrationCue(note(label,detail))?.id,'keyLoopPass',detail)
    const {nodes:[map,page],point}=projected(detail)
    assert.equal(map.penKey,'keyLoopPass',detail)
    assert.equal(map.penWord,'把车钥匙交给了同事',detail)
    // The full page keeps its own spread. Only the compact map runs mapInk.
    assert.deepEqual(page.performance,point.performance,detail)
    for (const node of [map,page]) {
      assert.equal(node.label,label,detail)
      assert.equal(illustrationCue(node)?.id,'keyLoopPass',detail)
    }
  }
  for (const [excerpt,detail] of [
    ['把钥匙交给了我','老师关上了门。把钥匙交给了我。'],
    ['把车钥匙交给了同事','爸爸收起了雨伞。老师把车钥匙交给了同事。'],
    [label,'他没带来背包。'+label+'。'],[label,'下次爸爸收起雨伞。'+label+'。'],
    [label,'我关上了窗户。'+label+'。刚才说错了。'],[label,'我关上了窗户。'+label+'。'+label+'。'],
    [label,'她说：“'+label+'。”'],[label,'我收起了雨伞。她放下了背包。'+label+'。'],
  ]) assert.ok(!exchange.has(illustrationCue(note(excerpt,detail))?.id),detail)
})

test('指令、转述、否定、人数矛盾和不明确的递接双方不能借动作图',()=>{
  for (const label of [
    '我从屋里出来前没递给他一杯水','如果老师站起来把钥匙递给我','他打算站起来把钥匙递给我',
    '你去把钥匙交给邻居','她来把钥匙交给同学','他正要站起来递给我一把钥匙',
    '她说老师站起来递给我一串钥匙','他从店里出来后准备递给我一杯水',
    '我递给我一把扳手','她递给自己一把扳手','哥哥递给哥哥一把扳手','他把钥匙交给他',
    '我接过老师递给她的扳手','大家把钥匙交给了他','三位同事递给我一杯水','我和他递给我一杯水',
    '我递给大家一杯水','老师站起来递给了软件一把钥匙','把钥匙交给邻居','递给同事一杯水',
  ]) assert.ok(!exchange.has(illustrationCue(note(label))?.id),label)
})

test('完整的目录短词仍可用，同样的字从更长句截出则不能借到主语',()=>{
  const label='递给我一杯水'
  assert.equal(illustrationCue(note(label))?.id,'waterHandoff')
  for (const detail of ['姐姐'+label+'。','老师关上了门。'+label+'。','我刚才没有'+label+'。'])
    assert.ok(!exchange.has(illustrationCue(note(label,detail))?.id),detail)
})

test('新恢复的短句对手选、权限、归属与原文否决保持克制',()=>{
  for (const label of ['哥哥从屋里出来后递给她一杯水','他递给他一把扳手','老师站起来递给我一串钥匙']) {
    const cue=illustrationCue(note(label))
    assert.ok(exchange.has(cue?.id),label)
    for (const fields of [
      {role:'example'},{role:'reported'},{dictatedName:true},{text:'这是另一个点的文字'},
      {manual:true},{private:true},{image:'mock:chosen'},{reactions:false},{paperQuiet:true},
      {speakerReactions:false},{withdrawn:true},{allowArt:false},{actorId:'someone-else'},
      {performance:{id:'n',kind:'spread',action:'introduce',owner:'other',source:label,phrase:label}},
      {detail:'这是举例，'+label+'。'},{detail:label+'，请不要公开。'},
    ]) assert.ok(!exchange.has(illustrationCue(note(label,undefined,{
      penKey:cue.id,penWord:cue.word,...fields,
    }))?.id),label+JSON.stringify(fields))
  }
})

test('背景是否定句时，并列主语或宾语不能让其中一个词占据强调页',()=>{
  for (const final of [
    '没有风，草地上的蝴蝶和蜜蜂飞走了。','我没有停顿，直接举起了相机和书本。',
    '我没有迟疑，直接拿起了书本跟手里的相机。','我没有迟疑，直接拿起了书本和那一台相机。',
    '我没有迟疑，直接拿起了书本又拿出相机。',
  ]) {
    const {point,nodes}=projected(final)
    assert.equal(point.performance?.action,'introduce',final)
    assert.equal(blankDrawing(point),true,final)
    for (const node of nodes) assert.ok(!node.penKey && !node.image && !node.performance,final)
  }
})
