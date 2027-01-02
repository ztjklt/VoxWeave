import test from 'node:test'
import assert from 'node:assert/strict'
import { routeConnections } from '../src/fieldWires.js'
import { branchInk, frameDelivery } from '../src/pen/penDelivery.js'
import { pencilFrame } from '../src/pen/pencilMarks.js'
import * as nib from '../src/pen/nib.js'

const points = d => [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/gu)].map(([,x,y]) => [+x, +y])
const distance = ([x,y], [a,b]) => Math.hypot(x - a, y - b)
const xy = ({ x, y }) => [x, y]
function route(x, y, treeAxis, treeBypass = false) {
  const nodes = [
    { id: 'a', x: 0, y: 0, w: 180, h: 70 },
    { id: 'b', x, y, w: 320, h: 150, treeAxis, treeBypass },
  ]
  return routeConnections([{ from: 'a', to: 'b', kind: 'local' }], nodes, new Map(nodes.map(n => [n.id, n])))[0]
}

test('真实路由的左右分支、纵枝和绕行都从父端到子端，分毫不移', () => {
  for (const edge of [route(352, 0, 'x'), route(-386, -112, 'x'), route(114, 238, 'y'),
    route(640, 142, 'x', true), route(-694, -180, 'x', true)]) {
    const ink = branchInk(edge.d, 4.5)
    assert.deepEqual(ink, branchInk(edge.d, 4.5))
    assert.equal(ink.centre, branchInk(edge.d, 2.55).centre)
    const spine = points(ink.centre), dry = points(ink.shadow), rim = points(ink.edge)
    assert.equal(rim.length, 2 * spine.length)
    assert.equal(dry.length, spine.length)
    for (const line of [spine, dry]) {
      assert.deepEqual(line[0], xy(edge.points[0]))
      assert.deepEqual(line.at(-1), xy(edge.points.at(-1)))
    }
    for (const [i, p] of spine.entries()) {
      assert.ok(distance(p, dry[i]) + .48 < 6)
      assert.ok(distance(p, rim[i]) < 4.6 && distance(p, rim.at(-1-i)) < 4.6)
    }
  }
})

test('笔腹沿弧长由粗到细，收笔留在端点，长线或绕行不放大采样预算', () => {
  for (const d of ['M0 0 L160 0', 'M84 72 C15 72 15 -126 -54 -126',
    'M0 0 L3000 0 Q3020 0 3020 20 L3020 2350 Q3020 2370 3000 2370 L0 2370']) {
    const ink = branchInk(d, 4.5)
    const spine = points(ink.centre), rim = points(ink.edge)
    assert.ok(spine.length <= 193)
    assert.ok(ink.pull > 0 && ink.pull <= .15)
    const diameters = spine.map((_, i) => distance(rim[i], rim.at(-1-i)))
    assert.ok(Math.max(...diameters.slice(0, Math.ceil(diameters.length/3))) > 4)
    assert.ok(diameters.at(-1) < 1)
    assert.ok(diameters.at(-1) < diameters[0] / 2)
  }
  assert.equal(nib.flattenPath('M0 0 L2000 0', 5)[0].length, 241)
  for (const d of [null, '', 'M1 1 L1 1', 'M2 2L3 3 M4 4L5 5', 'M2 2 L10 10 Z',
    'M0 0L8 10 Q4', 'M0 0' + ' L1 3'.repeat(13), 'M0 0 L8 8'.repeat(300)]) {
    assert.equal(branchInk(d, 4.5), undefined)
  }
})

test('从来线一侧接住首笔，字框静态线稿不变，各笔依次在原时限内落定', () => {
  for (const [w, h, brief] of [[220, 94], [561, 182, 6], [646, 246], [882, 475]]) {
    for (const kind of ['idea', 'art', 'question', 'pair', 'turn']) {
      const spec = { w, h, brief, kind }
      const runs = frameDelivery({ ...spec, id: '' })
      assert.deepEqual(runs.map(({style, ...run}) => run), pencilFrame({ ...spec, seed: 17 }, nib))
      const first = runs[0].style
      if (kind === 'art') assert.equal(first['--ink-from'], -1.02)
      if (kind === 'idea') assert.equal(first['--ink-joint'], undefined)
      if (kind === 'pair') assert.ok(Math.abs(first['--ink-joint'] - .5) < .05)
      if (kind === 'turn' || kind === 'question') assert.equal(first['--ink-motion'], 'mind-hook')
      let end = 0
      for (const [i, { style }] of runs.entries()) {
        const start = parseFloat(style['--ink-at']), span = parseFloat(style['--ink-span'])
        assert.equal(start, i ? end + 24 : 0)
        assert.ok(span > 0)
        end = start + span
      }
      assert.ok(end <= 494)
      if (kind === 'art') assert.ok(end < 240)
    }
  }
  assert.deepEqual(frameDelivery({ id:'x', w:218, h:154, kind:'turn' }), [])
})

test('显式纵向端口从靠近上沿或下沿的原笔迹接续，不加跨字连线', () => {
  const spec = { w:604, h:220, kind:'turn', id:'joint' }
  const top = frameDelivery({ ...spec, entry:'top' })
  const bottom = frameDelivery({ ...spec, entry:'bottom' })
  assert.equal(top[0].run, 0)
  assert.equal(top[0].style['--ink-from'], -1.02)
  assert.equal(bottom[0].run, 1)
  assert.ok(bottom[0].style['--ink-joint'] > 0 && bottom[0].style['--ink-joint'] < .32)
  for (const {run,lines} of top)
    assert.deepEqual(lines, bottom.find(stroke => stroke.run === run).lines)
})
