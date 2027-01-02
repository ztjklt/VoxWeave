import assert from 'node:assert/strict'
import test from 'node:test'
import { spreadDrawing } from '../src/pen/library.js'
import { stagePerformances } from '../src/motion/score.js'
import { layoutField } from '../src/fieldLayout.js'

const plate = (word,phrase) => ({
  id:'p', owner:'p', layout:'map', kind:'spread', action:'introduce',
  picture:'book', word, phrase, source:phrase,
})
const ink = shot => spreadDrawing(shot)?.[0]
test('An explicit activity can refine a person or place on the same published plate', () => {
  for (const [word,phrase,id] of [
    ['图书馆','图书馆里的老师在讲课。','teacher'],
    ['书店','书店里的读者正在翻阅。','study'],
    ['教室','教室里的学生正在记笔记。','notebook'],
    ['老师','老师在窗边专心阅读。','study'],
    ['老师','老师打开了教材。','book'],
    ['老师','老师正在翻译这篇文章。','languagePair'],
    ['老师','老师上台演讲。','talk'],
    ['老师','老师在桌前写文章。','writing'],
  ]) {
    const shot = Object.freeze(plate(word,phrase))
    assert.equal(ink(shot),id,phrase)
    assert.equal(shot.word,word)
    assert.equal(shot.source,phrase)
  }
})

test('Possession, recommendations, future plans and accessories supply no new action', () => {
  for (const phrase of [
    '老师的演讲。','老师介绍演讲设备。','老师准备上台演讲。','老师推荐学生阅读。',
    '老师正在研究写作技巧。','老师翻译软件的使用方法。','老师已经下班但是回来给我们讲课。',
  ]) assert.equal(ink(plate('老师',phrase)),'teacher',phrase)
  for (const [word,phrase] of [
    ['教室','教室已经空了。'],['教室','刚粉刷完教室的墙壁。'],
    ['老师','老师没开设课程。'],['老师','老师已经离开了教室。'],
    ['学生','学生只是来归还阅读卡。'],
  ]) assert.equal(ink(plate(word,phrase)),undefined,phrase)
})

test('An optional action cannot infer a subject from vetoed, stale or competing material', () => {
  const shot = plate('老师','老师正在写作。')
  for (const change of [
    {id:'other'},{private:true},{manual:true},{action:'revise'},{layout:'wide'},
    {paperQuiet:true},{paperProof:true},{image:{}},{artSlot:{}},{generated:true},
    {source:'老师下班。'},{detail:'原片需要核实。'},{formula:'x'},{role:'question'},
  ]) assert.notEqual(ink({...shot,...change}),'writing')
})

for (const mode of ['auto','talk']) {
  test(mode+' keeps the source, public noun and owner while refining the ink', () => {
    const text = '老师正在翻译这篇文章。'
    const graph = {
      engineVersion:2, theme:'ink', sceneMode:mode, narrated:true, activeId:'p', links:[],
      branches:[{id:'b', label:'片段 1', groups:[{id:'g', label:'', items:[
        {id:'p', role:'claim', text, detail:text},
      ]}]}],
    }
    stagePerformances(graph,['p'])
    const before = structuredClone(graph)
    const node = layoutField(graph,{simpleMotion:true}).byId.get('p')
    assert.equal(ink(node.performance),'languagePair')
    assert.equal(node.performance.picture,'book')
    assert.equal(node.performance.word,'老师')
    assert.equal(node.performance.owner,'p')
    assert.equal(node.label,text)
    assert.deepEqual(graph,before)
  })
}
