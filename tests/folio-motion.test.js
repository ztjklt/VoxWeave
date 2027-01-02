// Synthetic SVG and clock only. No image decode, renderer, files or device APIs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { observeDrawing } from '../src/fieldDrawing.js'
import { paintArtwork } from '../src/brushArt.js'

function element(tagName) {
  const style = {
    setProperty(name, value) { this[name] = value },
    removeProperty(name) { delete this[name] },
  }
  return Object.assign(new EventTarget(), {
    tagName, style, dataset: {}, children: [], isConnected: true,
    getAttribute(name) { return this[name] ?? null },
    setAttribute(name, value) { this[name] = String(value) },
    append(child) { this.children.push(child); child.parent = this },
    appendChild(child) { this.append(child) },
    remove() { this.parent.children = this.parent.children.filter(el => el !== this) },
    getClientRects: () => [{}],
    querySelectorAll: () => [],
    querySelector: () => null,
  })
}

function setup(t, mode = 'simple') {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let time = 0
  t.mock.method(performance, 'now', () => time)
  const tick = ms => { time += ms; t.mock.timers.tick(ms) }
  const media = new EventTarget()
  const doc = Object.assign(new EventTarget(), {
    body: element('body'), createElementNS: (_, tag) => element(tag),
  })
  for (const [name, value] of Object.entries({
    matchMedia: () => media, navigator: { hardwareConcurrency: 8 }, document: doc, CSS: { supports: () => true },
  })) {
    const before = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { configurable: true, value })
    t.after(() => {
      if (before) Object.defineProperty(globalThis, name, before)
      else delete globalThis[name]
    })
  }
  const root = { ownerDocument: doc, dataset: { motion: 'true' }, classList: { contains: () => false } }
  const defs = element('defs')
  const wire = Object.assign(element('g'), {
    ownerDocument: doc, ownerSVGElement: { querySelector: () => defs },
  })
  const card = element('article')
  card.dataset.id = 'b'
  card.querySelector = () => card.art || null
  const layer = { dataset: {}, querySelectorAll: () => [card], querySelector: () => wire }
  const drawing = observeDrawing(root, layer, mode)
  t.after(() => drawing.stop())
  const from = { id: 'a', x: -290, y: -40, w: 80, h: 60 }
  const to = { id: 'b', x: 290, y: 40, w: 80, h: 60 }
  const edge = {
    kind: 'local', from: 'a', to: 'b', d: 'M-250 -40 C0 -40 0 40 250 40',
    points: [{ x: -250, y: -40 }, { x: 0, y: 0 }, { x: 250, y: 40 }],
  }
  let revision = 0
  function frame(id = 'b', scale = 1) {
    const byId = new Map([['a', from], ['b', to]])
    if (!revision) byId.delete('b')
    const world = { activeId: id, byId, wires: revision ? [edge] : [], revision: ++revision }
    drawing.camera({ world, settled: true, width: 900, height: 500, view: { x: 0, y: 0 }, scale })
  }
  frame('a')
  return { frame, tick, doc, wire, defs, card, edge, media, root, to }
}

test('长枝笔锋先到，贴画稍后到也不重启原线，换焦和回看不补画', t => {
  const { frame, tick, wire, defs, card, edge } = setup(t)
  frame()
  const mask = defs.children[0]
  const [tip, body] = mask.children
  assert.equal(body.d, edge.d)
  assert.equal(tip['stroke-linecap'], 'round')
  assert.ok(+tip['stroke-width'] < +body['stroke-width'])
  assert.equal(tip.style['--trace-delay'], '0ms')
  assert.ok(parseFloat(body.style['--trace-delay']) > 0)
  tick(100)
  card.art = element('SPAN')
  card.art.dataset.motif = 'shape'
  frame()
  assert.equal(defs.children[0], mask)
  assert.equal(card.dataset.drawing, 'wait')
  tick(470)
  assert.equal(card.dataset.drawing, 'play')
  assert.equal(defs.children.length, 0)
  assert.equal(wire.style['--trace-mask'], undefined)
  tick(440)
  assert.equal(card.dataset.drawing, undefined)
  assert.equal(card.art.dataset.sketch, undefined)
  tick(1600)
  frame('a')
  frame()
  assert.equal(defs.children.length, 0)
  assert.equal(card.dataset.drawing, undefined)
})

test('屏幕短线单笔，非定向线向焦点长，箭头始终顺原方向', t => {
  const { frame, tick, wire, defs, edge } = setup(t, 'lines')
  frame('a', 0.2)
  assert.equal(defs.children[0].children.length, 1)
  assert.equal(defs.children[0].children[0].style['--trace-start'], '-1')
  tick(450)
  assert.equal(defs.children.length, 0)
  edge.kind = 'cause'
  wire.querySelector = selector => selector === '[marker-end]' ? {} : null
  frame('a')
  const [path] = defs.children[0].children
  assert.equal(path.style['--trace-start'], '1')
  assert.equal(path.d, edge.d)
  assert.ok(+path['stroke-width'] / 2 >= 6 * Math.hypot(8, 4))
  tick(450)
  assert.equal(defs.children.length, 1)
  tick(120)
  assert.equal(defs.children.length, 0)
})

test('连续改版不连闪，不积压，减弱与关闭即时落稳', t => {
  const { frame, tick, defs, wire, edge, media, root } = setup(t)
  frame()
  for (let version = 1; version <= 6; version++) {
    tick(85)
    edge.version = version
    frame()
    assert.equal(defs.children.length, 0)
    assert.equal(wire.dataset.growing, undefined)
  }
  tick(1400)
  frame()
  assert.equal(defs.children.length, 0)
  edge.version++
  frame()
  assert.equal(defs.children.length, 1)
  media.matches = true
  media.dispatchEvent(new Event('change'))
  assert.equal(defs.children.length, 0)
  media.matches = false
  root.dataset.motion = 'false'
  edge.version++
  frame()
  root.dataset.motion = 'true'
  frame()
  assert.equal(wire.dataset.growing, undefined)
})

test('只有简洁新插图使用四扫，撤场无残留，详细档仍用原时序', t => {
  const { frame, tick, doc, card, to } = setup(t)
  to.generated = true
  to.image = 'synthetic'
  card.art = Object.assign(element('IMG'), { src: to.image, complete: true, naturalWidth: 120 })
  frame()
  tick(570)
  const [group, dry] = doc.body.children[0].children[0].children
  assert.equal(new Set(group.children.map(p => p.d)).size, 4)
  for (const { style } of [...group.children, dry])
    assert.ok(parseFloat(style.animationDelay) + parseFloat(style.animationDuration) < 420)
  tick(440)
  assert.equal(doc.body.children.length, 0)
  assert.equal(card.art.style['--brush'], undefined)
  assert.equal(card.art.dataset.brushing, undefined)
  const dispose = paintArtwork(card.art)
  const [full, final] = doc.body.children[0].children[0].children
  assert.equal(new Set(full.children.map(p => p.d)).size, 9)
  assert.equal(final.style.animationDelay, '1550ms')
  dispose()
})

test('明确回访即使带回换版的关系与贴画，解除回访也不补播', t => {
  const { frame, tick, defs, card, edge, to } = setup(t)
  frame()
  tick(1300)
  frame('a')
  tick(1300)
  to.revisit = true
  edge.version = 2
  card.art = element('SPAN')
  card.art.dataset.motif = 'mark'
  frame()
  assert.equal(defs.children.length, 0)
  assert.equal(card.dataset.drawing, undefined)
  delete to.revisit
  tick(1300)
  frame()
  assert.equal(defs.children.length, 0)
  assert.equal(card.dataset.drawing, undefined)
  edge.version++
  frame()
  assert.equal(defs.children.length, 1)
})

test('原图保持可读，撤场清掉待解码插图，迟到的加载无权再画', t => {
  const { frame, tick, doc, card, to, root } = setup(t)
  to.image = 'external-placeholder'
  card.art = Object.assign(element('IMG'), { src: to.image, complete: false })
  frame()
  assert.equal(card.dataset.drawing, undefined)
  assert.equal(card.art.dataset.sketch, undefined)
  tick(1300)
  to.generated = true
  card.art.src = to.image = 'illustration-placeholder'
  frame()
  assert.equal(card.dataset.drawing, 'wait')
  root.dataset.frozen = ''
  frame()
  delete root.dataset.frozen
  card.art.naturalWidth = 128
  card.art.complete = true
  card.art.dispatchEvent(new Event('load'))
  frame()
  assert.equal(doc.body.children.length, 0)
  assert.equal(card.dataset.drawing, undefined)
  assert.equal(card.art.dataset.sketch, undefined)
})
