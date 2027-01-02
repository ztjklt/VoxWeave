import assert from 'node:assert/strict'
import test from 'node:test'
import { stagePerformances } from '../src/motion/score.js'
import { livingDetail } from '../src/motion/album.js'

function project(text, extra = {}, direction, mode = 'auto') {
  const item = { id:'p', role:'claim', text, detail:text, ...extra }
  const graph = { engineVersion:2, narrated:true, theme:'ink', sceneMode:mode, activeId:'p',
    branches:[{ id:'b', label:'片段 1', groups:[{ id:'g', label:'', items:[item] }] }] }
  stagePerformances(graph, ['p'], direction && new Map([['p', direction]]))
  return graph.branches[0].groups[0].items[0].performance
}

const segments = typeof Intl.Segmenter === 'function' &&
  new Intl.Segmenter('zh-CN', { granularity:'word' })
const canCheck = segments && typeof segments.segment('中文').containing === 'function'

test('only an intact supplied object can win an otherwise neutral tie', () => {
  for (const mode of ['auto','talk']) {
    for (const [text, original, object] of [
      ['体育馆发了新的运动鞋。','体育','运动鞋'],
      ['音乐厅摆出了唱片。','音乐','唱片'],
      ['阅读室提供午餐。','阅读','午餐'],
      ['健身房安装了显示器。','健身','显示器'],
      ['健身课从一组俯卧撑开始。','健身','俯卧撑'],
    ]) {
      const shot = project(text, {}, undefined, mode)
      assert.equal(shot?.word,canCheck ? object : original,text)
      assert.equal(shot.phrase,text)
    }
  }
})

test('an overlapping noun needs a confirmed boundary on both sides', () => {
  const text = '为客人摆上全套餐具。'
  const parts = canCheck && segments.segment(text)
  const split = parts && parts.containing(text.indexOf('套')).segment === '全套' &&
    parts.containing(text.indexOf('餐')).segment === '餐具'
  assert.equal(project(text)?.word,split ? '餐具' : '套餐')
  for (const line of ['这个套餐具备退订条件。','升级套餐具有额外优惠。','全套餐具价格不变。','这套餐具卖三十元。'])
    assert.notEqual(project(line)?.word,'餐具',line)
})

test('a suffix, competing topic, price, contrast or comparison keeps its scope', () => {
  for (const [text, object] of [
    ['体育馆发了新运动鞋带。','运动鞋'],
    ['体育馆发了新的运动鞋配件。','运动鞋'],
    ['旅行团有便当也有米饭。','便当'],
    ['旅行团提供便当要多付五元。','便当'],
    ['旅行团先发了便当，但后来叫停。','便当'],
    ['旅行团比便当更贵。','便当'],
    ['相反旅行团有便当吃。','便当'],
    ['体育馆没有发运动鞋。','运动鞋'],
  ]) assert.notEqual(project(text)?.word,object,text)
  assert.equal(project('健身馆展示了相机。')?.word,'相机')
  assert.equal(project('旅行社展示了一台录音笔。')?.word,'录音笔')
})

test('partial sources, previous artwork and explicit direction are never tie breakers', () => {
  const text = '体育馆发了新的运动鞋。'
  for (const extra of [
    {detail:text+'收费另计。'}, {artSlot:{state:'waiting'}}, {image:{id:'a'},autoPhoto:true},
    {private:true}, {allowArt:false}, {role:'question'}, {withdrawn:true}, {partial:true},
  ]) assert.notEqual(project(text,extra)?.word,'运动鞋')
  assert.equal(project(text,{}, {picture:'sport',word:'体育',layout:'map'})?.word,'体育')
  const live = {serial:1,text,final:false}
  assert.equal(livingDetail(live,live)?.word,'体育')
})
