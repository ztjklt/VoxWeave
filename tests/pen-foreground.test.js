import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stagePerformances } from '../src/motion/score.js'
import { layoutField } from '../src/fieldLayout.js'
import { illustrationCue, spreadDrawing } from '../src/pen/library.js'

const direct = (label, fields, recent) => illustrationCue({
  id:'p', text:label, label, role:'claim', kind:'note', panel:true, w:640, ...fields,
},recent)
function project(text, sceneMode='auto', fields={}, prior=[]) {
  const items = [...prior.map((line,i) => ({ id:'a'+i, role:'claim', text:line })),
    { id:'p', role:'claim', text, ...fields }]
  const graph = { id:'g', theme:'ink', sceneMode, engineVersion:2, activeId:'p',
    narrated:true, reactions:true, title:'', links:[],
    branches:[{ id:'b', label:'片段 1', groups:[{ id:'group', label:'', items }] }] }
  stagePerformances(graph,items.map(item=>item.id))
  const before = structuredClone(graph)
  const shown = layoutField(graph,{simpleMotion:true,scenes:true}).byId.get('p')
  assert.deepEqual(graph,before,text)
  if (shown?.penKey) {
    assert.equal(shown.label,text)
    assert.ok(shown.penWord && text.includes(shown.penWord))
    assert.equal(illustrationCue(shown)?.id,shown.penKey)
  }
  if (shown?.performance?.owner) assert.equal(shown.performance.owner,'p')
  return shown?.penKey ?? spreadDrawing(shown?.performance)?.[0] ?? null
}

const subjects = [
  ['课前老师发给学生鼠标。','mouse'],
  ['开会前我们给大家发了地图。','map'],
  ['演讲结束后主持人递来了纸巾盒。','tissuePull'],
  ['讲课时我给同学们分发了指南针。','compass'],
  ['午餐前她拿出了智能手表。','wristDisplay'],
  ['排练后老师捧着打蛋器。','wireWhisk'],
  ['授课前我带来了卷尺。','measureCoil'],
  ['上课时老师取出磁铁。','magnet'],
  ['周末我们到动物园看企鹅。','penguin'],
  ['她去美术馆看油画。','easel'],
  ['我们在森林里看到了一只狐狸。','fox'],
  ['我们去野生动物园看骆驼。','camel'],
  ['她在图书馆里拿出了优盘。','swivelDrive'],
  ['我们去博物馆看琵琶。','lute'],
  ['我在花园看蝴蝶。','swallowtail'],
  ['在阅览室里我捧着相册。','photoAlbum'],
  ['老师手里拿着一支翻页笔。','slideRemote'],
  ['主持人举起了锤子。','clawHammer'],
  ['班主任抱着一个地球仪。','globe'],
  ['讲师手上拿着磁铁。','magnet'],
  ['老师给我们递来画笔。','art'],
  ['学生们收到了书本。','book'],
]
test('时点、场所和授受者不抢走句末明确指称的物件',()=>{
  for (const [text,id] of subjects) {
    assert.equal(direct(text)?.id,id,text)
    for (const mode of ['auto','talk']) assert.equal(project(text,mode),id,text)
  }
})

const controls = [
  ['我的路由器不用展示。',null],
  ['投影仪不需要关机吗？',null],
  ['不需要关掉摄像机。',null],
  ['摄像机不需要授权。',null],
  ['投影仪并非不用关机。',null],
  ['《投影仪不用关机》。',null],
  ['扫描仪不用关闭，请看现场照片。',null],
  ['投影仪不用关机，电费30元。',null],
  ['扫描仪不必关掉，先别上屏。',null],
  ['如果投影仪不用关机。',null],
  ['开会前我们还没发地图。',null],
  ['撤回开会前我们发了地图。',null],
  ['老师没有递来画笔。',null],
  ['去美术馆看油画吗。',null],
  ['我去美术馆看油画的价格是80元。',null],
  ['老师取消发放卷尺。',null],
  ['老师给学生发了鼠标垫。','!mouse'],
  ['开会前她拿出了企鹅玩偶。','!penguin'],
  ['我去动物园看展览。','zoo'],
  ['企鹅站在动物园门口。','penguin'],
  ['班主任刚下课。','teacher'],
  ['我们去博物馆看琵琶的模型图。','!lute'],
  ['学生们在图书馆里专心读书。','study'],
  ['给老师发放学习资料。','!study'],
  ['我在花园看蝴蝶比观察星星更难。',null],
  ['开会前我们可能给大家发地图。',null],
  ['那些图书馆里藏着很多书。','library'],
  ['我去美术馆看油画以后再给你消息。',null],
]
test('问句、证物、否定、数量、配件、分句和反向叙述守住各自的边界',()=>{
  for (const [text,expected] of controls) for (const mode of ['auto','talk']) {
    const seen = project(text,mode)
    if (expected?.startsWith('!')) assert.notEqual(seen,expected.slice(1),text)
    else assert.equal(seen,expected,text)
  }
})

// The device itself could be useful, but the full statement denies an action.
// Reordering the foreground cannot grant permission to bypass that veto.
test('设备操作的否定句继续服从已有发布判断',()=>{
  for (const text of [
    '投影仪不需要关机。',
    '这台摄像机不用关闭。',
    '扫描仪不必关掉。',
    '碎纸机不需要重启。',
    '路由器不用重启。',
    '这台打印机不必关闭。',
  ]) {
    assert.equal(direct(text),undefined,text)
    for (const mode of ['auto','talk']) assert.equal(project(text,mode),null,text)
  }
})

test('非本人镜头、旧原句、用户资料和保留的位置不取得新主体',()=>{
  const text = '开会前我们给大家发了地图。'
  const shot = { id:'p', owner:'p', kind:'spread', picture:'verse', action:'introduce',
    source:text, phrase:text }
  assert.equal(direct(text,{performance:shot})?.id,'map')
  for (const patch of [{owner:'a'}, {id:'q'}, {source:'旧的公开句。'}, {phrase:'别的句子。'},
    {live:true}, {manual:true}, {cover:true}, {action:'revise'}, {paperSober:true},
    {private:true}, {artSlot:{state:'pending'}}, {image:{id:'original'}}]) {
    assert.notEqual(direct(text,{performance:{...shot,...patch}})?.id,'map')
  }
  for (const fields of [{private:true}, {withdrawn:true}, {partial:true}, {allowArt:false},
    {hidden:true}, {final:false}, {public:false}, {image:{id:'original'}}, {artSlot:{state:'pending'}}]) {
    assert.equal(direct(text,fields),undefined)
    assert.equal(project(text,'talk',fields),null)
  }
  for (const fields of [{actorId:'a'}, {sceneLabel:'步骤'}, {visualLabel:'引言'}, {replyTo:'a'},
    {role:'observation'}, {role:'example'}, {paperQuiet:true}, {detail:'开会前我们给大家发了地图册。'}]) {
    assert.notEqual(direct(text,fields)?.id,'map')
  }
})

test('引入其他句子不能绕过严肃语境、原片要求、复用限制和不完整的时间限定',()=>{
  const text = '开会前我们给大家发了地图。'
  assert.equal(direct(text,{},new Set(['map'])),undefined)
  for (const mode of ['auto','talk']) {
    assert.equal(project(text,mode,{},['接下来是一组现场照片。']),null)
    assert.notEqual(project(text,mode,{},['上周我们报告了火灾隐患。']),'map')
    assert.equal(project(text,mode,{},['她刚收到地图。']),null)
    assert.notEqual(project('三周前老师拿出了锤子。',mode),'clawHammer')
    assert.notEqual(project('谁来上课前我们给大家发了地图。',mode),'map')
  }
})
