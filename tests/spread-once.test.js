import assert from 'node:assert/strict'
import test from 'node:test'
import { createCanvas } from '@napi-rs/canvas'
import { layoutField } from '../src/fieldLayout.js'
import { spreadDrawing } from '../src/pen/library.js'
import { stagePerformances } from '../src/motion/score.js'
import { drawSpread } from '../src/motion/spread.js'

function scene(text) {
  const item = { id:'spot', role:'claim', text, detail:text }
  const graph = { engineVersion:2, theme:'ink', sceneMode:'talk', narrated:true,
    activeId:item.id, branches:[{id:'part', label:'片段 2', groups:[{id:'g', label:'',items:[item]}]}] }
  stagePerformances(graph)
  return layoutField(graph,{ simpleMotion:true }).byId.get(item.id).performance
}
function written(shot, settings) {
  const context = createCanvas(800,424).getContext('2d')
  let output = ''
  const draw = context.fillText.bind(context)
  context.fillText = (text,...args) => { output += text; draw(text,...args) }
  drawSpread(context, shot, settings)
  return output
}

test('手绘图旁用原句中的词落笔，保留说话本身的重复', () => {
  for (const text of ['排练前先练瑜伽','一艘帆船驶入码头','我们把邮件放进信箱','我用电脑写东西']) {
    const shot = scene(text)
    assert(spreadDrawing(shot), text)
    const before = structuredClone(shot)
    for(const options of [{still:true},{age:3},{still:true,sharedTitle:true}]) {
      assert.equal(written(shot,options),text)
    }
    assert.deepEqual(shot,before)
    const twice = {...shot,phrase:text+'，'+text,source:text+'，'+text}
    assert.equal(written(twice,{still:true}),twice.phrase)
  }
})
