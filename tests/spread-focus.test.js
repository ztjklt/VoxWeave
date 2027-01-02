import assert from 'node:assert/strict'
import test from 'node:test'
import { createCanvas } from '@napi-rs/canvas'
import { layoutField } from '../src/fieldLayout.js'
import { chapterTabs } from '../src/fieldChapter.js'
import { stagePerformances } from '../src/motion/score.js'
import { measurePair } from '../src/motion/measurePair.js'
import { drawSpread, lettering as typeset } from '../src/motion/spread.js'
import { spreadDrawing } from '../src/pen/library.js'
import { sketchablePlate } from '../src/motion/plateInk.js'

function view(text, { label = '片段 3', other = false, mode = 'talk' } = {}) {
  const items = [{ id:'spot', role:'claim', text, detail:text }]
  if (other) items.unshift({ id:'start', role:'claim', text:'今天有六位新朋友参加' })
  const graph = { engineVersion:2, theme:'ink', sceneMode:mode, narrated:true,
    activeId:'spot', branches:[{id:'part', label, groups:[{id:'g',label:'',items}]}] }
  stagePerformances(graph)
  const w = layoutField(graph, {simpleMotion:true})
  return { graph, w, note:w.byId.get('spot'), branch:graph.branches[0],
    point:graph.branches[0].groups[0].items.at(-1), tab:chapterTabs(w).get('part') }
}

test('并列价目共享一个序号，任何一件物品的插图词都不能取代整个句子的标题', () => {
  for (const text of [
    '一个17块的画夹，一个26块的相机套', '一把31块的梳子，一本52块的摄影集',
    '一张36元的画纸，一张56元的照片', '一个12元的材料包，一个39元的书架',
    '一台17块的机器，一台26块的旧电脑', '一个15块的信封，一个28块的唱片架',
    '一个35块的杯子，一个19块的键盘贴',
  ]) for (const mode of ['auto','talk']) {
    const {branch, point, note, tab, graph} = view(text, {mode})
    assert.ok(measurePair(point), text)
    assert.equal(note.paired,true,text)
    assert.equal(note.label,text)
    assert.equal(point.text,text)
    assert.equal(graph.activeId,'spot')
    assert.equal(tab.number,'03')
    assert.equal(tab.head,'',text)
    assert.equal(branch.subjectTitle,undefined,text)
    stagePerformances(graph)
    assert.equal(graph.branches[0].subjectTitle,undefined)
    assert.equal(graph.branches[0].groups[0].items[0].text,text)
  }
})

test('保留讲者的完整标题，单项和追问不因并列句的保护而丢失', () => {
  const text = '一个12元的材料包，一个39元的书架'
  const { branch, point } = view(text, {label:'本月采购'})
  assert.equal(branch.label,'本月采购')
  assert.equal(point.text,text)
  assert.equal(view('大家在操场上踢足球').point.text,'大家在操场上踢足球')
  assert.equal(view('一封邮件已经发出').branch.subjectTitle,'邮件')
  assert.equal(view(text+'？').note.paired,undefined)
})

function lettering(shot,options) {
  const g = createCanvas(800,424).getContext('2d')
  const paint = g.fillText.bind(g)
  let result = ''
  g.fillText = (s,...args) => { result+=s; paint(s,...args) }
  drawSpread(g,shot,options)
  return result
}

test('自动插图只在原句中标一次重音，讲者重复说的每个字照写', () => {
  for (const text of ['我们讨论怎样提高效率','这个模型现在开始训练']) {
    const shot = view(text,{other:true}).note.performance
    assert.ok(sketchablePlate(shot),text)
    assert.equal(spreadDrawing(shot),undefined)
    const original = structuredClone(shot)
    for (const options of [{still:true},{age:3},{still:true,sharedTitle:true}]) {
      assert.equal(lettering(shot,options),text)
    }
    const twice = text+'，'+text
    assert.equal(lettering({...shot,phrase:twice,source:twice},{still:true}),twice)
    assert.deepEqual(shot,original)
  }
})

test('没有技术含义的“模型”不能自动画成神经网络', () => {
  for (const text of [
    '我用软陶捏了一个模型', '我们准备一个展览模型', '我在家自制了一个模型',
    '大家开始设计建筑模型', '今天我们讨论模型', '我先做了个模型，然后学习怎样编程',
    '模型被摆在教室里，活动结束再来训练', '我们用旧纸板搭建了模型',
  ]) {
    const {note,point} = view(text)
    assert.equal(point.text,text)
    assert.notEqual(note.performance?.picture,'neural',text)
    assert.notEqual(point.performance?.picture,'neural',text)
  }
  for (const text of ['这个模型现在开始训练','我想训练这个模型']) {
    const {note,point} = view(text)
    assert.equal(point.text,text)
    assert.equal(note.performance?.picture,'neural',text)
  }
})

test('一句里有表情也不重复贴标题，插图保留，表情在正文上方', () => {
  const text = '我准备给机器人加上轮子'
  const plain = view(text,{other:true}).note.performance
  const face = {...plain, feeling:{mood:'joy',word:'开心'}}
  assert.ok(sketchablePlate(face))
  assert.equal(lettering(face,{still:true}),text)
  assert.equal(lettering(face,{age:3}),text)
  function pixels(shot) {
    const g = createCanvas(800,424).getContext('2d')
    drawSpread(g,shot,{still:true})
    const x = shot.artSide === 'left' ? 464 : 41
    const span = (y,h) => Array.from(g.getImageData(x,y,299,h).data)
      .reduce((n,b,i) => n + Number(i%4 === 3 && b>100),0)
    return [span(14,108),span(178,188)]
  }
  const [portrait,words] = pixels(face)
  assert.ok(portrait > 520 && words > 600)
})

test('句中动词的结果补语不单独换行，也不把停顿后的“好了”强拉回上一句', () => {
  const g = createCanvas(800,424).getContext('2d')
  for (const [text,word] of [
    ['今天我装好了插件，太开心了','插件'], ['我写完了报告，想休息一会儿','报告'],
    ['我们已经画完了大树','大树'], ['我看懂了使用说明','使用说明'],
    ['大家站好了队伍再出发','队伍'], ['嗯，好了，出发吧','出发'],
  ]) for (const width of [264,281,299]) {
    const rows = typeset(g,text,word,width,225,48,true)
    const lines = rows.map(r=>r.letters.map(c=>c.ch).join(''))
    assert.equal(lines.join(''),text)
    assert.ok(rows.every(r=>r.width<=width+.1))
    for(let i=1;i<lines.length;i++) {
      if (!/[，。！]$/u.test(lines[i-1])) assert.doesNotMatch(lines[i],/^(?:[好完懂]了|了)/u,lines.join('/'))
    }
  }
})
