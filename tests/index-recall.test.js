import test from 'node:test'
import assert from 'node:assert/strict'
import { planField } from '../src/engine/plan.js'
import { layoutField } from '../src/fieldLayout.js'
import { fieldOrientation } from '../src/fieldOrientation.js'
import { branchPoints, fieldIndex, indexDestination, laterIndexPoint } from '../src/fieldIndex.js'

function reading(next = 'stop5') {
  const graph = revision => ({
    engineVersion: 2, sceneMode: 'auto', narrated: true, title: '场馆巡检', revision,
    activeId: revision === 1 ? 'stop4' : next, links: [],
    branches: ['剧院', '河岸', '候车室'].map((label, i) => ({
      id: 'wing' + i, label, groups: [{ label: '', items: Array.from({ length: 6 }, (_, j) => ({
        id: 'stop' + (i * 6 + j), cue: i * 6 + j + 1, role: 'claim',
        text: j < 3 ? label + '第' + (j + 1) + '个出口的门牌需要加固' : '先检查通道的照明',
      })).filter(x => revision > 1 || x.id !== next) }],
    })),
  })
  const start = planField(graph(1), null, null, { sessionId: 's' }, 0)
  const held = planField(graph(2), start, null, { sessionId: 's', manual: true }, 1200)
  const world = layoutField(held.graph, { simpleMotion: true })
  world.speakerId = held.graph.livePointId || world.activeId
  const layout = fieldIndex(world, { width: 390, height: 356, top: 0 }, fieldOrientation(world))
  return { world, layout }
}

test('holding a visit and opening a new point keep both real IDs, even for identical text', () => {
  for (const incoming of ['stop5', 'stop10', 'stop17']) {
    const { world, layout } = reading(incoming)
    const place = laterIndexPoint(world, layout)
    assert.equal(world.activeId, 'stop4')
    assert.equal(place?.id, incoming)
    assert.equal(place.row.number, Math.floor(Number(incoming.slice(4)) / 6) + 1)
    const api = { current: { world, mode: { fit: true } } }
    const row = layout.rows.find(r => r.current)
    assert.equal(indexDestination(api, world, row), 'wing0')
    const item = branchPoints(world, place.row).find(x => x.id === incoming)
    assert.equal(item.label, world.byId.get('stop4').label)
    const detail = { ...item, mark: place.row.mark }
    assert.equal(indexDestination(api, world, detail), incoming)
    api.current.selecting = true
    assert.equal(indexDestination(api, world, detail), undefined)
    api.current = { mode: { fit: true }, world: { ...world } }
    assert.equal(indexDestination(api, world, detail), undefined)
  }
})

test('never advertise an older, uncertain, missing or historic point as new', () => {
  const { world, layout } = reading()
  const next = world.byId.get(world.speakerId)
  const active = world.byId.get(world.activeId)
  const held = active.cue
  for (const flags of [
    { sessionSection: 0 }, { sessionSection: 2 }, { narration: false },
    { speakerId: undefined }, { speakerId: 'stale' }, { speakerId: active.id }, { speakerId: 'wing1' },
  ]) assert.equal(laterIndexPoint({ ...world, ...flags }, layout), undefined)
  for (const flags of [
    { cue: held }, { cue: held - 1 }, { cue: NaN }, { cue: undefined }, { label: ' ' },
    { performance: { id: active.id } }, { kind: 'group' },
  ]) {
    const byId = new Map(world.byId).set(next.id, { ...next, ...flags })
    assert.equal(laterIndexPoint({ ...world, byId }, layout), undefined)
  }
  assert.equal(laterIndexPoint(world, { rows: [] }), undefined)
})

test('a replacement, missing consent or hidden parent invalidates the local shortcut', () => {
  const { world, layout } = reading('stop10')
  const active = world.byId.get(world.activeId)
  const point = world.byId.get(world.speakerId)
  const group = { ...point, id: 'shelf', kind: 'group', inside: 'shelf' }
  point.inside = group.id
  world.byId.set(group.id, group)
  assert.equal(laterIndexPoint(world, layout)?.id, point.id)
  for (const n of [point, active, group, world.byId.get(active.owner), world.byId.get(point.owner)]) {
    for (const flags of [
      { private: true }, { noRecord: true }, { redacted: true }, { withdrawn: true },
      { provisional: true }, { speakerReview: true }, { masked: true }, { gapReview: true },
      { partial: true }, { unverified: true }, { covered: true }, { visibility: 'private' },
      { repair: { falseStart: true } }, { draft: true }, { public: false }, { allowed: false },
    ]) {
      const byId = new Map(world.byId).set(n.id, { ...n, ...flags })
      assert.equal(laterIndexPoint({ ...world, byId }, layout), undefined)
    }
  }
  const stale = { ...world, byId: new Map(world.byId) }
  stale.byId.delete(point.owner)
  assert.equal(laterIndexPoint(stale, layout), undefined)
  const duplicate = { ...world, nodes: [...world.nodes, group, { ...point }] }
  const list = fieldIndex(duplicate, { width: 390, height: 356, top: 0 }, fieldOrientation(duplicate))
  assert.equal(laterIndexPoint(duplicate, list), undefined)
})
