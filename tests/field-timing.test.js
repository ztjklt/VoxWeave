import { test } from 'node:test'
import assert from 'node:assert/strict'
import { layoutField } from '../src/fieldLayout.js'
import { fieldController, insideFrame } from '../src/fieldCamera.js'
import { fieldOrientation } from '../src/fieldOrientation.js'
import { branchPoints, fieldIndex, indexBounds, indexPage, indexPins, indexTarget, locationPins } from '../src/fieldIndex.js'
import { voicePhrase } from '../src/voicePhrase.js'
import { canKeepPosition, continueCaptionInk, paintedInk, retainedInk } from '../src/captionTransfer.js'

const sizes = [[1024, 768], [1280, 720], [1440, 900], [1920, 1080], [3840, 2160]]

test('A blank opening yields the first real card in frame, without moving a manual view', () => {
  // Model a paint opportunity only. A delayed callback is not the first camera position.
  const stubs = {
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    ResizeObserver: class { observe() {} disconnect() {} },
    matchMedia: () => ({ matches: false }),
  }
  const saved = Object.fromEntries(Object.keys(stubs).map(key =>
    [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  try {
    for (const [key, value] of Object.entries(stubs))
      Object.defineProperty(globalThis, key, { configurable: true, value })
    for (const [width, height] of sizes) for (const simple of [false, true]) {
      const info = { engineVersion: 2, title: '北岸', theme: 'ink', sceneMode: 'talk', narrated: true }
      const empty = layoutField({ ...info, revision: 1, branches: [] }, { simpleMotion: simple })
      const first = layoutField({
        ...info, revision: 2, activeId: 'p1',
        branches: [{ id: 'b1', label: '北岸', groups: [{
          id: 'g1', items: [{ id: 'p1', text: '北岸的轮渡恢复了通行。' }],
        }] }],
      }, { simpleMotion: simple })
      assert.equal(empty.nodes.length, 1)
      assert.ok(empty.nodes[0].opening)
      for (const view of [null, { x: -310, y: 118, k: 1.45 }]) {
        const root = {
          clientWidth: width, clientHeight: height, style: {}, dataset: simple ? { simpleMotion: 'true' } : {},
          removeEventListener() {}, querySelector: () => null,
        }
        const layer = { style: { setProperty() {} }, dataset: {}, querySelectorAll: () => [] }
        const camera = fieldController(root, layer, {}, { interactive: false })
        try {
          camera.update(empty, view, true)
          camera.update(first, view, true)
          if (view) assert.deepEqual(camera.current.mode, view)
          else assert.ok(insideFrame(first.byId.get(first.activeId), camera.current.view, width, height, 1))
        } finally {
          camera.destroy()
        }
      }
    }
  } finally {
    for (const key of Object.keys(stubs)) {
      if (saved[key]) Object.defineProperty(globalThis, key, saved[key])
      else delete globalThis[key]
    }
  }
})

function board(chapters = 1) {
  const nodes = [], byId = new Map()
  function insert(n) {
    const node = { x: (nodes.length % 17) * 510, y: Math.floor(nodes.length / 17) * 120,
      w: 480, h: 90, font: 26, cue: nodes.length, ...n }
    nodes.push(node)
    byId.set(node.id, node)
  }
  for (let i = 0; i < chapters; i++) {
    const owner = 'b' + i
    insert({ id: owner, owner, label: chapters > 1 ? '片段 ' + (i + 1) : '运营', kind: 'core' })
    for (let g = 0; g < 2; g++) {
      const inside = owner + '-g' + g
      insert({ id: inside, owner, kind: 'group', label: g ? '假日' : '平时' })
      for (let j = 0; j < 2; j++) insert({
        id: inside + '-p' + j, owner, inside, kind: 'note', label: j ? '末班车在十九点开出' : '入口移到西侧',
      })
    }
  }
  return {
    nodes, byId, revision: 10, engineVersion: 2, activeId: nodes.at(-1).id,
    extent: { x: 4080, y: 1560, w: 8750, h: 3400 },
  }
}

test('An index lists the actual chapter, group and visible points in the current public revision', () => {
  const world = board(), view = { width: 1280, height: 600, top: 0 }
  const get = () => fieldIndex(world, view, fieldOrientation(world, 'b0-g0-p1'))
  const original = get()
  assert.deepEqual(original.rows.map(r => branchPoints(world, r).length), [4, 2, 2])
  assert.deepEqual(original.rows.filter(r => r.current).map(r => r.number), [3])
  assert.deepEqual(original.rows.filter(r => r.previous).map(r => r.number), [2])
  const camera = { current: { mode: { fit: true }, world } }
  const target = { id: 'b0-g0-p0', mark: 'b0-g0' }
  assert.ok(indexTarget(camera, world, target))
  assert.ok(!indexTarget(camera, world, { ...target, mark: 'b0-g1' }))
  camera.current.selecting = true
  assert.ok(!indexTarget(camera, world, target))
  camera.current.selecting = false
  camera.current.world = board()
  assert.ok(!indexTarget(camera, world, target))
  camera.current.world = world
  world.byId.get('b0-g0').withdrawn = true
  assert.ok(!indexTarget(camera, world, target))
  assert.equal(branchPoints(world, original.rows[0]).length, 2)
  assert.ok(get().rows.every(r => !r.members.includes(target.id)))
})

test('Paging around the join badge keeps the map coordinates and the active chapter', () => {
  const world = board(64)
  const orientation = fieldOrientation(world, 'b62-g1-p1')
  for (const [width, height] of sizes) {
    const frame = { width, height: height * 0.8, top: 0 }
    const layout = fieldIndex(world, frame, orientation)
    const bounds = indexBounds(world, width, frame.height, orientation)
    assert.ok(bounds.w >= world.extent.w)
    assert.equal(layout.rows.length, 64)
    for (const page of [layout, indexPage(layout, height * 0.25)]) {
      assert.equal(page.map, layout.map)
      assert.equal(page.scale, layout.scale)
      assert.ok(!page.hidden)
      const active = page.rows.slice(page.page * page.count, (page.page + 1) * page.count)
      assert.ok(active.some(r => r.current))
      const pins = indexPins(world, page, active, orientation)
      assert.equal(pins.length, active.length)
      assert.equal(locationPins(world, page, orientation).length, 2)
      for (const pin of pins) {
        assert.ok(pin.x >= pin.w / 2 && pin.x + pin.w / 2 <= page.map)
        assert.ok(pin.y >= pin.h / 2 && pin.y + pin.h / 2 <= page.height)
      }
    }
  }
})

test('Only already painted, complete and unchanged ink can survive automatic camera movement', () => {
  const text = '北区货物已经完成清点。'
  const previous = board(), next = board(2)
  next.revision++
  const before = { world: previous, settled: true, captionHeight: 90 }
  const after = { world: next, settled: false, captionHeight: 90 }
  const cue = { final: true, serial: 1, inkSource: {}, ink: true, text, box: { side: true }, settledAt: 100, expires: 2400 }
  cue.phrase = voicePhrase(null, cue)
  assert.ok(cue.phrase)
  const phrase = Array.from(text).slice(cue.phrase.from, cue.phrase.until).join('')
  const proof = paintedInk(cue, phrase)
  assert.ok(proof)
  assert.ok(!paintedInk(cue, phrase.slice(1)))
  const keep = (event = cue, nextView = after, now = 200) => continueCaptionInk(event, proof, before, nextView, now)
  // The default two-chapter example also retitles the existing chapter.
  // That is a replacement. Only the true append preserves the first title.
  assert.ok(!keep())
  next.nodes[0].label = previous.nodes[0].label
  assert.equal(keep(), cue.phrase)
  const projected = { ...cue, phrase: null, inline: cue.phrase }
  assert.ok(canKeepPosition(projected, { docked: true }, after))
  assert.ok(!canKeepPosition(projected, { side: true }, { ...after, settled: true }))
  const visible = Array.from(text).map((glyph, offset) => ({ glyph, offset }))
  assert.equal(retainedInk(projected, [visible]), cue.phrase)
  assert.ok(!retainedInk(projected, [visible.slice(1)]))
  for (const flag of ['private', 'hidden', 'withdrawn', 'draft', 'provisional', 'speakerReview', 'noRecord', 'clipped'])
    assert.ok(!keep({ ...cue, [flag]: true }), flag)
  assert.ok(!keep({ ...cue, inkSource: {} }))
  assert.ok(!keep(cue, after, cue.expires))
  assert.ok(!keep(cue, { ...after, mode: { fit: true } }))
  next.byId.get(previous.activeId).label = '已更正'
  assert.ok(!keep())
})
