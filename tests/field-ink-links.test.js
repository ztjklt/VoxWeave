import test from 'node:test'
import assert from 'node:assert/strict'
import { inkLinks } from '../src/fieldInkLinks.js'

const directed = new Set(['cause', 'progress', 'sequence', 'condition', 'support', 'rebut',
  'application', 'contains', 'example', 'input', 'defines', 'purpose'])
const edge = (kind, label, extra = {}) => ({
  from: 'a', to: 'b', kind, label,
  points: [{ x: 0, y: 0 }, { x: 210, y: 0 }], d: 'M0 0 L210 0',
  caption: { x: 105, y: 0, w: 23 * label.length + 35, h: 42 }, ...extra,
})
const make = (...wires) => ({
  engineVersion: 2, wires, byId: new Map([['a', { id: 'a' }], ['b', { id: 'b' }]]),
})
const render = (world, focus = 'b', dim = () => false) => inkLinks(world, focus, directed, dim)

test('only the already routed public relation is styled, with its real direction', () => {
  const w = make(edge('local', ''), edge('cause', '导致'), edge('sequence', '步骤'),
    edge('progress', '先后'), edge('compare', '前后对照'), edge('parallel', '并列'))
  const before = structuredClone(w)
  const links = render(w)
  assert.deepEqual(links.map((l) => l?.tone), [undefined, 'cause', 'flow', 'flow', 'pair', 'pair'])
  assert.deepEqual(links.map((l) => !!l?.tip), [false, true, true, true, false, false])
  assert.notEqual(links[1].tip, links[2].tip)
  assert.deepEqual(w, before)
  assert.deepEqual(inkLinks(w, 'a', new Set(['compare', 'parallel']), () => false), Array(6).fill(null))
})

test('valid public producer variants do not introduce a new label or direction', () => {
  const w = make(...['共同点', '对比', '对照'].map((s) => edge('compare', s)),
    edge('sequence', '先后'), edge('condition', '条件'), edge('rebut', '反驳'),
    edge('support', '支持', { caption: null }))
  const links = render(w)
  assert.deepEqual(links.map((l) => l.tone), ['pair', 'pair', 'pair', 'flow', 'detail', 'rebut', 'detail'])
  for (const l of links) assert.deepEqual(Object.keys(l).sort(), ['near', 'short', 'tip', 'tone'])
})

test('never promotes adjacency, navigation, unstated, mismatched or hidden claims', () => {
  const w = make(edge('local', '导致'), edge('timeline', '先后'), edge('reference', '回应'),
    edge('related', '关联'), edge('constructor', '步骤'), edge('cause', '先后'), edge('cause', ''),
    edge('compare', '并列'), edge('cause', '导致', { implicit: true }),
    edge('input', '变量', { label: '' }), edge('compare', '对照', { verified: false }))
  assert.ok(render(w).every((l) => l === null))
  assert.deepEqual(render({ ...w, engineVersion: 1 }), [])
})

test('require both live endpoints, no alias lookup, no hidden or revoked state', () => {
  for (const restriction of [{ hidden: true }, { public: false }, { private: true }, { visible: false },
    { withdrawn: true }, { revoked: true }, { manual: true }, { pending: true }, { temporary: true },
    { draft: true }, { suppressed: true }, { status: 'pending' }, { verified: false }]) {
    for (const part of ['a', 'b', 'edge']) {
      const w = make(edge('cause', '导致'))
      Object.assign(part === 'edge' ? w.wires[0] : w.byId.get(part), restriction)
      assert.deepEqual(render(w), [null])
    }
  }
  const w = make(edge('cause', '导致'))
  w.byId.delete('b')
  assert.deepEqual(render(w), [null])
  w.byId.set('b', { id: 'replacement' })
  assert.deepEqual(render(w), [null])
})

test('focus adds weight only on a non-peripheral endpoint, without consulting evidence', () => {
  const w = make(edge('cause', '导致', { status: 'confirmed' }))
  for (const [obj, key] of [[w, 'connections'], [w, 'bridge'], [w.wires[0], 'statement'],
    [w.byId.get('a'), 'label'], [w.byId.get('b'), 'text']])
    Object.defineProperty(obj, key, { get() { throw Error('unexpected read') } })
  assert.equal(render(w, 'a')[0].near, true)
  assert.equal(render(w, 'b')[0].near, true)
  assert.equal(render(w, 'z')[0].near, undefined)
  assert.equal(render(w, 'b', () => true)[0].near, undefined)
  w.wires.length = 0
  assert.deepEqual(render(w), [])
})

test('a short final bend or close caption gets a compact tip, no spare slot creates no text', () => {
  const w = make(edge('cause', '导致'), edge('cause', '导致', { caption: null }),
    edge('cause', '导致', { caption: { x: 151, y: 0, w: 81, h: 42 } }),
    edge('sequence', '步骤', { points: [{ x: 0, y: 0 }, { x: 210, y: 0 }, { x: 210, y: 18 }],
      d: 'M0 0 L203 0 Q210 0 210 7 L210 18' }))
  const links = render(w)
  assert.deepEqual(links.map((l) => l.short), [false, false, true, true])
  assert.notEqual(links[0].tip, links[2].tip)
  assert.equal(w.wires[1].caption, null)
})

test('malformed, collapsed and undersized geometry retains original treatment', () => {
  for (const change of [{ points: [] }, { points: [{ x: 0, y: 0 }, { x: NaN, y: 0 }] },
    { points: [{ x: 1, y: 0 }, { x: 1, y: 0 }] }, { from: 'b' }, { d: '' },
    { caption: { x: 105, y: 0, w: 62, h: 42 } }, { caption: { x: 0, y: 0, w: Infinity, h: 42 } }])
    assert.deepEqual(render(make(edge('cause', '导致', change))), [null])
})
