import test from 'node:test'
import assert from 'node:assert/strict'
import { observeDrawing, visibleRelation } from '../src/fieldDrawing.js'
import { setEconomy } from '../src/fieldPower.js'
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
  const originalDevice = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { hardwareConcurrency: 8 } })
  t.after(() => {
    if (originalDevice) Object.defineProperty(globalThis, 'navigator', originalDevice)
    else delete globalThis.navigator
  })
  let now = 100
  t.mock.method(performance, 'now', () => now)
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
  const parent = make('root')
  const layer = {
    dataset: {},
    querySelectorAll: selector => selector === '[data-path],[data-caption]' ? [line]
      : selector === '.field-node[data-id]' ? [parent, node] : [node],
    querySelector: () => line,
    contains: () => true,
  }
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
      engineVersion: options.engine,
      revision: options.revision ?? 2,
      speakerId: options.speaker,
      sessionSection: options.section,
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
    const input = {
      width: 520,
      height: 360,
      view: { x: options.x || 0, y: 0 },
      scale: 1,
      world,
      settled: options.settled ?? true,
      mode: options.view,
      inkArrival: options.target,
    }
    drawing.camera(input)
    return input
  }
  return { drawing, line, layer, node, masks, root, media, frame, edge, to, doc,
    tick(ms) { now += ms; t.mock.timers.tick(ms) },
  }
}

function follow(t) {
  const scene = stage(t)
  const { line, layer, edge, frame } = scene
  const tips = []
  const spine = { getAttribute: () => edge.d, parentNode: { append: el => tips.push(el) } }
  line.querySelector = sel => sel === '[data-mind-spine]' ? spine : null
  edge.kind = 'local'
  line.dataset.path = '0'
  layer.dataset.following = ''
  frame({ empty: true, id: 'root', engine: 2 })
  const pan = (x = 0, end = 0) => frame({
    settled: false, engine: 2, x, target: { view: { x: end, y: 0 }, scale: 1 },
  })
  return { ...scene, pan, tips }
}

test('跟随镜头的末段，两端都在可读区域才落笔，移出或落点被裁时继续等', (t) => {
  const { pan, frame, masks, tips, tick, node, line } = follow(t)
  pan(-175, 0)
  assert.equal(line.dataset.arriving, '')
  pan(-80, 145)
  assert.equal(line.dataset.arriving, undefined)
  assert.equal(masks.size, 0)
  assert.equal(line.dataset.growing, 'wait')
  pan(-60, 0)
  assert.equal(masks.size, 1)
  assert.equal(line.dataset.growing, 'play')
  assert.equal(tips[0].class, 'mind-touch')
  tick(240)
  pan(-30, 0)
  frame({ engine: 2 })
  assert.equal(tips.length, 1)
  assert.equal(node.dataset.drawing, 'wait')
  tick(390)
  assert.equal(masks.size, 0)
  assert.equal(node.dataset.drawing, 'play')
})

test('画笔先抵达，保持成线，镜头停稳才画贴图', (t) => {
  const { pan, frame, node, tick, masks, tips } = follow(t)
  pan()
  tick(860)
  assert.equal(tips.length, 1)
  assert.equal(node.dataset.drawing, 'wait')
  frame({ engine: 2 })
  assert.equal(node.dataset.drawing, 'play')
  assert.equal(masks.size, 0)
})

test('刚起笔时改变取景，撤去蒙版和笔尖，返场不重播', (t) => {
  const { pan, frame, tick, line, node, masks, tips } = follow(t)
  pan()
  tick(90)
  pan(0, 240)
  assert.equal(line.dataset.growing, undefined)
  assert.equal(node.dataset.drawing, undefined)
  assert.equal(masks.size, 0)
  frame({ engine: 2 })
  tick(880)
  assert.equal(tips.length, 1)
  assert.equal(node.dataset.drawing, undefined)
})

test('跟随镜头尊重减少动态设置', (t) => {
  const { media, pan, tips, node } = follow(t)
  media.matches = true
  media.dispatchEvent(new Event('change'))
  pan()
  assert.equal(tips.length, 0)
  assert.equal(node.dataset.drawing, undefined)
})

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

for (const skip of ['reduce', 'hidden', 'manual', 'off', 'frozen']) {
  test('简洁演讲等待交接时中断，不补播旧线与旧图，下一次新内容可继续 · ' + skip, (t) => {
    const { drawing, root, media, doc, frame, tick, masks, node, edge } = stage(t)
    frame({ empty: true, id: 'root' })
    const reserved = frame({ id: 'root', speaker: 'leaf' })
    if (skip === 'reduce') {
      for (const flag of [true, false]) {
        media.matches = flag
        media.dispatchEvent(new Event('change'))
      }
    } else if (skip === 'hidden') {
      for (const flag of [true, false]) {
        doc.hidden = flag
        doc.dispatchEvent(new Event('visibilitychange'))
      }
    } else if (skip === 'manual') {
      drawing.camera({ ...reserved, mode: { fit: true } })
    } else {
      if (skip === 'off') root.dataset.motion = 'false'
      else root.dataset.frozen = ''
      drawing.finishAll()
      root.dataset.motion = 'true'
      delete root.dataset.frozen
    }
    frame()
    assert.equal(masks.size, 0)
    assert.equal(node.dataset.drawing, undefined)
    tick(1500)
    edge.version = 3
    node.art.dataset.motif = 'calendar'
    frame({ revision: 3 })
    assert.equal(masks.size, 1)
    tick(570)
    assert.equal(node.dataset.drawing, 'play')
    tick(550)
    assert.equal(node.dataset.drawing, undefined)
  })
}

test('切段和旧点回访不重演，下一次由发言新增的图仍然可画', (t) => {
  const { frame, tick, masks, node } = stage(t)
  frame({ section: 1 })
  tick(2000)
  frame({ section: 0, empty: true, id: 'root' })
  tick(2000)
  frame({ section: 1 })
  assert.equal(masks.size, 0)
  assert.equal(node.dataset.drawing, undefined)
  node.art.dataset.motif = 'calendar'
  frame({ section: 1, revision: 3 })
  assert.equal(node.dataset.drawing, 'play')
})

test('切段遇到没有见过的旧关系不补播，之后同段新关系仍能生长', (t) => {
  const { frame, tick, masks, node, edge } = stage(t)
  frame({ section: 0, empty: true, id: 'root' })
  tick(1400)
  frame({ section: 1 })
  assert.equal(masks.size, 0)
  assert.equal(node.dataset.drawing, undefined)
  tick(1400)
  edge.version = 3
  frame({ section: 1, revision: 3 })
  assert.equal(masks.size, 1)
})

test('低耗只省略图片蒙版，保留原始文字和连线，退出时不补播', (t) => {
  const { frame, tick, masks, node, to } = stage(t)
  t.after(() => setEconomy(false))
  setEconomy(true)
  frame({ empty: true, id: 'root' })
  to.generated = true
  to.image = 'illustration.png'
  node.art.tagName = 'IMG'
  node.art.complete = false
  node.art.getAttribute = key => key === 'src' ? to.image : null
  const input = frame()
  assert.equal(masks.size, 1)
  assert.equal(node.dataset.drawing, undefined)
  assert.equal(node.art.dataset.sketch, undefined)
  assert.equal(input.world.byId.get('leaf').image, 'illustration.png')
  tick(570)
  setEconomy(false)
  frame()
  assert.equal(masks.size, 0)
  assert.equal(node.dataset.drawing, undefined)
})

test('图片解码未完成时开启低耗或素材失效，不留半幅，也不等迟到的加载事件', (t) => {
  const { frame, tick, node, to, masks } = stage(t)
  t.after(() => setEconomy(false))
  frame({ empty: true, id: 'root' })
  to.generated = true
  node.art.tagName = 'IMG'
  node.art.complete = false
  node.art.getAttribute = key => key === 'src' ? to.image : null
  for (const exit of ['error', 'economy']) {
    to.image = exit + '.png'
    frame()
    if (masks.size) tick(570)
    assert.equal(node.dataset.drawing, 'wait')
    if (exit === 'error') node.art.dispatchEvent(new Event('error'))
    else setEconomy(true)
    assert.equal(node.dataset.drawing, undefined)
    assert.equal(node.art.dataset.sketch, undefined)
    setEconomy(false)
    node.art.dispatchEvent(new Event('load'))
    tick(1500)
    assert.equal(node.dataset.drawing, undefined)
    assert.equal(masks.size, 0)
  }
})

test('视口在落笔时被压缩，即使没有重建世界也必须立即还原终态', (t) => {
  const { frame, drawing, node, masks, line, tick } = stage(t)
  frame({ empty: true, id: 'root' })
  const camera = frame()
  assert.equal(masks.size, 1)
  drawing.camera({ ...camera, width: 200 })
  assert.equal(masks.size, 0)
  assert.equal(line.dataset.growing, undefined)
  assert.equal(node.dataset.drawing, undefined)
  drawing.camera(camera)
  tick(1500)
  assert.equal(masks.size, 0)
  assert.equal(node.dataset.drawing, undefined)
})

test('缺少绘制遮罩的容器时仍可显示原始关系，后续手绘正常', (t) => {
  const { frame, masks, node, line, tick } = stage(t)
  frame({ empty: true, id: 'root' })
  line.ownerSVGElement.querySelector = () => null
  frame()
  assert.equal(masks.size, 0)
  assert.equal(line.dataset.growing, undefined)
  assert.equal(node.dataset.drawing, 'play')
  tick(550)
  assert.equal(node.dataset.drawing, undefined)
})

test('临时移出后回到旧点不会重放已见的画，也不保留等待中的旧图', (t) => {
  const { frame, tick, node, masks } = stage(t)
  frame()
  for (const id of ['root', 'leaf']) {
    tick(1600)
    frame({ empty: true, id })
    tick(1600)
    frame()
    assert.equal(masks.size, 0)
    assert.equal(node.dataset.drawing, undefined)
  }
  node.art.dataset.motif = 'book'
  frame({ revision: 3 })
  assert.equal(node.dataset.drawing, 'play')
})

test('刚跨过分段边界的新发言仍可生长，字幕收窄可见区时不能只画一个端点', (t) => {
  const { frame, drawing, tick, masks, node } = stage(t)
  frame({ section: 0, empty: true, id: 'root' })
  const first = frame({ section: 1, revision: 3 })
  assert.equal(masks.size, 1)
  drawing.camera({ ...first, height: 82, captionHeight: 278 })
  assert.equal(masks.size, 0)
  drawing.camera(first)
  tick(570)
  assert.equal(node.dataset.drawing, undefined)
})

test('快讲没有待播序列，快讲结束后下一处新的主动作仍然完整', (t) => {
  const { frame, node, line, edge, masks, tick, to } = stage(t)
  frame({ empty: true, id: 'root' })
  for (let i = 0; i < 20; i++) {
    edge.to = node.dataset.id = to.id = 'n' + i
    frame({ revision: 3 + i })
    assert.ok(masks.size <= 1)
    tick(90)
  }
  tick(1200)
  assert.equal(masks.size, 0)
  assert.equal(line.dataset.growing, undefined)
  assert.equal(node.dataset.drawing, undefined)
  edge.to = node.dataset.id = to.id = 'later'
  frame({ revision: 23 })
  assert.equal(masks.size, 1)
  tick(570)
  assert.equal(node.dataset.drawing, 'play')
  tick(550)
  assert.equal(node.dataset.drawing, undefined)
})

test('详细档切到后台会清除待画和进行中的动作，低耗时图片直接落稳', (t) => {
  const { frame, tick, node, doc } = stage(t, 'classic')
  t.after(() => setEconomy(false))
  frame()
  tick(45)
  assert.equal(node.dataset.drawing, 'play')
  doc.hidden = true
  doc.dispatchEvent(new Event('visibilitychange'))
  assert.equal(node.dataset.drawing, undefined)
  node.art.dataset.motif = 'book'
  frame()
  doc.hidden = false
  doc.dispatchEvent(new Event('visibilitychange'))
  frame()
  tick(45)
  assert.equal(node.dataset.drawing, undefined)
  setEconomy(true)
  node.art.tagName = 'IMG'
  node.art.dataset.motif = 'illustration'
  node.art.complete = false
  frame()
  assert.equal(node.dataset.drawing, undefined)
  setEconomy(false)
  frame()
  assert.equal(node.dataset.drawing, undefined)
})
