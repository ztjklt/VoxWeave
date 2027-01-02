import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { spreadDrawing, illustrationCue } from '../src/pen/library.js'
import { fieldIllustrations } from '../src/fieldIllustrations.js'
import { paintPerformance } from '../src/motion/painting.js'
import { plainVerse } from '../src/motion/spread.js'

function project(text, next) {
  const stream = streamProjector('whisper-speakers')
  const first = stream.advance({final:text, speaker:1, at:0, to:3, time:3400})
  return next ? stream.advance({final:next, speaker:1, at:4, to:6, time:6400}).graph : first.graph
}

function show(graph, simpleMotion = true) {
  const before = structuredClone(graph)
  const world = layoutField(stabilizeField(graph), {simpleMotion})
  assert.deepEqual(graph, before)
  return world.byId.get(graph.activeId)
}

const rowOf = g => g.branches[0].groups[0].items[0]
const box = ({id,owner,x,y,w,h}) => ({id,owner,x,y,w,h})
const examples = [
  ['一只刺猬趴在花园里。','刺猬','花园'],
  ['图书馆里摆着一架竖琴。','竖琴','图书馆'],
  ['我把一件旗袍挂在书架上。','旗袍','书架'],
  ['餐厅里放着一枚陀螺。','陀螺','餐厅'],
]

test('只选到处所的自动场景让出画面，整句保留，强调有量词界定的原词', () => {
  for (const [text, object, place] of examples) {
    const graph = project(text)
    const row = rowOf(graph)
    assert.equal(row.performance.word, place)
    const note = show(graph)
    const shot = note.performance
    assert.equal(shot.picture, 'verse', text)
    assert.ok(plainVerse(shot))
    assert.equal(shot.variant,'emphasis')
    assert.deepEqual([shot.word,shot.accent,shot.label],[object,object,object])
    assert.deepEqual([shot.phrase,shot.source,note.label],[row.text,row.text,row.text])
    assert.equal(shot.owner,note.id)
    assert.equal(spreadDrawing(shot),undefined)
    assert.equal(illustrationCue(note),undefined)
    assert.equal(fieldIllustrations([note]).size,0)
    assert.equal(show(graph,false).performance.word,place)
    assert.deepEqual(box(note),box(show(JSON.parse(JSON.stringify(graph)))))
  }
})

test('已有主体图、相邻改口、跨句风险和无法确认的物件都不强制重读', () => {
  assert.equal(show(project('一只甲虫趴在花园里。')).penKey,'insect')
  assert.equal(show(project('厨房里摆着一台烤箱。')).penKey,'oven')
  for (const text of [
    '框架上摆着一架竖琴。','一件物品放在书架上。','屏幕上摆着一架竖琴。','小说里摆着一架竖琴。','一架竖琴放在键盘上。','书本里放着一件旗袍。',
    '一件东西放在书架上。','一件事情放在书架上。','一把什么放在书架上。','小说里有一只孔雀。','书本里有一只刺猬。','一只孔雀站在屏幕上。','一只刺猬趴在键盘上。',
    '一件坏事在花园里。','一只刺猬趴在书本上。','一只刺猬和一只孔雀站在花园里。','花园里站着一个人。','花园里有个东西。','花园里空无一物。',
    '我想把一架竖琴放在图书馆里。','请把一架竖琴放在图书馆里。','要不要把一架竖琴放在图书馆里？',
    '据说一只刺猬趴在花园里。','假如有一只刺猬趴在花园里。','一只刺猬没有趴在花园里。',
    '不是一只刺猬，是一只刺猬玩偶。','图书馆里摆着一架竖琴的模型。','一只刺猬趴在花园里。上一句不算。',
  ]) assert.notEqual(show(project(text))?.performance?.variant,'emphasis',text)
  const text = examples[0][0]
  assert.equal(show(project(text,'刚才说错了，撤回。')).performance.word,'花园')
  assert.equal(project(text,'上一句撤回。').branches.length,0)
})

test('保留题图、指派、补图与来源，隐藏或缩写的句子不得取得新重音', () => {
  const text = examples[0][0]
  for (const more of [
    {image:'local', manualPhoto:true}, {image:'provided'}, {artSlot:{state:'pending'}},
    {artSlot:{state:'empty'}}, {image:'paid',credit:'author',generated:true}, {manual:true},
    {image:'/art/ink-music.webp',autoPhoto:true}, {approved:true}, {credit:'author'}, {locked:true},
    {private:true}, {draft:true}, {withdrawn:true}, {final:false}, {speakerReview:true}, {source:'source'},
    {penKey:'other'}, {holdPenSubject:true}, {detail:undefined}, {detail:'他说，'+text}, {detail:text+'不对。'},
  ]) {
    const graph = project(text)
    Object.assign(rowOf(graph), more)
    const note = show(graph)
    assert.notEqual(note?.performance?.variant,'emphasis',JSON.stringify(more))
    if (more.artSlot) assert.deepEqual(note.artSlot,more.artSlot)
    if (more.image && !more.autoPhoto) assert.equal(note.image,more.image)
  }
  for (const more of [{cover:true},{manual:true},{live:true},{owner:'other'},{id:'elsewhere'},{credit:'signed'},
    {action:'revise'},{picture:'engine'},{picture:'custom'},{items:undefined},{accent:'别的'},{source:'别的'},{phrase:'别的'},{items:[{label:'已指派'}]}]) {
    const graph=project(text)
    Object.assign(rowOf(graph).performance,more)
    assert.notEqual(show(graph)?.performance?.variant,'emphasis',JSON.stringify(more))
  }
})

test('从第一帧起整句可见，只改变主体的墨色，静止帧一致', () => {
  const ctx = createCanvas(800,424).getContext('2d')
  const put = ctx.fillText.bind(ctx)
  const drawn = []
  ctx.fillText = (s,...args) => { drawn.push([s,ctx.fillStyle]); put(s,...args) }
  for (const [text,word] of examples) {
    const shot = show(project(text)).performance
    const read = (time,still) => {
      drawn.length = 0
      paintPerformance(ctx,shot,{time,age:time,pictureTime:time,still})
      assert.equal(drawn.map(([ch])=>ch).join(''),shot.phrase)
      return drawn.slice()
    }
    const start = read(0,false), end = read(1,false)
    const changed = end.filter(([,color],i)=>color!==start[i][1])
    assert.equal(changed.map(([ch])=>ch).join(''),word)
    assert.deepEqual(read(0,true),end)
  }
})
