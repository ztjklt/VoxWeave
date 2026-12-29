import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldController, fieldViewport, insideFrame } from '../src/fieldCamera.js'

function rehearsal(t) {
  let api
  t.after(() => api?.destroy())
  const mocks = {
    ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame() { throw Error('Closed-motion visits should settle synchronously') },
    cancelAnimationFrame() {},
  }
  for (const [key, fn] of Object.entries(mocks)) {
    const saved = globalThis[key]
    globalThis[key] = fn
    t.after(() => saved === undefined ? delete globalThis[key] : (globalThis[key] = saved))
  }
  const nodes = ['point', 'context', 'bottom'].map((id, i) => ({
    id, owner: id, kind: 'note', x: 0, y: i * 98, w: 400, h: 82, label: id, font: 30,
  }))
  const wires = nodes.slice(1).map((n, index) => ({
    from: nodes[index].id, to: n.id, terminus: true, kind: 'local',
    caption: { x: 225, y: n.y - 49, w: 30, h: 15 },
  }))
  const world = {
    engineVersion: 2, revision: 1, activeId: 'bottom', extent: { x: 0, y: 98, w: 500, h: 380 },
    nodes, byId: new Map(nodes.map(n => [n.id, n])), wires,
  }
  const element = dataset => ({
    dataset, hasAttribute() { return false },
    toggleAttribute(name, state) { if (name === 'data-edge') this.edge = state },
  })
  const cards = nodes.map(n => element({ id: n.id }))
  const captions = wires.map((_, i) => element({ wire: String(i) }))
  const paths = wires.map((_, i) => element({ path: String(i) }))
  const layer = {
    style: { setProperty() {} }, dataset: {},
    querySelectorAll(selector) {
      if (selector === '.field-node') return cards
      if (selector.startsWith('.field-node,')) return [...cards, ...captions]
      return [...paths, ...captions]
    },
  }
  const root = { clientWidth: 1920, clientHeight: 1080, style: {}, removeEventListener() {} }
  api = fieldController(root, layer, {}, { interactive: false })
  return {
    api, layer, world,
    clipped: () => [...cards, ...paths, ...captions].map(n => !!n.edge),
    render: (view, model = world) => api.update(model, view, false),
  }
}

test('点回旧论点保留整行邻居，裁掉半行和悬空的关系与线注释', t => {
  const { api, layer, world, render, clipped } = rehearsal(t)
  render({ focusId: 'point' })
  const { view, width, height } = api.current
  const crop = fieldViewport(view, width, height)
  const bottom = world.nodes.at(-1)
  assert.ok(!insideFrame(bottom, view, width, height, 1) && bottom.y - bottom.h / 2 < crop.y + crop.h / 2)
  assert.equal(layer.dataset.readingVisit, '')
  assert.equal(layer.dataset.following, undefined)
  assert.deepEqual(clipped(), [false, false, true, false, true, false, true])
  for (const destination of [
    { fit: true }, { ...view }, { region: crop }, { focusId: 'point', tour: true },
    { focusId: 'point', partEvent: 'one' }, { anchor: { primaryId: 'point', ids: ['point'] } },
  ]) {
    render(destination)
    assert.equal(layer.dataset.readingVisit, undefined)
    assert.ok(!clipped().some(Boolean))
    render({ focusId: 'point' })
    assert.equal(layer.dataset.readingVisit, '')
  }
})

test('原观点撤回后定位回全图，不再保留焦点标志与旧裁边', t => {
  const { api, layer, world, render, clipped } = rehearsal(t)
  render({ focusId: 'point' })
  const byId = new Map(world.byId)
  byId.delete('point')
  render({ focusId: 'point' }, { ...world, byId, nodes: world.nodes.slice(1), wires: [], revision: 2 })
  assert.deepEqual(api.current.mode, { fit: true })
  assert.equal(layer.dataset.readingVisit, undefined)
  assert.ok(!clipped().slice(0, 3).some(Boolean))
})
