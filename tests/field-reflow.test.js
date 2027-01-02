import assert from 'node:assert/strict'
import test from 'node:test'
import { layoutField } from '../src/fieldLayout.js'
import { fieldController, insideFrame, narrationView } from '../src/fieldCamera.js'
import { arrivalGuard } from '../src/fieldArrival.js'

// Keep the placement of a live branch as it grows. The layout, not the
// test, measures each statement and positions it around the same centre.
const statements = [
  '傍晚散场前工作人员沿着广场的石阶逐一摆好长椅，把借来的花车和灯架放在路口，留出一条空道。',
  '街角传来手风琴的声音，刚经过这里的邮递员把单车靠在路灯旁边，转身请身后的行人先过桥，再低头看了看车篮里的包裹。',
  '天暗下来以后，广场上的灯依次亮起，坐在长椅上的孩子们一起拍手唱歌。',
]
function publication(count, side = 1, lines = statements) {
  return layoutField({
    engineVersion: 2, revision: count, narrated: true, sceneMode: 'auto', theme: 'ink',
    activeId: 'a' + (count-1), links: [], placements: { c: { x: 0, y: 0, side } },
    branches: [{ id:'c', label:'片段 1', groups: [{ label:'', items:
      lines.slice(0,count).map((text,i) => ({ id:'a'+i, role:'claim', text })),
    }] }],
  }, { simpleMotion:true })
}

function stage(t, w = 1440, h = 783) {
  let time = 0, cards = []
  const queue = new Set(), frames = []
  t.after(() => { api.destroy(); guard() })
  t.mock.method(performance, 'now', () => time)
  const globals = {
    ResizeObserver: class { observe() {} disconnect() {} },
    matchMedia: () => ({ matches:false }),
    requestAnimationFrame(cb) { queue.add(cb); return cb },
    cancelAnimationFrame(cb) { queue.delete(cb) },
  }
  for (const [key,value] of Object.entries(globals)) {
    const old = globalThis[key]
    globalThis[key] = value
    t.after(() => old === undefined ? delete globalThis[key] : (globalThis[key] = old))
  }
  const root = { clientWidth:w, clientHeight:h+117, dataset:{ simpleMotion:'true', texture:'plain' },
    style:{}, removeEventListener() {} }
  const bounds = { clientWidth:w, clientHeight:h }
  const layer = { dataset:{}, style:{ setProperty() {} }, querySelectorAll(selector) {
    if (selector === '[data-edge]') return cards.filter(c => c.dataset.edge != null)
    return selector.startsWith('.field-node') ? cards : []
  } }
  const guard = arrivalGuard(layer)
  const api = fieldController(root, layer, {}, {
    bounds, interactive:false, onCamera(info) {
      guard(info)
      const { world, view, scale, settled } = info
      const visible = new Map()
      for (const { dataset } of cards) {
        const p = world.byId.get(dataset.id)
        if (p.kind !== 'note' || dataset.arriving != null || dataset.edge != null) continue
        if (insideFrame(p,view,w,h,1)) visible.set(p.id, [(p.x-view.x)*scale, (p.y-view.y)*scale])
      }
      frames.push({ time, view, scale, settled, visible, transfer:layer.dataset.transfer != null })
    },
  })
  function at(ms) {
    while (queue.size && time+16 <= ms) {
      time += 16
      for (const cb of [...queue]) {
        queue.delete(cb)
        cb(time)
      }
    }
    time = ms
    return frames.at(-1)
  }
  function add(ms, world, manual = null, motion = true) {
    at(ms)
    cards = world.nodes.map(n => cards.find(c => c.dataset.id === n.id) || ({
      dataset: { id:n.id },
      toggleAttribute(name, on) {
        if (name !== 'data-edge') return
        if (on) this.dataset.edge = ''
        else delete this.dataset.edge
      },
      removeAttribute(name) { if (name === 'data-edge') delete this.dataset.edge },
    }))
    api.update(world,manual,motion)
    return frames.at(-1)
  }
  return { frames, add, at, queue }
}

for (const [delay,side] of [[112,1],[220,-1]]) {
  test('转场途中再排版，保留屏上真实句子并落到新句，间隔 ' + delay + 'ms', t => {
    const { frames, add, at } = stage(t)
    add(0,publication(1,side))
    add(220,publication(2,side))
    const before = at(220+delay)
    assert.ok(!before.settled)
    const held = delay < 150 ? 'a0' : 'a1'
    assert.ok(before.visible.has(held))
    const next = publication(3,side)
    const first = add(220+delay,next)
    const last = at(1400)
    const gaps = frames.filter(f => !f.visible.size).map(f => f.time)
    t.diagnostic('无完整句帧 ' + JSON.stringify(gaps))
    assert.deepEqual(gaps,[])
    assert.ok(!first.settled && first.visible.has(held))
    assert.equal(first.scale,before.scale)
    assert.ok(first.visible.get(held).every((v,i) => Math.abs(v-before.visible.get(held)[i]) < 1e-7))
    assert.ok(last.settled && last.visible.has('a2'))
    assert.deepEqual(last.view,narrationView(next,1440,783,null,'a1'))
  })
}

test('自由平移或固定视角不因空白和重排自动回正，关动效直接落到新点', t => {
  const { add, at, queue } = stage(t)
  const manual = { x:-4000, y:-5000, k:2 }
  add(0,publication(1))
  add(220,publication(2))
  const next = publication(3)
  const moved = add(330,next,manual)
  assert.deepEqual(moved.view,manual)
  assert.equal(moved.visible.size,0)
  assert.equal(queue.size,0)
  const later = add(460,{ ...next,revision:4 },manual)
  assert.deepEqual(later.view,manual)
  const resting = add(560,{ ...next,revision:5 },null,false)
  assert.ok(resting.settled && resting.visible.has(next.activeId))
  assert.equal(at(950),resting)
})

test('短距离直移被新句打断，仍能看清旧句时不能把尚未入框的目标拿来当出发点', t => {
  const lines = [
    '工作人员把花车搬上了广场。',
    '天黑以后灯笼一盏盏点亮，观众在街口的斑马线附近等待。',
    '街上出现了小小的乐队，夜色里的鼓点从前排传到边上的看台。',
  ]
  const { add, at, frames } = stage(t)
  add(0,publication(1,1,lines))
  add(220,publication(2,1,lines))
  const before = at(292)
  assert.ok(!before.settled && !before.transfer && before.visible.has('a0') && !before.visible.has('a1'))
  const first = add(292,publication(3,1,lines))
  const last = at(1000)
  assert.deepEqual(frames.filter(f => !f.visible.size).map(f => f.time),[])
  assert.ok(first.visible.has('a0'))
  assert.ok(last.settled && last.visible.has('a2'))
})

test('正常转场和同目标刷新不重启时钟，静止后保有可读近景', t => {
  const { add, at, frames } = stage(t)
  add(0,publication(1))
  const next = publication(2)
  add(220,next)
  for (const ms of [280,340,400,460]) add(ms,{ ...next,revision:ms })
  const last = at(690)
  assert.ok(last.settled && last.visible.has(next.activeId))
  assert.ok(frames.every(f => f.visible.size > 0))
  assert.equal(last.view.k,narrationView(next,1440,783).k)
})

test('原来的句子仍能完整放下时，换目标沿用当前镜头，不补偿普通位移', t => {
  const { add, at } = stage(t)
  const map = publication(3)
  add(0,{ ...map,activeId:'a0',revision:1 })
  add(200,{ ...map,activeId:'a1',revision:2 })
  const before = at(312)
  assert.ok(!before.settled && before.visible.size)
  // A small revision moves the already visible card by a few world units.
  const nodes = map.nodes.map(n => ({ ...n,y:n.y+3 }))
  const next = { ...map,nodes,byId:new Map(nodes.map(n => [n.id,n])) }
  const first = add(312,next)
  assert.deepEqual(first.view,before.view)
  assert.ok(first.visible.size)
  assert.ok(at(1200).visible.has(next.activeId))
})

test('重排时撤回上一目标，不能借更早的出发点继续飞行或恢复旧句', t => {
  const { add, at, queue } = stage(t)
  add(0,publication(1))
  add(200,publication(2))
  assert.ok(!at(312).settled)
  const latest = publication(3)
  const nodes = latest.nodes.filter(n => n.id !== 'a1')
  const next = { ...latest,nodes,byId:new Map(nodes.map(n => [n.id,n])),
    wires:latest.wires.filter(e => e.from !== 'a1' && e.to !== 'a1') }
  const first = add(312,next)
  assert.ok(first.settled && first.visible.has('a2') && !first.visible.has('a1'))
  assert.equal(queue.size,0)
})

for (const [w,h] of [[872,357],[1840,357],[385,705]])
  test('窄窗或竖屏接连排版不露出空窗 ' + w + ' × ' + h, t => {
    const { add, at, frames } = stage(t,w,h)
    add(0,publication(1))
    add(220,publication(2))
    add(344,publication(3))
    const end = at(1500)
    assert.ok(end.settled && end.visible.has('a2'))
    assert.ok(frames.every(frame => frame.visible.size))
  })
