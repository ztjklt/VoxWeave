import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { stabilizeField, layoutField } from '../src/fieldLayout.js'
import { motionFocus, soloName } from '../src/motionScore.js'
import { plates } from '../src/inkArt.js'
import { matchPhotos } from '../src/editorial.js'
import { namingOnly } from '../src/namingOrigin.js'

function published(text) {
  const p = streamProjector('whisper-speakers')
  return p.advance({ time: 4400, at: 0, to: 4.4, final: text, speaker: 1 }).graph
}
function layout(graph, extra = {}, simpleMotion = true) {
  const copy = structuredClone(graph)
  Object.assign(copy.branches[0].groups[0].items[0], extra)
  const world = layoutField(stabilizeField(copy), { simpleMotion })
  return { world, node: world.byId.get(world.activeId), name: motionFocus(world)?.naming }
}

test('词义与图库标签重合时，跟随镜头仍写出刚介绍的名字', () => {
  for (const [sentence, term] of [
    ['这门课的名字是机器学习。', '机器学习'],
    ['这幅画的名字是夜市。', '夜市'],
    ['这个组织的名字是银行。', '银行'],
    ['我们给这种方法想了个名字，叫人工智能。', '人工智能'],
    ['这个术语叫神经网络。', '神经网络'],
  ]) {
    const graph = published(sentence)
    const point = graph.branches[0].groups[0].items[0]
    assert.equal(point.dictatedName, true, sentence)
    assert.equal(point.image, undefined, sentence)
    for (const extra of [{}, { autoPhoto: true, image: plates.ai }]) {
      const { world, node, name } = layout(graph, extra)
      assert.equal(node.image, undefined)
      assert.equal(node.penKey, undefined)
      assert.equal(name?.label, term, sentence)
      assert.equal(name?.heard, true)
      assert.ok(soloName(world))
    }
  }
})

test('资料、生成结果、指定图片和预留位置仍有各自的所有权', () => {
  const graph = published('这门课的名字是机器学习。')
  for (const simple of [false, true]) for (const extra of [
    { image: plates.ai, autoPhoto: false },
    { image: 'mock:import', autoPhoto: true },
    { image: 'mock:generated', generated: true },
    { artSlot: { state: 'empty' } },
  ]) {
    const { node, name } = layout(graph, extra, simple)
    assert.equal(node.image, extra.image)
    assert.deepEqual(node.artSlot, extra.artSlot)
    assert.equal(name, undefined)
  }
})

test('叫人做事和下单仍是动作，新名称不消耗后一个真实地点的图库图', () => {
  for (const s of ['她叫同事把手机拿过来', '我叫了外卖', '他叫了一辆出租车', '我们在夜市摆摊', '这艘船叫来了救援队']) {
    assert.equal(namingOnly(s), false)
    assert.equal(published(s).branches[0]?.groups[0]?.items[0]?.dictatedName, undefined, s)
  }
  const first = { label: '夜市', points: ['这幅画的名字是夜市'] }
  const second = { label: '散步', points: ['我们在夜市摆摊'] }
  const picked = matchPhotos({ outline: [first,second], photos: {}, records: [], theme: 'ink' })
  assert.equal(picked.夜市, undefined)
  assert.equal(picked.散步?.src, plates.market)
})

test('只出现取名意图或者后文提到字段时，物件仍能作为主体', () => {
  for (const phrase of [
    '她为这台收音机起了个名字', '我们给这只海龟取名叫晚风',
    '我把落叶放进盒子，核对名称为落叶的表格', '我们想给这棵树起名',
  ]) assert.equal(namingOnly(phrase), false, phrase)
})
