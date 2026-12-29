import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fieldIndex, indexBounds, indexPage, indexPins, locationPins } from '../src/fieldIndex.js'

function publicLayout(count) {
  const nodes = [], byId = new Map()
  function add(n) {
    const x = (nodes.length % 17) * 500, y = Math.floor(nodes.length / 17) * 190
    const node = { x, y, w: 420, h: 160, font: 26, cue: nodes.length, ...n }
    nodes.push(node)
    byId.set(node.id, node)
  }
  for (let i = 0; i < count; i++) {
    const owner = 'b' + i
    add({ id: owner, owner, label: '片段 ' + (i + 1), kind: 'core' })
    add({ id: 'p' + i, owner, label: '入口设在连廊东侧', kind: 'note' })
  }
  const current = { id: 'p' + (count - 1) }, previous = { id: 'p' + (count - 2) }
  return {
    world: { nodes, byId, engineVersion: 2, extent: { x: 4000, y: 665, w: 8600, h: 1700 } },
    orientation: { current, previous },
  }
}

for (const width of [320, 360, 375, 390, 392, 425, 439, 440, 512]) {
  test('Reading and switching returns to the public chapter at ' + width + ' CSS px', () => {
    for (const count of [2, 7, 8, 19, 28, 29, 64]) {
      const { world, orientation } = publicLayout(count)
      for (const height of [224, 308, 453, 616]) {
        const frame = { width, height, top: 0 }
        const plan = fieldIndex(world, frame, orientation)
        assert.ok(plan)
        assert.equal(plan.rows.length, count)
        assert.equal(plan.room + plan.map, width)
        assert.ok(plan.type >= 14 && plan.room >= plan.type * 17 && plan.map >= plan.type * 5.5)
        const bounds = indexBounds(world, width, height, orientation)
        assert.ok(Math.abs(Math.min(width / bounds.w, height / bounds.h) - plan.scale) < 1e-7)
        for (const inset of [0, height / 3]) {
          const page = indexPage(plan, inset)
          assert.equal(page.hidden, false)
          const active = page.rows.slice(page.page * page.count, (page.page + 1) * page.count)
          assert.ok(active.some(row => row.current))
          const pins = indexPins(world, page, active, orientation)
          assert.equal(pins.length, active.length)
          const [a, b] = locationPins(world, page, orientation)
          assert.ok(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) >= a.radius + b.radius)
          for (const pin of pins) {
            assert.ok(pin.x >= pin.w / 2 && pin.x + pin.w / 2 <= page.map)
            assert.ok(pin.y >= pin.h / 2 && pin.y + pin.h / 2 <= page.height)
          }
        }
      }
      world.byId.get(orientation.current.id).withdrawn = true
      assert.equal(fieldIndex(world, { width, height: 500, top: 0 }, orientation), undefined)
    }
  })
}
