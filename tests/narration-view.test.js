import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldController, insideFrame, narrationView, resolveFieldView } from '../src/fieldCamera.js'
import { enclose, layoutField, stabilizeField } from '../src/fieldLayout.js'

test('实排摘录逐条长出，沿同一根分枝露出最近两条发言和真实连线', () => {
  let graph
  for (let n = 1; n <= 3; n++) {
    const items = Array.from({ length: n }, (_, i) => ({
      id: 'p' + (i + 1),
      text: '探测器发回清晰的地表照片，照片上可见多条古老河道。',
    }))
    graph = stabilizeField(
      {
        engineVersion: 2,
        revision: n,
        theme: 'ink',
        narrated: true,
        activeId: 'p' + n,
        branches: [{ id: 'hub', label: '片段 1', groups: [{ items }] }],
      },
      graph,
    )
    const world = { ...layoutField(graph), narration: true }
    const view = narrationView(world, 1440, 755, null, 'p' + (n - 1))
    const ids = ['hub', 'p' + n]
    if (n > 1) ids.push('p' + (n - 1))
    for (const id of ids) assert.ok(insideFrame(world.byId.get(id), view, 1440, 755))
    const edges = world.wires.filter((e) => ids.includes(e.from) && ids.includes(e.to))
    assert.equal(edges.length, ids.length - 1)
    assert.ok(edges.flatMap((edge) => edge.bounds).every((node) => insideFrame(node, view, 1440, 755)))
  }
})

function board(activeId = 'c') {
  const nodes = [
    { id: 'hub', owner: 'hub', kind: 'core', x: 140, y: 115, w: 182, h: 72 },
    ...['a', 'b', 'c'].map((id, i) => ({
      id,
      kind: 'note',
      owner: 'hub',
      linkTo: 'hub',
      font: 31,
      x: 603,
      y: 115 + (i - 1) * 296,
      w: 560,
      h: 260,
    })),
    { id: 'far', owner: 'far', kind: 'core', x: 4200, y: 3650, w: 178, h: 71 },
    { id: 'far-note', owner: 'far', linkTo: 'far', kind: 'note', x: 4670, y: 3650, w: 560, h: 246 },
  ]
  const wires = nodes
    .filter((n) => n.linkTo)
    .map((n) => ({
      from: n.linkTo,
      to: n.id,
      kind: 'local',
      bounds: [{ x: n.x - 324, y: n.y, w: 90, h: 18 }],
    }))
  return {
    narration: true,
    revision: 1,
    engineVersion: 2,
    activeId,
    nodes,
    byId: new Map(nodes.map((n) => [n.id, n])),
    wires,
    extent: enclose(nodes),
    companions: [],
  }
}

test('当前项与真实父节点及前一相邻项同框，跨分支不缩成全景', () => {
  const world = board()
  for (const [w, h] of [
    [1440, 755],
    [1920, 960],
    [1000, 670],
    [390, 686],
  ]) {
    const view = narrationView(world, w, h, null, 'b')
    for (const id of ['hub', 'b', 'c']) assert.ok(insideFrame(world.byId.get(id), view, w, h), id)
    assert.ok(!insideFrame(world.byId.get('far'), view, w, h))
    for (const e of world.wires.filter((e) => ['b', 'c'].includes(e.to)))
      assert.ok(insideFrame(e.bounds[0], view, w, h))
    const shifted = { ...view, x: view.x + 1 }
    assert.equal(narrationView(world, w, h, shifted, 'b'), shifted)
    const fit = resolveFieldView(world, { fit: true }, w, h, view)
    assert.ok(world.nodes.every((n) => insideFrame(n, fit, w, h, 1.001)))
    const manual = { x: 45, y: -21, k: 1.4 }
    assert.equal(resolveFieldView(world, manual, w, h, view), manual)
  }
})

test('开场节点在画面中央，子分组优先于远处的上级主题', () => {
  const root = { id: 'root', opening: true, x: -42, y: 54, w: 940, h: 270 }
  const view = narrationView({ nodes: [root], byId: new Map([['root', root]]) }, 1280, 720)
  assert.equal(view.x, root.x)
  assert.equal(view.y, root.y)
  const world = board()
  const leaf = world.byId.get('far-note')
  leaf.owner = 'hub'
  leaf.inside = 'far'
  leaf.linkTo = null
  world.activeId = leaf.id
  const close = narrationView(world, 1440, 750, null, 'c')
  assert.ok(insideFrame(world.byId.get('far'), close, 1440, 750))
  assert.ok(!insideFrame(world.byId.get('hub'), close, 1440, 750))
})

test('实控镜头在远分支间连续飞行，保持图层可见，全程无需透明切场', (t) => {
  let camera
  t.after(() => camera?.destroy())
  let time = 0
  t.mock.method(performance, 'now', () => time)
  const frames = new Set()
  const apiMocks = {
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    requestAnimationFrame: (fn) => {
      frames.add(fn)
      return fn
    },
    cancelAnimationFrame: (fn) => frames.delete(fn),
    matchMedia: () => ({ matches: false }),
  }
  for (const [key, value] of Object.entries(apiMocks)) {
    const prior = globalThis[key]
    globalThis[key] = value
    t.after(() => (prior === undefined ? delete globalThis[key] : (globalThis[key] = prior)))
  }
  const root = { clientWidth: 1440, clientHeight: 755, style: {}, removeEventListener() {} }
  const layer = { style: { setProperty() {} }, dataset: {}, querySelectorAll: () => [] }
  const shots = []
  camera = fieldController(
    root,
    layer,
    {},
    {
      interactive: false,
      onCamera: (info) => shots.push({ ...info, alpha: Number(layer.style.opacity || 1) }),
    },
  )
  camera.update(board(), null, true)
  camera.update(board('far-note'), null, true)
  for (let i = 0; i < 120 && frames.size; i++) {
    time += 1000 / 60
    for (const fn of [...frames]) {
      frames.delete(fn)
      fn(time)
    }
  }
  assert.ok(shots.length > 20)
  assert.ok(shots.every((s) => s.alpha === 1 && Number.isFinite(s.view.x)))
  assert.ok(Math.min(...shots.map((s) => s.scale)) < Math.min(shots[0].scale, shots.at(-1).scale))
  assert.ok(shots.at(-1).settled)
  assert.ok(insideFrame(shots.at(-1).world.byId.get('far'), shots.at(-1).view, 1440, 755))
})

test('时间虚线只串起紧邻的可见片段，不能跳过空号或代替语义关系', () => {
  const graph = {
    engineVersion: 2,
    theme: 'ink',
    narrated: true,
    branches: [1, 2, 4, 5].map((i) => ({
      id: 'b' + i,
      label: '片段 ' + i,
      groups: [{ items: [{ id: 'p' + i, text: '这段来自现场发言' }] }],
    })),
    links: [{ from: 'b4', to: 'b5', kind: 'reference', label: '同谈' }],
  }
  const lines = (g) =>
    layoutField(g)
      .wires.filter((w) => w.kind === 'timeline')
      .map((e) => [e.from, e.to, e.label])
  assert.deepEqual(lines(graph), [['b1', 'b2', '']])
  assert.deepEqual(lines({ ...graph, narrated: false }), [])
  assert.deepEqual(lines({ ...graph, theme: 'night' }), [])
  assert.equal(graph.links.length, 1)
})

test('场景关闭、访谈与长段落沿用适配正文的面板，保留真实先后关系', () => {
  const long = '文本内容'.repeat(14)
  const graph = {
    engineVersion: 2,
    narrated: true,
    theme: 'ink',
    branches: [1, 2, 3].map((i) => ({
      id: 't' + i,
      label: '片段 ' + i,
      groups: [{ items: [{ id: 'p' + i, text: i === 1 ? long : '现场发言', detail: long }] }],
    })),
    links: [{ from: 't1', to: 't2', kind: 'sequence', label: '随后' }],
  }
  const normal = layoutField({ ...graph, narrated: false })
  const live = layoutField(graph)
  assert.equal(normal.byId.get('p1').h, live.byId.get('p1').h)
  assert.equal(live.wires.find((e) => e.kind === 'sequence').label, '随后')
  assert.equal(live.wires.find((e) => e.kind === 'timeline').from, 't2')
  for (const map of [
    layoutField(graph, { scenes: false }),
    layoutField({ ...graph, sceneMode: 'interview' }),
    layoutField({ ...graph, sceneMode: 'debate' }),
  ]) {
    assert.ok(!map.narration)
    assert.equal(
      map.wires.some((e) => e.kind === 'timeline'),
      false,
    )
    assert.equal(map.byId.get('p2').w, normal.byId.get('p2').w)
  }
})

test('被收进章节的编号片段继续使用原位动画所需的空间', () => {
  const group = { id: 'g', label: '片段 15', items: [{ id: 'p', text: '打开手机看数据' }] }
  const graph = {
    engineVersion: 2,
    narrated: true,
    theme: 'ink',
    branches: [{ id: 'b', label: '本地资料', groups: [group] }],
  }
  const note = layoutField(graph).byId.get('p')
  assert.ok(note.narratedExcerpt)
  assert.equal(note.w, 568)
  assert.equal(note.inside, 'g')
  assert.equal(note.linkTo, 'g')
  assert.equal(layoutField(graph, { scenes: false }).byId.get('p').narratedExcerpt, undefined)
})

test('重选首项后再次渲染，两条同级短句和来线仍能一起看清', () => {
  // Real card geometry. The second render has already forgotten the previous id.
  const world = board('a')
  const [owner, one, two] = world.nodes
  Object.assign(owner, { x: 927.5, y: 256, w: 193, h: 72 })
  for (const [i, row] of [one, two].entries()) {
    Object.assign(row, { x: 445, y: 123.5 + 265 * i, w: 568, h: 230, font: 32 })
  }
  world.nodes = [owner, one, two]
  world.byId = new Map(world.nodes.map(node => [node.id, node]))
  world.wires = [one, two].map(row => ({
    from: owner.id, to: row.id, kind: 'local', bounds: [{ x: 797, y: row.y, w: 110, h: 12 }],
  }))
  for (const [w, h] of [[1280, 669], [1920, 948], [900, 584], [480, 740]]) {
    const before = narrationView(world, w, h, null, two.id)
    const again = narrationView(world, w, h, before, one.id)
    for (const rect of [...world.nodes, ...world.wires.flatMap(e => e.bounds)]) {
      assert.ok(insideFrame(rect, again, w, h), JSON.stringify({ w, h, rect }))
    }
    assert.deepEqual(again, before)
    two.y += 5000
    const distant = narrationView(world, w, h, null, one.id)
    assert.ok(insideFrame(one, distant, w, h))
    assert.ok(!insideFrame(two, distant, w, h))
    two.y -= 5000
  }
})
