import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { directional, routeConnections } from '../src/fieldWires.js'
import { relationLabels } from '../src/engine/proposals.js'

// Use the same map drawing and detail click handlers as the viewer, with
// an in-memory channel and a minimal document. There is no browser or socket.
function viewer() {
  const element = tag => ({
    tag, children: [], dataset: {}, style: { setProperty() {} }, classList: { toggle() {} },
    clientWidth: 390, clientHeight: 720, offsetHeight: 24,
    get childElementCount() { return this.children.length },
    setAttribute(k, v) { this[k] = v },
    replaceChildren() { this.children = [] },
    append(node) { this.children.push(node) },
    querySelectorAll(name) { return this.children.filter(child => child.tag === name) },
  })
  const ids = { zoom: { firstElementChild: {}, lastElementChild: {} } }
  const byId = id => (ids[id] ||= element(id))
  const script = readFileSync(new URL('../server/mapViewer.js', import.meta.url), 'utf8')
    .replace(/^import .* from '\.\/(?:fieldWires|mapProtocol)\.js'$/gmu, '')
  let receive
  runInNewContext(script, {
    directional, routeConnections, connectMap: o => { receive = o.onMap },
    requestAnimationFrame: fn => fn(), ResizeObserver: class { observe() {} },
    document: {
      getElementById: byId, createElement: element, createElementNS: (_, tag) => element(tag),
      querySelector: byId, visibilityState: 'visible',
    },
  })
  return {
    feed: receive,
    near: () => ids.contents.querySelectorAll('article')[0]?.querySelectorAll('button')[0],
    select: id => ids.world.querySelectorAll('button').find(b => b.dataset.id === id).onclick({ detail: 0 }),
    path: () => ids.world.querySelectorAll('svg')[0]?.querySelectorAll('path')[0],
  }
}
const field = kind => ({
  nodes: [
    { id: 'left', label: '流量', x: 0, y: 0, w: 240, h: 130 },
    { id: 'right', label: '负载', x: 650, y: 0, w: 240, h: 130 },
  ],
  links: kind ? [{ from: 'left', to: 'right', kind, label: relationLabels[kind] || '关联' }] : [],
})
for (const kind of ['parallel','compare','related','reference','timeline','local',
  'cause','progress','condition','purpose','example','contains','support','rebut']) {
  test('手机详情与地图方向一致 · ' + kind, () => {
    const phone = viewer()
    phone.feed(field(kind))
    const arrow = ['cause','progress','condition','purpose','example','contains','support','rebut'].includes(kind)
    assert.equal(!!phone.path()['marker-end'], arrow)
    phone.select('left')
    const label = relationLabels[kind] || '关联'
    assert.equal(phone.near().textContent, (arrow ? '→ ' : '') + label + ' · 负载')
    phone.near().onclick()
    assert.equal(phone.near().textContent, (arrow ? '← ' : '') + label + ' · 流量')
  })
}
test('关系更正、撤下和黑屏后不能在详情保留原关系', () => {
  const phone = viewer()
  phone.feed(field('cause'))
  phone.select('right')
  assert.match(phone.near().textContent, /← 导致/)
  phone.feed(field('parallel'))
  assert.equal(phone.near().textContent, '并列 · 流量')
  phone.feed(field(null))
  assert.equal(phone.near(), undefined)
  phone.feed(field('support'))
  assert.match(phone.near().textContent, /← 支持/)
  phone.feed(null)
  assert.equal(phone.near(), undefined)
  assert.equal(phone.path(), undefined)
  phone.feed(field('related'))
  assert.equal(phone.near(), undefined)
  phone.select('left')
  assert.equal(phone.near().textContent, '关联 · 负载')
})
