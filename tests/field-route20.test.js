import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldController, insideFrame, narrationView, resolveFieldView } from '../src/fieldCamera.js'
import { continuousScale } from '../src/continuousCanvas.js'
import { enclose, layoutField, stabilizeField } from '../src/fieldLayout.js'

function sequence() {
  let graph
  const branches = []
  return ['大家先在门口集合。', '等人到齐了，我们再沿着岸边往前走。', '前方有一座小桥。'].map((text, i) => {
    const id = 'n' + i
    branches.push({ id: 'b' + i, label: '片段 ' + (i + 1), groups: [{ items: [{ id, text, role: 'claim' }] }] })
    graph = stabilizeField({ engineVersion: 2, revision: i + 1, narrated: true, theme: 'ink', sceneMode: 'talk',
      activeId: id, branches: branches.slice(), links: [] }, graph)
    return layoutField(graph, { simpleMotion: true })
  })
}

test('小窗跨分支仅移动到整卡安全区，字号、原点位、回访和自由视角不变', () => {
  const [a, b] = sequence()
  const original = structuredClone(b.nodes)
  const w = 655, h = 400
  const start = narrationView(a, w, h)
  const next = narrationView(b, w, h, start, a.activeId, 29)
  const scale = continuousScale(next, w, h)
  const distance = v => Math.hypot((v.x - start.x) / w, (v.y - start.y) / h)
  assert.ok(distance(next) < distance(narrationView(b, w, h)))
  assert.ok(distance(next) * scale < 1 && 29 * scale >= 16 - 1e-8)
  for (const id of ['n1', 'b1']) assert.ok(insideFrame(b.byId.get(id), next, w, h))
  assert.equal(narrationView(b, w, h, next, b.activeId, 29), next)
  const manual = { x: -80, y: 900, k: 1.4 }
  assert.equal(resolveFieldView(b, manual, w, h, next), manual)
  const focus = { focusId: a.activeId }
  assert.deepEqual(resolveFieldView(b, focus, w, h, next), resolveFieldView(b, focus, w, h))
  assert.deepEqual(b.nodes, original)
})

test('相邻两支能同框时保留前句，重复发布不折返，远处共同标题不引起绕行', t => {
  const w = 872, h = 525
  const [, before, after] = sequence()
  // Two neighbouring branches of one wide tree, with their shared root far to the left.
  function grouped(map) {
    const root = { id: 'top', kind: 'core', owner: 'top', x: -3500, y: 500, w: 180, h: 64, font: 32 }
    const nodes = [root, ...map.nodes.map(n => n.kind === 'core'
      ? { ...n, kind: 'group', owner: root.id, linkTo: root.id } : { ...n, owner: root.id })]
    return { ...map, nodes, byId: new Map(nodes.map(n => [n.id, n])), extent: enclose(nodes) }
  }
  let time = 0, camera
  t.after(() => camera?.destroy())
  const frames = new Set(), shots = []
  t.mock.method(performance, 'now', () => time)
  for (const [name, value] of Object.entries({
    ResizeObserver: class { observe() {} disconnect() {} },
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame(fn) { frames.add(fn); return fn },
    cancelAnimationFrame(fn) { frames.delete(fn) },
  })) {
    const old = globalThis[name]
    globalThis[name] = value
    t.after(() => old === undefined ? delete globalThis[name] : (globalThis[name] = old))
  }
  const root = { clientWidth: w, clientHeight: h, dataset: { simpleMotion: 'true', texture: 'plain' }, removeEventListener() {} }
  const layer = { dataset: {}, style: { setProperty() {} }, querySelectorAll: () => [] }
  camera = fieldController(root, layer, {}, { onCamera(info) {
    assert.equal(layer.dataset.transfer, undefined)
    shots.push(info)
  } })
  const next = grouped(after)
  camera.update(grouped(before))
  camera.update(next)
  for (; time < 1100 && frames.size;) {
    time += 16
    for (const fn of [...frames]) { frames.delete(fn); fn(time) }
    if (time === 96) camera.update({ ...next, revision: 4 })
  }
  assert.ok(shots.length > 5 && shots.at(-1).settled)
  for (const { view } of shots) assert.ok(insideFrame(next.byId.get('n1'), view, w, h, 1))
  const anchorX = shot => (next.byId.get('n1').x - shot.view.x) * shot.scale
  assert.ok(Math.abs(anchorX(shots.at(-1)) - anchorX(shots[0])) < 1e-7)
  assert.ok(insideFrame(next.byId.get('n2'), camera.current.view, w, h))
  const back = { ...next, revision: 5, activeId: before.activeId }
  camera.update(back, null, false)
  assert.deepEqual(camera.current.view, narrationView(back, w, h))
  camera.update({ ...next, revision: 6 })
  assert.ok(frames.size > 0)
  const manual = { x: 100, y: -500, k: 1.6 }
  camera.update({ ...next, revision: 7 }, manual)
  assert.deepEqual(camera.current.view, manual)
  assert.equal(frames.size, 0)
})
