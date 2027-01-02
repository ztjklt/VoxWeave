import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField } from '../src/fieldLayout.js'
import { blankDrawing, sourceOnly } from '../src/pen/intent.js'
import { deniedMotion } from '../src/motion/utterance.js'
import { sketchablePlate } from '../src/motion/plateInk.js'

const rows = graph => graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
function project(final, flags = {}) {
  const stream = streamProjector('whisper-speakers')
  const first = stream.advance({ id:'a', final:'我们现在讨论展台布置。', at:0, to:2, time:2050, speaker:1 })
  const prior = new Map(rows(first.graph).map(p => [p.id, p.text]))
  const { graph } = stream.advance({ id:'b', final, at:2.5, to:5.3, time:5350, speaker:1, ...flags })
  const points = rows(graph).filter(p => prior.get(p.id) !== p.text)
  const before = structuredClone(points)
  const world = layoutField(graph, { simpleMotion:true })
  assert.deepEqual(points, before, final + ' / public points')
  return { graph, points, nodes:world.nodes.filter(n => points.some(p => n.id === p.id)) }
}

function checkSpread(final, word, picture) {
  const { graph, points, nodes } = project(final)
  assert.equal(points.length, 1, final)
  const [point] = points
  const shot = point.performance
  assert.equal(point.detail, final)
  assert.equal(point.role, 'claim')
  assert.equal(shot?.word, word, final + ' / projection')
  assert.equal(shot.picture, picture)
  assert.equal(shot.owner, point.id)
  assert.equal(graph.activeId, point.id)
  const [node] = nodes
  assert.equal(node?.label, point.text)
  assert.equal(node.penKey, undefined)
  assert.deepEqual(node.performance, { ...shot, layout:'map' }, final + ' / layout')
  assert.equal(sketchablePlate(node.performance), true)
  assert.equal(node.performance.accent, word)
  return point
}

test('a different prop or actor cannot cancel the selected first-person object', () => {
  checkSpread('我举起相机，并非话筒。', '相机', 'camera')
  checkSpread('我举起的是书本，并非相机。', '书本', 'book')
  checkSpread('举起书本的是我，并非旁边的老师。', '书本', 'book')
  checkSpread('我拿起了麦克风，并非相机。', '麦克风', 'sound')
  checkSpread('我举起书本，不是杂志。', '书本', 'book')
  checkSpread('我手里举起的是书本，并非相机。', '书本', 'book')
  checkSpread('我举起书本，不是要举相机。', '书本', 'book')
})

test('a preceding negative state only qualifies a complete, already published action', () => {
  const point = checkSpread('我没有犹豫，直接举起书本。', '书本', 'book')
  assert.equal(point.text, '直接举起书本')
  checkSpread('我没有坐下，直接举起书本。', '书本', 'book')
  checkSpread('我没有紧张，直接举起了书本。', '书本', 'book')
  assert.equal(sourceOnly(point.detail), true)
  assert.equal(deniedMotion(point.detail), true)
  assert.equal(blankDrawing({ ...point, performance:undefined }), true)
})

function noDrawing(final, flags) {
  const { nodes } = project(final, flags)
  for (const node of nodes) {
    assert.ok(!node.penKey && !node.image, final + ' / fallback')
    assert.ok(!node.performance || node.performance.quotation, final + ' / layout')
  }
}

test('a denied or disavowed handling is not a depiction of that object', () => {
  for (const line of [
    '我没举书本。', '我没举相机。', '我举起了书本，不是举起了书籍。',
    '我举起书本，不是我举起的。', '我举起了书本，我没这么说。', '我举起了书本，不，我没举。',
    '我没举起书本。', '我未举起书本。', '我举不起书本。', '我没能举起书本。',
    '我没有举起书本。', '我举起书本，其实没举。', '我举起书本，不是事实。',
    '我举起了书本，不是书本。', '我举起书本，不是我举的。', '我没说过，我举起了书本。',
    '我没有同意，我举起了书本。', '我想象自己举起了书本，不是相机。',
  ]) noDrawing(line)
})

test('the whole turn can veto a short caption and cannot supply an omitted object', () => {
  for (const line of [
    '我没有犹豫，举起了书本。', '如果我没有犹豫，直接举起书本。',
    '他转述说，我举起书本，并非相机。', '我没有犹豫，直接举起书本吗？',
    '我没有犹豫，直接举起书本，别画。', '我没有犹豫，直接举起书本，保密。',
    '我举起书本，不对，是相机。', '我举起书本，刚才那句撤回。',
    '我举起书本，不是要举书籍。', '我手里举起的是书本，并非要配图。',
    '我没有证实，直接举起了书本。', '我没有犹豫，直接举起书本的照片。',
    '我没有犹豫，直接举起了书本和相机。', '我举起书本，并非事实。',
  ]) noDrawing(line)
  for (const flags of [{private:true}, {withdrawn:true}, {draft:true}])
    noDrawing('我举起了书本，并非报纸。', flags)
})

test('the exception cannot grant permission to another owner, role or source', () => {
  const { points:[point] } = project('我举起了书本，并非报纸。')
  const shot = point.performance
  assert.equal(sourceOnly(point.text), true)
  assert.equal(deniedMotion(point.text), true)
  for (const patch of [
    { actorId:'other' }, { manual:true }, { paperProof:true }, { image:'own' }, { artSlot:{} },
    { role:'example' }, { role:'question' }, { private:true }, { withdrawn:true }, { allowArt:false },
    { detail:'他说，' + point.detail }, { detail:point.detail + '不公开。' }, { paperBlank:true },
    { detail:point.detail + point.detail }, { detail:'如果' + point.detail }, { detail:'别画，' + point.detail },
  ]) assert.equal(blankDrawing({ ...point, ...patch }), true, JSON.stringify(patch))
  for (const patch of [
    { picture:'camera' }, { label:'报纸' }, { accent:'报纸' }, { allowArt:false }, { live:true },
    { owner:'other' }, { id:'other' }, { word:'报纸' }, { source:'我举起了书本' },
    { phrase:'我举起了书本' }, { private:true }, { manual:true }, { action:'revise' },
  ]) assert.equal(blankDrawing({ ...point, performance:{ ...shot, ...patch } }), true, JSON.stringify(patch))
  assert.equal(blankDrawing(point), false)
})

test('check both sides of a repeated verb, a changed actor and a clipped alternative', () => {
  for (const line of [
    '举起书本的不是我。', '我举起了书本，其实是他举的。', '我举起了书本，不是我。',
    '我把书本举不起来。', '我举起书本，其实我没举起书本。', '我举起书本，其实我没举起这本书。',
    '我举起了书本吗，不是杂志。', '我拿起书本，而非桌上的话筒。', '我举起的是书本，并非书籍。',
  ]) noDrawing(line)
  checkSpread('我没有慌张，直接拿出了硬盘。', '硬盘', 'cloud')
  checkSpread('我拿起电脑，并非手机。', '电脑', 'engine')
  checkSpread('举起相机的是我，并非同事。', '相机', 'camera')
})
