import test from 'node:test'
import assert from 'node:assert/strict'
import { routeConnections } from '../src/fieldWires.js'
import { incomingPorts } from '../src/pen/penDelivery.js'
import { flattenPath } from '../src/pen/nib.js'
import { ledgerInkPort } from '../src/pen/ledgerInkPort.js'

const source = { left: [-800, 70], right: [800, 70], top: [64, -600], bottom: [64, 600] }
function connect(side, shot, size = {}, kind = 'local') {
  const [x, y] = source[side]
  const parent = { id: 'a', x, y, w: 144, h: 80 }
  const page = { id: 'b', kind: 'note', x: .3, y: -.4, w: 800, h: 424,
    performance: { kind: 'receipt', layout: 'map', ...shot }, ...size }
  const nodes = [parent, page]
  const byId = new Map(nodes.map(n => [n.id, n]))
  const wires = routeConnections([{ kind, from: 'a', to: 'b' }], nodes, byId)
  const entry = incomingPorts({ wires, byId }).get(page.id)
  const end = wires[0].points.at(-1)
  const port = ledgerInkPort(page, entry, end)
  if (!port) return
  assert.equal(entry, size.treeBypass ? 'top' : side)
  const [tx, ty, angle] = port.transform.match(/-?[\d.]+/gu).map(Number)
  assert.deepEqual([tx, ty], wires[0].d.match(/-?\d+/gu).slice(-2).map(Number))
  const c = Math.cos(angle * Math.PI/180), s = Math.sin(angle * Math.PI/180)
  const paths = flattenPath(port.d, .4)
  assert.equal(paths.length, 1)
  const pts = paths[0].map(({ x, y }) => [
    tx + c*x - s*y - page.x + page.w/2,
    ty + s*x + c*y - page.y + page.h/2,
  ])
  return { ...port, pts }
}

test('单额四向只到纸边，零值和改口保留宽纸，路径不取决于数字长度', () => {
  const targets = { left: [80,209], right: [720,209], top: [400,46], bottom: [400,369] }
  for (const [side, [x, y]] of Object.entries(targets)) {
    const port = connect(side, { main: 0 })
    assert.deepEqual(port, connect(side, { main:'6150.25', action:'revise' }))
    assert.equal(port.reach, true)
    assert.ok(port.pts.some(([u,v]) => Math.hypot(u-x,v-y) < 2))
    assert.ok(port.pts.every(([u,v]) => u <= 84 || u >= 716 || v <= 50 || v >= 365))
  }
})

test('介绍、核查和明细接左纸或题头短横，右侧笔尖不穿入正文，底部只留单滴', () => {
  for (const shot of [{ main:'', action:'introduce' }, { action:'inspect' },
    { main:'51', items:[{ value:'12' }, { value:'39' }] }]) {
    const left = connect('left', shot)
    assert.ok(left.pts.some(([x]) => x >= 58))
    assert.ok(left.pts.every(([x]) => x < 62))
    const top = connect('top', shot)
    assert.ok(top.pts.some(([x,y]) => x >= 404 && Math.abs(y-49) <= 1.8))
    assert.ok(top.pts.every(([x,y]) => x < 414 && y < 53))
    const right = connect('right', shot), bottom = connect('bottom', shot)
    assert.ok(!right.reach && !bottom.reach)
    assert.ok(right.pts.every(([x]) => x > 786))
    assert.equal(right.brace.length, 2)
    for (const d of right.brace)
      assert.ok(flattenPath(d, .2).flat().every(p => p.x >= 0 && p.x <= 29 && Math.abs(p.y) < 125))
    assert.ok(bottom.pts.every(([,y]) => y > 410))
  }
  assert.ok(!connect('top', { items:[{},{}], feeling:{} }).reach)
  assert.ok(!connect('right', { items:[{},{}], feeling:{} }).brace)
  assert.ok(!connect('right', { main:'94' }).brace)
})

test('按实际画幅居中，过长留白收笔，普通卡、旧式和非树枝不接入', () => {
  const detour = connect('left', {}, { treeAxis:'x', treeBypass:true })
  assert.ok(detour.pts.some(([x,y]) => Math.hypot(x-407,y-49) < 2))
  assert.equal(connect('right', {}, { w:240, h:128 }), undefined)
  const narrow = connect('left', { main:'2' }, { w:400, h:286 })
  assert.ok(narrow.pts.some(([x,y]) => Math.hypot(x-40, y-141.5) < 2))
  assert.ok(!connect('top', { main:'2' }, { h:620 }).reach)
  for (const shot of [{ kind:'idea' }, { kind:'spread' }, { picture:'ledger' }, { layout:undefined }])
    assert.equal(connect('left', shot), undefined)
  assert.equal(connect('left', {}, { annotation:true }), undefined)
  assert.equal(connect('left', {}, {}, 'reference'), undefined)
})
