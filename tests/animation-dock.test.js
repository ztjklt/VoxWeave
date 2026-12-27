import test from 'node:test'
import assert from 'node:assert/strict'
import { chooseDock, dockCandidates, overlapArea, shouldShiftDock } from '../src/animationDock.js'

const viewport = { width: 1280, height: 720 }
const card = { width: 300, height: 270 }

test('with no map nodes, the animation settles in the default bottom-left corner', () => {
  const dock = chooseDock({ rects: [], viewport, card })
  assert.equal(dock.name, 'bottom-left')
  assert.equal(dock.overlap, 0)
  assert.equal(dock.left, 20)
  assert.equal(dock.top, 720 - 96 - 270)
})

test('the dock moves away from map nodes as the mind map grows', () => {
  const bottomLeft = { left: 20, top: 420, width: 300, height: 180 }
  const first = chooseDock({ rects: [bottomLeft], viewport, card })
  assert.notEqual(first.name, 'bottom-left')
  assert.equal(first.overlap, 0)

  const dense = [
    bottomLeft,
    { left: 900, top: 420, width: 340, height: 180 },
    { left: 20, top: 64, width: 260, height: 150 },
    { left: 900, top: 64, width: 340, height: 150 },
  ]
  const second = chooseDock({ rects: dense, viewport, card })
  assert.equal(second.overlap, 0, 'an untouched candidate remains')
  assert.ok(['mid-left', 'mid-right', 'bottom-center', 'top-center'].includes(second.name))
})

test('when every corner is occupied, the least-overlapping spot wins', () => {
  const cover = { left: 0, top: 0, width: 1280, height: 560 }
  const dock = chooseDock({ rects: [cover], viewport, card })
  assert.equal(dock.name, 'bottom-left')
  assert.ok(dock.overlap > 0)
  assert.equal(dock.overlap, overlapArea({ left: dock.left, top: dock.top, ...card }, cover))
})

test('a fine grid finds a real gap when all anchor docks touch a finished map', () => {
  const rects = [
    { left: 0, top: 64, width: 400, height: 560 },
    { left: 760, top: 64, width: 520, height: 560 },
    { left: 400, top: 64, width: 360, height: 200 },
  ]
  const anchors = dockCandidates(viewport, card)
  assert.ok(anchors.every((spot) => overlapArea({ ...spot, ...card }, rects[0]) > 0 || overlapArea({ ...spot, ...card }, rects[1]) > 0 || overlapArea({ ...spot, ...card }, rects[2]) > 0))
  const dock = chooseDock({ rects, viewport, card })
  assert.equal(dock.name, 'free')
  assert.equal(dock.overlap, 0, 'the card slides into the narrow blank strip')
  assert.ok(dock.left >= 400 && dock.left + card.width <= 760)
})

test('dock hysteresis avoids jitter between nearly identical positions', () => {
  const prev = { name: 'bottom-left', left: 20, top: 354, overlap: 0 }
  assert.equal(shouldShiftDock(prev, { name: 'bottom-left', left: 20, top: 354, overlap: 0 }), false)
  assert.equal(shouldShiftDock(prev, { name: 'bottom-right', left: 40, top: 354, overlap: 0 }), false)
  assert.equal(shouldShiftDock(prev, { name: 'bottom-right', left: 960, top: 354, overlap: 0 }), true)
  assert.equal(shouldShiftDock(prev, { name: 'free', left: 30, top: 360, overlap: 0 }), false)
  assert.equal(
    shouldShiftDock({ ...prev, overlap: 8000 }, { name: 'bottom-right', left: 40, top: 354, overlap: 0 }),
    true,
    'a large overlap reduction wins even at a nearby position',
  )
})

test('candidate docks stay inside safe viewport insets on small screens', () => {
  const small = { width: 420, height: 480 }
  for (const spot of dockCandidates(small, { width: 300, height: 270 })) {
    assert.ok(spot.left >= 20 && spot.left + 300 <= 420)
    assert.ok(spot.top >= 64 && spot.top + 270 <= 480 - 96)
  }
})
