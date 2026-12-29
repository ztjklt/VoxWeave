import assert from 'node:assert/strict'
import test from 'node:test'
import { arrivalGuard } from '../src/fieldArrival.js'

function stage() {
  const first = { dataset: { id: 'a' } }, next = { dataset: { id: 'b' } }
  const path = { dataset: { path: '0' } }, label = { dataset: { wire: '0' } }
  const layer = {
    dataset: { following: '' },
    querySelectorAll: selector => selector.startsWith('.') ? [first, next] : [path, label],
  }
  const flight = {
    view: { x: 0, y: 0 }, scale: 1, width: 400, height: 240,
    world: {
      engineVersion: 2,
      byId: new Map([
        ['a', { id: 'a', x: 0, y: 0, w: 120, h: 100 }],
        ['b', { id: 'b', x: 80, y: 115, w: 120, h: 100 }],
      ]),
      wires: [{ from: 'a', to: 'b', caption: { x: 35, y: 165, w: 70, h: 40 } }],
    },
  }
  const visible = () => [first, next, path, label].map(x => x.dataset.arriving == null)
  return { layer, flight, guard: arrivalGuard(layer), visible }
}

test('跟随平移时逐个核对整项及线端、线注释的可见范围', () => {
  const { flight, guard, visible } = stage()
  guard(flight)
  assert.deepEqual(visible(), [true, false, false, false])
  guard({ ...flight, view: { x: 0, y: 50 } })
  assert.deepEqual(visible(), [true, true, true, false])
  guard({ ...flight, view: { x: 0, y: 68 } })
  assert.deepEqual(visible(), [true, true, true, true])
  guard({ ...flight, view: { x: 0, y: 115 } })
  assert.deepEqual(visible(), [false, true, false, false])
})

test('撤回或更正后放弃旧世界的可见对象，不补回悬空端点', () => {
  const { flight, guard, visible } = stage()
  guard(flight)
  const revised = { ...flight.world, byId: new Map(flight.world.byId), wires: [] }
  revised.byId.delete('a')
  guard({ ...flight, world: revised, view: { x: 0, y: 115 } })
  assert.deepEqual(visible(), [false, true, false, false])
})

test('抵达、手动接管、阅读和卸载同步释放交接标记', () => {
  const { flight, guard, visible, layer } = stage()
  for (const prop of ['settled', 'mode', 'scene', 'departingReading']) {
    guard(flight)
    guard({ ...flight, [prop]: true })
    assert.deepEqual(visible(), [true, true, true, true], prop)
  }
  guard(flight)
  delete layer.dataset.following
  guard(flight)
  assert.deepEqual(visible(), [true, true, true, true])
  layer.dataset.following = ''
  guard(flight)
  guard()
  assert.deepEqual(visible(), [true, true, true, true])
})
