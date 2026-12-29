import test from 'node:test'
import assert from 'node:assert/strict'
import { observeDrawing, visibleRelation } from '../src/fieldDrawing.js'
import { layoutField } from '../src/fieldLayout.js'
import { narrationView, insideFrame } from '../src/fieldCamera.js'
import { continuousScale } from '../src/continuousCanvas.js'

test('演讲与首页自动模式均保留父节点，原画面可切回，讲者和投影按各自屏幕取景', () => {
  for (const sceneMode of ['talk', 'auto']) {
    const graph = {
      engineVersion: 2,
      sceneMode,
      narrated: true,
      activeId: 'step',
      theme: 'ink',
      branches: [
        {
          id: 'town',
          label: '公共服务',
          groups: [
            {
              id: 'trip',
              label: '出行',
              items: [
                {
                  id: 'step',
                  role: 'claim',
                  text: '工地门口增设公交站',
                  performance: { id: 'step', owner: 'step', kind: 'spread' },
                },
                { id: 'next', role: 'claim', text: '接驳时间缩短了五分钟' },
              ],
            },
          ],
        },
      ],
    }
    const before = structuredClone(graph)
    const plain = layoutField(graph, { simpleMotion: true })
    const classic = layoutField(graph)
    assert.ok(classic.byId.get('step').performance)
    assert.ok(classic.byId.get('next').performance)
    assert.ok(!plain.nodes.some((n) => n.performance))
    assert.deepEqual(
      plain.nodes.map((n) => [n.id, n.label]),
      classic.nodes.map((n) => [n.id, n.label]),
    )
    const wire = plain.wires.find((e) => e.to === 'step')
    assert.equal(wire.from, 'trip')
    for (const [width, height] of [
      [1366, 740],
      [1920, 1080],
      [1024, 768],
    ]) {
      const view = narrationView(plain, width, height)
      const scale = continuousScale(view, width, height)
      assert.ok(insideFrame(plain.byId.get(wire.from), view, width, height, 1))
      assert.ok(insideFrame(plain.byId.get(wire.to), view, width, height, 1))
      assert.ok(visibleRelation(wire, { world: plain, width, height, view, scale }))
    }
    assert.deepEqual(graph, before)
  }
})

function stage(t, mode = 'simple') {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const media = new EventTarget()
  const original = globalThis.matchMedia
  globalThis.matchMedia = () => media
  t.after(() => {
    if (original) globalThis.matchMedia = original
    else delete globalThis.matchMedia
  })
  const masks = new Set()
  const doc = new EventTarget()
  doc.createElementNS = (_, tag) => ({
    tag,
    style: { setProperty() {} },
    setAttribute(k, v) {
      this[k] = v
    },
    append(child) {
      this.child = child
    },
    remove() {
      masks.delete(this)
    },
  })
  const make = (id) =>
    Object.assign(new EventTarget(), {
      dataset: { id },
      isConnected: true,
      ownerDocument: doc,
      tagName: 'SPAN',
      getClientRects: () => [{}],
      getAttribute: () => null,
      querySelectorAll: () => [],
      querySelector() {
        return this.art || null
      },
    })
  const node = make('leaf')
  node.art = make('sticker')
  node.art.dataset.motif = 'train'
  const line = make('edge')
  line.style = { setProperty() {}, removeProperty() {} }
  line.ownerSVGElement = { querySelector: () => ({ append: (mask) => masks.add(mask) }) }
  const layer = { dataset: {}, querySelectorAll: () => [node], querySelector: () => line }
  const root = { ownerDocument: doc, dataset: { motion: 'true' }, classList: { contains: () => false } }
  const drawing = observeDrawing(root, layer, mode)
  t.after(() => drawing.stop())
  const from = { id: 'root', x: -100, y: 0, w: 80, h: 100 }
  const to = { id: 'leaf', x: 100, y: 0, w: 80, h: 100 }
  const edge = {
    from: from.id,
    to: to.id,
    d: 'M-60 0 L60 0',
    points: [
      { x: -60, y: 0 },
      { x: 60, y: 0 },
    ],
    kind: 'reference',
    label: '回应',
  }
  function frame(options = {}) {
    const world = {
      revision: options.revision ?? 2,
      speakerId: options.speaker,
      activeId: options.id ?? to.id,
      wires: options.empty ? [] : [edge],
      byId: new Map(
        options.empty
          ? [[from.id, from]]
          : [
              [from.id, from],
              [to.id, to],
            ],
      ),
    }
    drawing.camera({
      width: 520,
      height: 360,
      view: { x: options.x || 0, y: 0 },
      scale: 1,
      world,
      settled: options.settled ?? true,
      mode: options.view,
    })
  }
  return { line, node, masks, root, media, frame, edge, to, doc, tick: (ms) => t.mock.timers.tick(ms) }
}

test('先抵达镜头，再沿真实路径描线，再画贴图一次。字幕刷新、缩放和重新挂载都不重播', (t) => {
  const { frame, tick, masks, edge, line, node } = stage(t)
  frame({ empty: true, id: 'root' })
  frame({ settled: false })
  tick(670)
  assert.equal(masks.size, 0)
  assert.equal(line.dataset.growing, 'wait')
  assert.equal(node.dataset.drawing, 'wait')
  frame()
  assert.equal(line.dataset.growing, 'play')
  assert.equal(masks.size, 1)
  assert.equal([...masks][0].child.d, edge.d)
  tick(270)
  frame()
  tick(300)
  assert.equal(masks.size, 0)
  assert.equal(node.dataset.drawing, 'play')
  tick(550)
  assert.equal(node.dataset.drawing, undefined)
  assert.equal(line.dataset.growing, undefined)
  frame({ view: { fit: true } })
  frame({ id: 'root' })
  frame()
  frame({ revision: 3 })
  assert.equal(node.dataset.drawing, undefined)
  assert.equal(masks.size, 0)
})

test('只长线不挡贴图，改了位置不重画，关系版本改变才会有新动作', (t) => {
  const { frame, line, edge, node, masks, tick } = stage(t, 'lines')
  frame({ empty: true })
  frame()
  assert.equal(node.dataset.drawing, undefined)
  assert.equal(line.dataset.growing, 'play')
  tick(600)
  edge.d = 'M-60 2 L60 2'
  frame()
  assert.equal(masks.size, 0)
  edge.version = 2
  frame()
  assert.equal(masks.size, 1)
  frame({ empty: true })
  assert.equal(masks.size, 0)
})

test('规划器先发布新点、读完旧句再移镜，仍在抵达时描画，后续回访不补播', (t) => {
  const { frame, tick, line, node } = stage(t)
  frame({ empty: true, id: 'root' })
  frame({ id: 'root', speaker: 'leaf' })
  frame({ id: 'root', speaker: 'leaf' })
  assert.equal(line.dataset.growing, undefined)
  frame({ id: 'leaf', speaker: 'leaf' })
  assert.equal(line.dataset.growing, 'play')
  tick(570)
  assert.equal(node.dataset.drawing, 'play')
  tick(550)
  frame({ id: 'root', speaker: 'leaf' })
  frame({ id: 'leaf', speaker: 'leaf' })
  assert.equal(line.dataset.growing, undefined)
})

test('投影重连不补播，缩放、锁定、减弱动效、关闭动效和恢复立即看到终态', (t) => {
  const { frame, line, node, edge, media, root, masks, tick } = stage(t)
  frame()
  assert.equal(line.dataset.growing, undefined)
  assert.equal(node.dataset.drawing, undefined)
  edge.version = 2
  frame()
  assert.equal(masks.size, 1)
  media.matches = true
  media.dispatchEvent(new Event('change'))
  assert.equal(masks.size, 0)
  media.matches = false
  for (const [i, setting] of ['freeze', 'off', 'manual', 'away'].entries()) {
    edge.version = i + 3
    if (setting === 'freeze') root.dataset.frozen = ''
    root.dataset.motion = setting === 'off' ? 'false' : 'true'
    frame({ x: setting === 'away' ? 260 : 0, view: setting === 'manual' ? { fit: true } : null })
    assert.equal(masks.size, 0)
    assert.equal(line.dataset.growing, undefined)
    delete root.dataset.frozen
    root.dataset.motion = 'true'
    frame()
    tick(700)
    assert.equal(masks.size, 0)
  }
})

test('原图与数据图表不做遮罩，快讲不排队，撤回清理正在描画的关系', (t) => {
  const { frame, line, node, to, tick, masks } = stage(t)
  frame({ empty: true, id: 'root' })
  to.image = 'uploaded.png'
  frame()
  assert.equal(node.dataset.drawing, undefined)
  assert.equal(line.dataset.growing, 'play')
  frame({ empty: true, id: 'root' })
  assert.equal(masks.size, 0)
  delete to.image
  to.mark = { kind: 'series' }
  frame()
  assert.equal(node.dataset.drawing, undefined)
  frame({ empty: true, id: 'root' })
  delete to.mark
  frame()
  assert.equal(node.dataset.drawing, undefined)
  tick(2400)
  assert.equal(node.dataset.drawing, undefined)
})
