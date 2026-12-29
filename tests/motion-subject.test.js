import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { stagePerformances } from '../src/motion/score.js'
import { directSpeech } from '../src/motion/director.js'
import { partPose, partRows, projectedSubject, receiptDisclosure, subjectView } from '../src/motion/partScore.js'
import { paintPerformance } from '../src/motion/painting.js'
import { printScene, drawPrint } from '../src/motion/print.js'
import { objectShape } from '../src/motion/objects.js'
import { fieldOrientation } from '../src/fieldOrientation.js'
import { layoutField } from '../src/fieldLayout.js'
import { visibleRelation } from '../src/fieldDrawing.js'

function publish(lines) {
  const items = lines.map((t, i) => ({ id: 'q' + i, role: 'claim', cue: i * 4, ...(typeof t === 'string' ? { text: t } : t) }))
  const graph = { engineVersion: 2, theme: 'ink', narrated: true, sceneMode: 'talk', activeId: items.at(-1).id,
    branches: [{ id: 'root', label: '片段 1', groups: [{ id: 'g', label: '', items }] }] }
  stagePerformances(graph)
  const nodes = graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
  const shot = nodes.find(n => n.id === graph.activeId)?.performance
  return { graph, shot }
}
function raster(shot, opts = {}) {
  const c = createCanvas(800, 424)
  const ctx = c.getContext('2d')
  const words = []
  const fill = ctx.fillText.bind(ctx)
  ctx.fillText = (s, ...rest) => {
    words.push(s)
    fill(s, ...rest)
  }
  paintPerformance(ctx, shot, { landscape: true, time: 1, age: 8, ...opts })
  return { pixels: ctx.getImageData(0, 0, c.width, c.height).data, words }
}
const bill = ['看这张收据，上面有笔96元的交易。', '第一笔36元。', '第二笔60元。']
const print = ['这张邀请函。', '第一层是底色。', '第二层是线稿。']
const idea = ['我的看法是延长开放时间。', '比如晚开一个小时。', '反例是附近居民要休息。']

test('结构化主体在详细、简洁、关闭模式保持原位置和对象身份，原始行仍能单独定位', () => {
  for (const lines of [bill, print, idea]) {
    const { graph, shot } = publish(lines)
    assert.equal(shot.owner, 'q0')
    const saved = structuredClone(graph)
    for (const simpleMotion of [true, false]) {
      const world = layoutField(graph, { simpleMotion })
      const actor = world.byId.get('q0')
      assert.equal(world.activeId, 'q0')
      assert.equal(actor.performance.id, 'q2')
      assert.equal(actor.performance.layout === 'map', simpleMotion)
      assert.equal(world.byId.get('q1').annotation, true)
      assert.equal(world.byId.get('q2').annotation, true)
      assert.equal(world.byId.size, world.nodes.length)
      assert.deepEqual(partRows(actor.performance).map(r => r.id), ['q0/part/0', 'q0/part/1'])
    }
    assert.deepEqual(graph, saved)
  }
})

test('金额或标签只改一处，其他明细不重演；同价无序号时不猜物品归属', () => {
  const { shot } = publish([...bill, '第一笔金额更正为39元。'])
  assert.deepEqual(shot.changed, [0])
  assert.equal(shot.items[0].value, '39')
  const start = partPose(shot, { age: 0 })
  assert.deepEqual(start.rows.map(p => p.progress), [1, 1])
  assert.deepEqual(start.rows.map(p => p.mark), [1, 0])
  const labelled = publish([...bill, '一个60元的陶罐。']).shot
  assert.deepEqual(labelled.relabelled, [1])
  assert.deepEqual(labelled.changed, [])
  assert.deepEqual(partPose(labelled, { age: 0 }).rows.map(r => r.nameIn), [1, 0])
  assert.ok(!raster(shot, { still: true }).words.includes('36'))
  const ambiguous = ['一张购物小票。', '第一笔24元。', '第二笔24元。', '一个24元的纸箱。']
  const shots = directSpeech(ambiguous.map((text, id) => ({ text, id })))
  assert.equal(shots.length, 3)
  assert.ok(shots.at(-1).items.every(r => !r.label))
})

test('明细不齐、口述总额与明细矛盾、未说明总数均标明边界，不擅改总额', () => {
  const base = ['这张收据合计0.30元。', '共找到两笔交易。', '第一笔0.10元。']
  assert.deepEqual(receiptDisclosure(publish(base).shot), { label: '口述总额', title: '明细未齐' })
  const full = [...base, '第二笔0.2元。']
  assert.equal(receiptDisclosure(publish(full).shot).title, '交易明细')
  const revised = [...full, '第一笔更正为0.13元。']
  for (const line of ['', '回到这张收据。', '核对第二笔明细。']) {
    const shot = publish(line ? [...revised, line] : revised).shot
    assert.equal(shot.main, '0.30')
    assert.equal(receiptDisclosure(shot).warning, true)
    for (const opts of [{ still: true }, { lightweight: true }, { landscape: false, dark: true }]) {
      const { words } = raster(shot, opts)
      assert.ok(words.includes('明细待核对') && words.includes('口述总额'))
      assert.ok(!words.join('').includes('0.33'))
    }
  }
  const corrected = publish([...revised, '总额更正为0.33元。']).shot
  assert.equal(receiptDisclosure(corrected).title, '交易明细')
  assert.equal(receiptDisclosure(publish([...full, '第一笔更正为0.09元。']).shot).warning, true)
  assert.deepEqual(receiptDisclosure(publish(bill).shot), { label: '先前金额', title: '已提及的明细' })
  const many = publish([...bill, '第三笔15元。', '第四笔13元。', '核对第一笔明细。']).shot
  assert.equal(partRows(many).at(-1).index, 2)
  assert.equal(receiptDisclosure(many).warning, true)
})

test('只在显式核对时扫指定行，一次扫完后停下；改动前面的行时可从长单找回', () => {
  const lines = [...bill, '第三笔12元。', '第四笔25元。', '第五笔14元。']
  const inspected = publish([...lines, '核对第一笔明细。']).shot
  assert.equal(inspected.inspectIndex, 0)
  assert.equal(partRows(inspected)[0].index, 0)
  assert.ok(partPose(inspected, { age: 0.82 }).lens > 0.95)
  for (const age of [3.66, 10.4, 17.1, 24.4]) assert.equal(partPose(inspected, { age }).lens, 0)
  assert.deepEqual(raster(inspected, { age: 6 }).pixels, raster(inspected, { age: 10.4, time: 10.4 }).pixels)
  assert.equal(partRows(publish([...lines, '第一笔改为31元。']).shot)[0].item.value, '31')
})

test('手选部件只接受当前公开事件和有效索引，不复用另一物件或已修订的手选状态', () => {
  const { shot } = publish(print)
  assert.equal(shot.separated, true)
  const selected = subjectView(shot, { partSide: 1, partIndex: 0 })
  const back = projectedSubject(shot, selected)
  assert.equal(back.flip, 1)
  assert.equal(back.separated, false)
  assert.equal(back.selected, 0)
  assert.equal(projectedSubject(shot, { ...selected, partIndex: 99 }).selected, null)
  assert.equal(projectedSubject(shot, { ...selected, focusId: 'q7' }), shot)
  const changed = publish([...print, '第二层改为插画。']).shot
  assert.equal(projectedSubject(changed, selected), changed)
  assert.equal(partPose(back, { still: true }).flip, 1)
  assert.notDeepEqual(raster(back, { still: true }).pixels, raster(shot, { still: true }).pixels)
})

test('印版能独立替换和收拢，前后遮挡、侧边厚度与同角度投影一致', () => {
  const closed = publish([...print, '把它们合起来。']).shot
  assert.equal(closed.action, 'collapse')
  assert.equal(closed.separated, false)
  assert.equal(partPose(closed, { age: 0 }).split, 1)
  assert.equal(partPose(closed, { still: true }).split, 0)
  const front = printScene({ split: 1, layers: ['底色', '线稿', '烫金'] })
  const back = printScene({ split: 1, flip: 1, layers: ['底色', '线稿', '烫金'] })
  assert.deepEqual(front.pieces.map(p => p.id), [0, 1, 2])
  assert.deepEqual(back.pieces.map(p => p.id), [2, 1, 0])
  assert.ok(front.pieces.every(p => p.face === 'front'))
  assert.ok(back.pieces.every(p => p.face === 'back'))
  const edge = printScene({ thickness: 10, flip: (Math.PI / 2 - 0.21) / Math.PI })
  assert.equal(edge.pieces[0].face, 'edge')
  const [frontEdge, backEdge] = edge.pieces[0].edges
  assert.ok(Math.hypot(frontEdge[0][0] - backEdge[0][0], frontEdge[0][1] - backEdge[0][1]) > 6)
  const frame = layers => {
    const c = createCanvas(380, 400)
    const g = c.getContext('2d')
    g.translate(190, 200)
    drawPrint(g, { layers })
    return g.getImageData(0, 0, 380, 400).data
  }
  assert.notDeepEqual(frame(['底色', '线稿']), frame(['底色', '插画']))
  assert.deepEqual(frame(['底色', '线稿']), frame(['底色', '线稿']))
})

test('转折、反例、解释、分步分别标注。指明修正后不带回旧主张', () => {
  const shot = publish([...idea, '但是旺季客流更大。']).shot
  assert.deepEqual(shot.items.map(p => p.role), ['举例', '反例', '转折'])
  const steps = publish([idea[0], '首先征求意见。', '其次修改公告。']).shot
  assert.deepEqual(steps.items.map(p => p.value), ['征求意见', '修改公告'])
  assert.ok(steps.items.every(p => p.role === '步骤'))
  const revise = publish([...idea, '我的看法改为分时开放。']).shot
  assert.equal(revise.label, '分时开放')
  assert.ok(!raster(revise, { still: true }).words.join('').includes('延长开放时间'))
})

test('本地商品只按通用品类画轮廓，缺图、远景、静态和低耗均保留明确标签、金额与单位', () => {
  for (const [name, type] of [['陶杯', 'cup'], ['玻璃瓶', 'bottle'], ['背包', 'bag'], ['晾衣架', 'shelf'],
    ['瑜伽垫', 'mat'], ['参考书', 'book'], ['收纳盒', 'box'], ['未知配件', 'tag']])
    assert.equal(objectShape(name), type)
  const shot = publish([...bill, '一个36元的背包，一个60元的未知配件。']).shot
  for (const mode of [{ still: true }, { lightweight: true }, { far: true }, { time: 0, still: true, age: 0 }]) {
    const { words } = raster(shot, mode)
    for (const expected of ['36', '60', '背包', '未知配件', '元']) assert.ok(words.includes(expected), expected)
  }
})

test('概览保留当前位置与前一公开点，删除或清空后拒绝沿用旧文字', () => {
  const { graph } = publish(bill)
  const world = layoutField(graph, { simpleMotion: true })
  const o = fieldOrientation(world)
  assert.equal(o.current.title, '收据')
  assert.equal(o.previous.id, 'q1')
  world.byId.get('q1').withdrawn = true
  assert.equal(fieldOrientation(world, 'q1').previous, undefined)
  world.byId.get('q0').private = true
  assert.equal(fieldOrientation(world), null)
})

test('简洁线条需要两端和整条路径均可见，节点只有中心可见时不画', () => {
  const nodes = [{ id: 'a', x: -72, y: 0, w: 60, h: 40 }, { id: 'b', x: 45, y: 0, w: 40, h: 40 }]
  const camera = { world: { byId: new Map(nodes.map(n => [n.id, n])) }, view: { x: 0, y: 0 }, scale: 1, width: 200, height: 180 }
  const edge = { from: 'a', to: 'b', points: [{ x: -42, y: 0 }, { x: 25, y: 0 }] }
  assert.equal(visibleRelation(edge, camera), false)
  nodes[0].x += 12
  assert.equal(visibleRelation(edge, camera), true)
  edge.points.splice(1, 0, { x: 0, y: 98 })
  assert.equal(visibleRelation(edge, camera), false)
})

test('核验过的原位改口保留前后顺序，仅强调当前被更正行，不要求保留旧值', () => {
  const points = ['收据总额39元。', '第一笔11元。', '第二笔15元。', '第三笔13元。']
    .map((text, i) => ({ id: 'x' + i, role: 'claim', text }))
  const graph = { theme: 'ink', narrated: true, sceneMode: 'talk', activeId: 'x1',
    branches: [{ id: 'b', label: '片段 1', groups: [{ id: 'g', label: '', items: points }] }] }
  const raw = structuredClone(graph)
  stagePerformances(graph, points.map(p => p.id), undefined, new Set(['x1']))
  const shot = graph.branches[0].groups[0].items[0].performance
  assert.equal(graph.activeId, 'x0')
  assert.equal(shot.id, 'x1')
  assert.equal(shot.action, 'revise')
  assert.equal(shot.phrase, points[1].text)
  assert.deepEqual(shot.items.map(r => r.value), ['11', '15', '13'])
  assert.deepEqual(shot.changed, [0])
  assert.deepEqual(partPose(shot, { age: 0 }).rows.map(r => r.progress), [1, 1, 1])
  raw.activeId = 'x3'
  stagePerformances(raw, points.map(p => p.id), undefined, new Set(['x1']))
  const next = raw.branches[0].groups[0].items[0].performance
  assert.equal(next.id, 'x3')
  assert.equal(next.action, 'expand')
})

test('合并图层不添加名为图层的新部件。合并文件也不会合并印版', () => {
  const closed = publish([...print, '把图层都合并起来。']).shot
  assert.equal(closed.action, 'collapse')
  assert.equal(closed.items.length, 2)
  const lines = [...print, '我们接下来合并文件。']
  const shots = directSpeech(lines.map((text, id) => ({ text, id })))
  assert.equal(shots.length, 3)
})
