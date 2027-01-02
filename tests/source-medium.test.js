import test from 'node:test'
import assert from 'node:assert/strict'
import { stageView } from '../src/editorial.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { fillAccess, fillPlan } from '../src/engine/canvasFill.js'
import { appendExcerpt, transcriptRows } from '../src/corrections.js'
import { identifyTopics } from '../src/topicFlow.js'
import { layoutField } from '../src/fieldLayout.js'
import { fieldIllustrations } from '../src/fieldIllustrations.js'
import { livingDetail, pictureFor, retainedPicture } from '../src/motion/album.js'
import { illustrationCue, spreadDrawing } from '../src/pen/library.js'

const page = 'data:image/png;base64,cGFnZQ=='
const picked = 'data:image/png;base64,bWluZQ=='
const library = [{
  src:'data:image/png;base64,dGFncw==', caption:'题材相近的素材',
  tags:['花园','海岸','湿地','老街','古城','森林','山谷','实景','截图','照片','原图'],
}]
const grant = { provider:'gemini', status:{gemini:true,deepseek:true} }
const items = graph => graph.branches.flatMap(b => b.groups.flatMap(g => g.items))

// The production selectors and projection only. No fetches, mock responses,
// decoders, artwork providers or access to the presenter's records.
function run(text, { cards=[], manual=false, typed=false, clip, lookup=true, upload=true, mode='auto', shelf=[] }={}) {
  const records = typed ? [{ text }] : transcriptRows([{ recorded:true, speaker:'丙', begin:1, end:3, text }])
  const source = appendExcerpt([],{},records[0],0)
  const outline = identifyTopics(source.outline)
  const { label } = outline[0]
  if (clip) outline[0].points = [clip]
  const photos = manual ? { [label]:{ src:picked, automatic:false } } : {}
  const session = {
    ...source, outline, records, photos, id:'source', title:'分享', library:shelf,
    writer:'excerpt', theme:'ink', speech:'whisper', motionSession:true, sceneMode:mode,
    autoArt:true, allowUpload:upload, ...fillAccess({ grant, limit:2, photos:lookup }),
  }
  const shadow = createShadow(session.id)
  shadow.sync(records,[],{ restoring:true })
  const stage = stageView(session)
  const projection = projectStage(stage,shadow,{ presentationCards:cards })
  const { graph } = projection
  const plan = fillPlan({graph,session,projection,rows:shadow.rows,theme:'ink',allowDraw:true,allowPhoto:true})
  const point = items(graph)[0]
  assert.ok(point && point.text, text)
  const world = layoutField(graph,{simpleMotion:true,scenes:true})
  return {
    stage:stage.photos[label], goal:stage.artPlan?.next, point,
    node:world.byId.get(point.id), plain:fieldIllustrations(world.nodes).get(point.id),
    queue:plan.queue.map(q=>q.kind), reserved:items(plan.graph)[0]?.artSlot,
  }
}

function textOnly(text, options) {
  const {stage,goal,point,node,plain,queue,reserved} = run(text,options)
  assert.ok(node && node.label === point.text,text)
  assert.deepEqual(queue,[],text)
  for (const value of [stage,goal,point.image,point.performance,node.image,node.performance,
    node.penKey,plain,reserved]) assert.ok(!value,text)
}

const pages = [
  ['请看我拍的老街全景图。','老街全景图'],
  ['请看湿地的原图。','湿地的原图'],
  ['请看我拍的花园照片。','花园照片'],
  ['请看资料里的海岸原页。','海岸原页'],
  ['请看文档里的山谷实拍图。','山谷实拍图'],
  ['请看教学资料里的古城地图。','古城地图'],
]

test('原页已授权就显示这一页，手选图优先，缺件、未授权与同名歧义不借相似素材',()=>{
  for (const [text,title] of pages) for (const mode of ['auto','talk']) {
    const card = {id:'a',title,src:page,visibility:'auto'}
    const opts = {mode,shelf:library,cards:[card]}
    const current = run(text,opts)
    assert.ok(current.point.poster,text)
    assert.equal(current.node.image,page,text)
    assert.deepEqual(current.queue,[],text)
    assert.equal(run(text,{...opts,manual:true}).node.image,picked,text)
    for (const cards of [[],[{...card,visibility:'manual'}],[{...card,excluded:true}],
      [card,{...card,id:'b',src:picked}]]) textOnly(text,{...opts,cards})
  }
})

test('短摘录、实时与旧候选只能否决替身，不能从原句另取一个题材',()=>{
  for (const text of ['请用我拍摄的花园实景照片。','请调出课件里的花园原页。',
    '把这张花园原图保留下来。','请看我上传的那张花园图。']) {
    textOnly(text,{clip:'花园',shelf:library})
    const event = {serial:3,text:text.slice(0,-1),final:false}
    assert.equal(livingDetail(event,event),undefined,text)
    assert.equal(pictureFor(text),undefined,text)
    assert.equal(retainedPicture('花园',text,{picture:'garden',word:'花园'}),false,text)
    assert.equal(illustrationCue({id:'p',kind:'note',role:'claim',label:'花园',panel:true,w:630,detail:text}),undefined)
  }
})

test('明确要真实照片、原视频或原件时不生成替身，也不外发资料名',()=>{
  for (const text of ['请给大家放我上周拍的森林照片。','请打开我录制的火箭升空视频。',
    '请调出图书馆的原图。','请从公共图库找一张海岸照片。','请把现场列车录像放上来。',
    '我只要这座桥的照片。','请投屏这张湿地实拍照片。','把原件留着，下面介绍厨房。']) {
    textOnly(text)
    textOnly(text,{typed:true})
    assert.equal(run(text,{manual:true}).node.image,picked,text)
  }
})

test('合格的公开实景仍可查找，无搜图授权或没有具体地点则不向生图回退',()=>{
  for (const text of ['请看沿海灯塔的照片。','现在请看旧金山金门大桥的实景。']) {
    const result = run(text)
    assert.deepEqual(result.queue,['photo'])
    assert.equal(result.reserved.kind,'photo')
    assert.equal(result.point.image,undefined)
    textOnly(text,{lookup:false})
    textOnly(text,{upload:false})
  }
  assert.deepEqual(run('请看旧金山金门大桥。').queue,['photo'])
  assert.deepEqual(run('请看我拍的沿海灯塔照片。').queue,[])
})

test('摄影叙事、明确绘画及同章的独立事实保留原有选择',()=>{
  assert.equal(run('用相机拍摄森林照片。').point.performance.picture,'camera')
  assert.equal(run('我在花园拍照片。').point.performance.picture,'camera')
  const { node } = run('请画一幅花园示意图。')
  assert.equal(node.penKey || spreadDrawing(node.performance)?.[0],'garden')
  for (const text of ['请画一张教室的示意图。','请用手绘示意图说明这张湿地照片。',
    '请用水彩插图代替那张森林照片。','我要用照片作为素材画一幅森林示意图。']) {
    assert.deepEqual(run(text,{typed:true}).queue,['illustration'],text)
    assert.deepEqual(run(text,{typed:true,upload:false}).queue,[],text)
  }
  const stage = points => stageView({id:'s',title:'分享',theme:'ink',records:points.map(text=>({text})),
    sources:{片段:[0,1]},outline:[{label:'片段',topicId:'t',points}]})
  const source = '请放一张海边相片。'
  const coffee = '我端起了一杯咖啡。'
  const scene = '风机沿海岸排开。'
  assert.equal(stage([source,coffee]).photos.片段.anchor,coffee)
  assert.equal(stage([source,scene]).artPlan.next.anchor,scene)
  assert.equal(stage([source+'不公开。',coffee]).photos.片段,undefined)
})
