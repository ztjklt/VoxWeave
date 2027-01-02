import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stagePerformances } from '../src/motion/score.js'
import { layoutField } from '../src/fieldLayout.js'
import { illustrationCue, spreadDrawing } from '../src/pen/library.js'
import { sketchablePlate } from '../src/motion/plateInk.js'
import { fieldIllustrations, plainHeadings } from '../src/fieldIllustrations.js'

function direct(text,fields={}) {
  return illustrationCue({ id:'p', text, label:text, kind:'note', panel:true, w:632, role:'claim', ...fields })?.id
}
function selected(text,sceneMode,fields={},reactions=true) {
  const p = { id:'p', text, role:'claim', ...fields }
  const graph = { id:'g', theme:'ink', sceneMode, engineVersion:2, narrated:true, reactions,
    title:'', activeId:'p', links:[], branches:[{
      id:'b', label:'片段 1', groups:[{ id:'g1', label:'', items:[p] }],
    }] }
  stagePerformances(graph,['p'])
  const before = structuredClone(graph)
  const world = layoutField(graph,{simpleMotion:true,scenes:true})
  assert.deepEqual(graph,before)
  const node = world.byId.get('p')
  if (node?.penKey) {
    assert.equal(node.label,text)
    assert.ok(node.penWord && text.includes(node.penWord))
    assert.equal(illustrationCue(node)?.id,node.penKey)
    return node.penKey
  }
  if (node?.performance?.owner) assert.equal(node.performance.owner,'p')
  if (node?.image) return 'image'
  if (node?.artSlot) return 'slot'
  const plate = sketchablePlate(node?.performance) && spreadDrawing(node.performance)
  if (plate) return plate[0]
  return fieldIllustrations(world.nodes,plainHeadings(world)).get('p')?.kind
}

// The initial 30 cases found only 11 matching all three routes. Four
// objects did not have their own drawing. Two longer location clauses
// already gave a correct final plate despite a different direct cue.
// The first 24 below, a second set and the handoff variants check the
// existing eligible targets. No new object is added to the catalog.
const handled = [
  ['我拿起老师的吉他。','guitar'],
  ['我接过老师的麦克风。','microphone'],
  ['我们举起老师的相机。','camera'],
  ['我拿起朋友的耳机。','headphones'],
  ['我把吉他递给老师。','guitar'],
  ['我把相机递给老师。','camera'],
  ['我把耳机递给老师。','headphones'],
  ['我把钥匙交给老师。','key','keyLoopPass'],
  ['老师把他的相机递给我。','camera'],
  ['老师把我的吉他递给同学。','guitar'],
  ['她拿起主持人的麦克风。','microphone'],
  ['他接过摄影师的相机。','camera'],
  ['我拿起教室里的吉他。','guitar'],
  ['我拿起会议室里的耳机。','headphones'],
  ['我从书架上拿起相机。','camera'],
  ['我戴上同事的耳机。','headphones'],
  ['我握着老师的卷尺。','measureCoil'],
  ['老师打开学生的笔记本电脑。','laptop'],
  ['爸爸手里拿着一把吉他。','guitar'],
  ['老师手里拿着他的耳机。','headphones'],
  ['我背起老师的书包。','backpack'],
  ['我把钥匙递给摄影师。','key','keyLoopPass'],
  ['她把小提琴递给老师。','violin'],
  ['她拿起自己的相机。','camera'],
  ['她把录音话筒递给主持人。','microphone'],
  ['昨天他把老师的电脑还给班主任。','laptop'],
  ['我们接过志愿者的打蛋器。','wireWhisk'],
  ['早上老师拿起摄影师的手机。','phone'],
  ['主持人把三脚架交给摄影师。','cameraStand'],
  ['我把话筒传给志愿者。','microphone'],
  ['爸爸把麦克风递给主持人。','microphone'],
  ['我接过老师的水彩盒。','paintBox'],
  ['我们拿出讲师的翻页笔。','slideRemote'],
  ['他举起摄影师手里的耳机。','headphones'],
  ['老师把地球仪递给我。','globe'],
  ['我拿出老师的三角尺。','draftingSet'],
  ['班主任把鼠标递给他。','mouse'],
  ['我拿起朋友手里的指南针。','compass'],
  ['我把实习生的键盘传给老师。','keyboard'],
  ['孩子们举起教练的飞盘。','flyingDisc'],
  ['我把望远镜还给老师。','telescopeSearch'],
  ['她戴上哥哥的耳机。','headphones'],
  ['他把老师的滑板递给同事。','boardKick'],
  ['主持人拿起自己的麦克风。','microphone'],
  ['老师捧着他的显微镜。','microscope'],
  ['我们从老师手里接过话筒。','microphone'],
  ['她抱着班主任的书包。','backpack'],
  ['他拿起班主任的地球仪。','globe'],
  ['她接过老师递来的麦克风。','microphone'],
  ['我从摄影师手里接过了吉他。','guitar'],
  ['我们把老师的手机还给老师。','phone'],
  ['老师递给我他的相机。','camera'],
  ['我拿起了老师的一把卷尺。','measureCoil'],
  ['爸爸举起老师的优盘。','swivelDrive'],
  ['宝宝接过了妈妈的牙刷。','bristleBrush'],
  ['她拿起自己的小提琴。','violin'],
  ['我把钢卷尺递给邻居。','measureCoil'],
  ['同事把这把锤子递给老师。','clawHammer'],
  ['讲师拿起同事的手持摄像机。','videoCamcorder'],
  ['老师把吉他递给你。','guitar'],
  ['她把手里的吉他递给老师。','guitar'],
  ['我把手里的耳机交给老师。','headphones'],
]
const framed = [
  ['图书馆里老师举起自己的相机。','camera'],
  ['我在会议室里接过老师的相机。','camera'],
]

test('手持、接过和交还物件时，已有明确实物的选择优先于持有人和接收人',()=>{
  // In a handoff, test both the object on its own and the exact drawing
  // of that object changing hands. A drawing of the recipient fails both.
  for (const [text,id,gesture] of handled) {
    assert.equal(direct(text),gesture || id,text)
    if (gesture) assert.equal(direct(text,{reactions:false}),id,text)
  }
  for (const [text,id,gesture] of [...handled,...framed]) {
    for (const mode of ['auto','talk']) {
      assert.equal(selected(text,mode),gesture || id,text)
      if (gesture) assert.equal(selected(text,mode,{},false),id,text)
    }
  }
})

// Each control names the specific misleading reading to reject. An
// unrelated eligible word may remain, for instance a browser on a page.
const controls = [
  ['我打开老师的相机权限。','camera'],
  ['我举起老师的吉他模型。','guitar'],
  ['我接过老师的相机说明书。','camera'],
  ['她拿出同学的耳机盒。','headphones'],
  ['她拿出老师的吉他谱。','guitar'],
  ['她戴上老师的耳机图案胸针。','headphones'],
  ['我把相机这个词递给老师。','camera'],
  ['我把“相机”这个按钮交给老师。','camera'],
  ['我们的产品名叫相机。','camera'],
  ['他把老师比作相机。','camera'],
  ['她简直是会说话的相机。','camera'],
  ['他用隐喻说老师拿起了吉他。','guitar'],
  ['他没有拿起老师的吉他。','guitar'],
  ['我不想接过老师的麦克风。','microphone'],
  ['我们计划拿起老师的吉他。','guitar'],
  ['我想接过老师的麦克风。','microphone'],
  ['我准备打开老师的相机。','camera'],
  ['我在游戏里拿起老师的吉他。','guitar'],
  ['我在软件里打开老师的相机。','camera'],
  ['我的新产品叫吉他。','guitar'],
  ['她打开老师的相机设置。','camera'],
  ['我把耳机的权限交给老师。','headphones'],
  ['我把游戏里的吉他交给老师。','guitar'],
  ['我拿起老师的吉他照片。','guitar'],
  ['原件保留，老师拿着相机。','camera'],
  ['我给老师的相机充电，要保留原图。','camera'],
  ['我看的是《老师的吉他》。','guitar'],
  ['老师拿着吉他吗？','guitar'],
  ['这款产品名叫相机。','camera'],
  ['我们的项目名为吉他。','guitar'],
  ['实验室的系列名称是耳机。','headphones'],
  ['产品名字是飞盘。','flyingDisc'],
  ['新版的服务名叫卷尺。','measureCoil'],
  ['新应用的名字是电脑。','laptop'],
  ['应用名叫键盘。','keyboard'],
  ['他们的软件名叫话筒。','microphone'],
  ['他们给这个产品取名手机。','phone'],
  ['新版本名叫电脑。','laptop'],
  ['这款产品叫作鼠标。','mouse'],
  ['品牌名叫智能手表。','wristDisplay'],
  ['新工具名叫相机。','camera'],
  ['插件名叫望远镜。','telescopeSearch'],
  ['这个项目的代号是画笔。','art'],
  ['老师的网名是相机。','camera'],
  ['他简直是一本会走路的百科全书。','book'],
  ['她简直就是一台相机。','camera'],
  ['他简直是一台电脑。','laptop'],
  ['你简直就是会说话的电脑。','laptop'],
  ['他是我们办公室里的活地图。','map'],
  ['他的记忆就像一台相机。','camera'],
  ['老师把合作比喻成一架望远镜。','telescopeSearch'],
  ['我想拿起老师的耳机。','headphones'],
  ['我打算接过老师的麦克风。','microphone'],
  ['他计划把小提琴递给老师。','violin'],
  ['我在游戏里把键盘交给老师。','keyboard'],
  ['我在游戏里举起老师的耳机。','headphones'],
  ['我接过的是老师的相机模型。','camera'],
  ['照片里他把吉他递给老师。','guitar'],
  ['他说“我把相机交给老师”。','camera'],
  ['标题是他拿起老师的吉他。','guitar'],
  ['他说我拿起老师的相机。','camera'],
  ['我计划把老师的相机递给他。','camera'],
  ['他想拿起老师的吉他。','guitar'],
  ['她想戴上老师的耳机。','headphones'],
  ['她把老师的信任交给他。','trust'],
  ['我把老师的理念交给大家。','idea'],
  ['我把老师的麦克风权限交给她。','microphone'],
  ['产品名改成相机。','camera'],
]
test('产品名、比喻、软件控制、否定和转述不升级成手里的实物',()=>{
  for (const [text,id] of controls) {
    assert.notEqual(direct(text),id,text)
    for (const mode of ['auto','talk']) assert.notEqual(selected(text,mode),id,text)
  }
})

test('手工镜头、原件、权限与审核标记优先于物主和交接语法',()=>{
  const text = '我拿起老师的吉他。'
  const shot = {id:'p',owner:'p',source:text,phrase:text,kind:'spread',action:'introduce',
    picture:'teacher',word:'老师'}
  for (const patch of [{manual:true},{cover:true},{owner:'a'},{source:'旧稿'},{live:true},
    {action:'revise'},{paperSober:true},{image:{id:'real'}}])
    assert.notEqual(direct(text,{performance:{...shot,...patch}}),'guitar')
  for (const fields of [{allowArt:false},{private:true},{withdrawn:true},{partial:true},{public:false},
    {speakerReview:true},{detail:'原件保留，'+text},{image:{id:'photo'}},{artSlot:{state:'pending'}}]) {
    assert.equal(direct(text,fields),undefined)
    for (const mode of ['auto','talk']) {
      const value = selected(text,mode,fields)
      assert.equal(value,fields.image?'image':fields.artSlot?'slot':undefined)
    }
  }
  for (const fields of [{actorId:'x'},{replyTo:'x'},{paperQuiet:true},{role:'example'},{manual:true}])
    assert.notEqual(direct(text,fields),'guitar')
})

test('交给别人的是工作还是实物，动词别名不把任务画成器材',()=>{
  for (const [text,id] of [
    ['老师把录音设备交给我。','microphone'],
    ['老师把足球交给我。','football'],
    ['老师把篮球交给我。','basketball'],
    ['老师把小提琴交给我。','violin'],
    ['我把打印机交给老师。','printer'],
    ['我把打蛋器交给老师。','wireWhisk'],
    ['我们把摄影三脚架交给摄影师。','cameraStand'],
    ['我把翻页笔交给老师。','slideRemote'],
  ]) {
    assert.equal(direct(text),id,text)
    for (const mode of ['auto','talk']) assert.equal(selected(text,mode),id,text)
  }
  for (const [text,id] of [
    ['老师把拉小提琴交给我。','violin'],
    ['老师把打篮球交给我。','basketball'],
    ['老师把弹琵琶交给他。','lute'],
    ['老师把踢足球交给他。','football'],
    ['老师把摄影交给我。','camera'],
    ['老师把键盘输入交给我。','keyboard'],
    ['老师把打字交给我。','keyboard'],
    ['老师把扫描纸质文件交给我。','flatScanner'],
    ['老师把拍照交给我。','camera'],
    ['老师把翻书交给他。','book'],
    ['老师把比喻的句子交给我。','book'],
    ['我把摄影交给同事。','camera'],
    ['我把拍照交给朋友。','camera'],
    ['大家把打篮球交给队友。','basketball'],
    ['我把弹琵琶交给朋友。','lute'],
    ['我把考试的准备工作交给同学。','examDesk'],
    ['我们把录音交给他。','microphone'],
    ['我把打印交给他。','printing'],
    ['我把耳机的使用权限交给他。','key'],
    ['我把吉他弹唱交给他。','guitar'],
    ['她把演奏小提琴交给老师。','violin'],
  ]) {
    assert.notEqual(direct(text),id,text)
    for (const mode of ['auto','talk']) {
      const value=selected(text,mode)
      assert.notEqual(value,id,text)
      assert.ok(!['mic','lock'].includes(value),text)
    }
  }
})

test('权限和名字附近的真实动作仍有自己的读法',()=>{
  for (const [text,id] of [['这是老师的相机。','camera'],['我站在老师的相机旁边。','camera'],
    ['我检查完相机的权限，接着拿起相机。','camera'],['我的同学拿起手机。','phone']])
    for (const mode of ['auto','talk']) assert.equal(selected(text,mode),id,text)
})
