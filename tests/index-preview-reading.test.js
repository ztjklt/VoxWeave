import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldOrientation } from '../src/fieldOrientation.js'
import { layoutField } from '../src/fieldLayout.js'
import * as directory from '../src/fieldIndex.js'

function sample() {
  const text = '天桥的一侧安排临时通行'
  const line = '车站通知，天桥的一侧安排临时通行，电梯检修时请沿站台绕行。'
  const graph = {
    engineVersion: 2, theme: 'ink', title: '旅行安排', activeId: 'hub', revision: 3, links: [],
    branches: ['换乘路线', '公交站点', '换乘路线'].map((label, i) => ({
      label, id: i === 0 ? 'hub' : 'other' + i,
      groups: [{ label: '', items: [
        { id: 'first' + i, text: i === 0 ? text : '末班车晚上到站', detail: i === 0 ? line : '', role: 'observation' },
        { id: 'more' + i, text: '周日站台不开放', role: 'observation' },
      ] }],
    })),
  }
  const world = layoutField(graph, { simpleMotion: true })
  const layout = directory.fieldIndex(world, { width: 390, height: 378, top: 0 }, fieldOrientation(world))
  const row = layout.rows.find(item => item.current)
  const point = directory.branchPoints(world, row)[0]
  const child = world.byId.get(point.id)
  const owner = world.byId.get(row.mark)
  const quote = { isConnected: true, textContent: line, closest: () => null,
    parentElement: { getAttribute: name => name === 'aria-label' ? text + ' · ' + line : null } }
  const card = { dataset: { id: child.id, owner: child.owner }, querySelector: () => quote }
  const element = { isConnected: true, querySelectorAll: () => [card] }
  const api = { element, current: { world, mode: { fit: true } } }
  return { api, layout, world, row, point, child, owner, line, text, quote, card }
}

test('a chapter and its distinguishing locator keep separate destinations and never invent an extra sentence', () => {
  const { api, world, row, owner } = sample()
  assert.equal(row.subject, true)
  assert.equal(row.locatorId, 'first0')
  assert.equal(directory.indexDestination(api, world, row), 'first0')
  const before = directory.branchPoints(world, row)
  const section = directory.indexHeading(world, row)
  assert.equal(section.label, owner.label)
  assert.equal(directory.indexDestination(api, world, section), 'hub')
  assert.equal(row.examples, before.length)
  assert.deepEqual(directory.branchPoints(world, row), before)
  assert.equal(before.some(item => item.id === owner.id), false)
  assert.equal(directory.indexHeading(world, { ...row, id: 'first0', subject: false }), undefined)
  assert.equal(directory.indexHeading(world, { ...row, label: '别人的标题' }), undefined)
  owner.withdrawn = true
  assert.equal(directory.indexHeading(world, row), undefined)
  assert.equal(directory.indexDestination(api, world, section), undefined)
})

test('read a complete, mounted public quotation and keep its original target even with a duplicate title', () => {
  const { api, world, row, point, child, line, text } = sample()
  const panel = directory.mountedIndexQuotes(api, world, row)
  assert.equal(directory.indexReading(world, row, point, panel), line)
  assert.equal(directory.indexReading(world, row, point), text)
  assert.equal(directory.indexReading(world, row, { id: point.id, label: '另一点' }, panel), '另一点')
  assert.equal(directory.indexDestination(api, world, { ...point, mark: row.mark }), child.id)
  assert.equal(child.label, text)
  assert.equal(point.label, text)
  assert.equal(JSON.stringify(panel).includes(line), false)
  const next = sample()
  assert.equal(directory.indexReading(next.world, next.row, next.point, panel), text)
  api.current.world = next.world
  assert.equal(directory.indexDestination(api, world, { ...point, mark: row.mark }), undefined)
})

test('only the same page, map, connected card and public copy can use an opening proof', () => {
  const s = sample()
  const { world, row, point, api, child, quote, line, text } = s
  const proof = directory.mountedIndexQuotes(api, world, row)
  assert.equal(directory.indexReading({ ...world }, row, point, proof), text)
  assert.equal(directory.indexReading(world, { ...row }, point, proof), text)
  assert.equal(directory.indexReading(world, row, point, proof), line)
  child.detail = '另一位旅客说，' + text + '。'
  assert.equal(directory.indexReading(world, row, point, proof), text)
  child.detail = line
  quote.isConnected = false
  assert.equal(directory.indexReading(world, row, point, proof), text)
  quote.isConnected = true
  quote.closest = () => ({ hidden: true })
  assert.equal(directory.indexReading(world, row, point, proof), text)
})

test('a repeated title is findable under the correct heading without duplicating the line or losing its punctuation', () => {
  const { world, row, point, api, child, owner, quote } = sample()
  child.label = child.text = point.label = owner.label
  const line = child.label + '！'
  child.detail = line
  quote.textContent = line
  quote.parentElement.getAttribute = () => line
  const proof = directory.mountedIndexQuotes(api, world, row)
  assert.equal(directory.indexReading(world, row, point, proof), line)
  assert.equal(directory.indexDestination(api, world, directory.indexHeading(world, row)), owner.id)
  assert.equal(directory.indexDestination(api, world, { ...point, mark: row.mark }), child.id)
})

test('never expand an unmounted, moved, ambiguous or conflicting card using an arbitrary detail field', () => {
  for (const mutate of [
    ({ api }) => api.element = null,
    ({ api }) => api.element.isConnected = false,
    ({ api }) => api.current.selecting = true,
    ({ api }) => api.current.mode = { focusId: 'hub' },
    ({ api }) => api.current.mode.overview = 'complete',
    ({ api, world }) => api.current.world = { ...world },
    ({ api, card }) => api.element.querySelectorAll = () => [card, { ...card }],
    ({ card }) => card.dataset.owner = 'other1',
    ({ card }) => card.dataset.id = 'other2',
    ({ card }) => card.querySelector = () => null,
    ({ quote }) => quote.closest = () => ({}),
    ({ quote }) => quote.textContent = '旧引文',
    ({ quote }) => quote.parentElement.getAttribute = () => '旧说明',
    ({ child }) => child.detail = '全新但与标题不符的持有人。',
    ({ child }) => Object.defineProperty(child, 'detail', { get() { throw Error('private') } }),
    ({ child }) => child.panel = false,
    ({ child }) => child.performance = { kind: 'spread' },
    ({ world }) => world.bridge = {},
    ({ world }) => world.imported = true,
    ({ world }) => world.covered = true,
    ({ world }) => world.visibility = 'private',
    ({ world }) => world.engineVersion = 1,
  ]) {
    const s = sample()
    mutate(s)
    const proof = directory.mountedIndexQuotes(s.api, s.world, s.row)
    assert.equal(directory.indexReading(s.world, s.row, s.point, proof), s.text, String(mutate))
  }
  for (const phrase of [q => q + q, () => '请勿外传，天桥的一侧安排临时通行。',
    () => '天桥的一侧安排临时通行。', q => q + '另'.repeat(57)]) {
    const s = sample()
    const line = phrase(s.line)
    s.child.detail = line
    s.quote.textContent = line
    s.quote.parentElement.getAttribute = () => line
    const proof = directory.mountedIndexQuotes(s.api, s.world, s.row)
    assert.equal(directory.indexReading(s.world, s.row, s.point, proof), s.text)
  }
})

test('a detail preview cannot carry context across an ineligible note, parent or stale opening', () => {
  for (const key of ['child', 'owner']) for (const state of [
    { private: true }, { hidden: true }, { visibility: 'private' }, { unverified: true },
    { masked: true }, { review: true }, { covered: true }, { provisional: true }, { repair: true },
    { draft: true }, { withdrawn: true }, { allowed: false }, { captionCheck: true }, { speakerReview: true },
    { edited: true }, { noRecord: true }, { revoked: true }, { final: false }, { partial: true },
  ]) {
    const s = sample()
    const proof = directory.mountedIndexQuotes(s.api, s.world, s.row)
    Object.assign(s[key], state)
    for (const access of [proof, directory.mountedIndexQuotes(s.api, s.world, s.row)])
      assert.equal(directory.indexReading(s.world, s.row, s.point, access), s.text, key + JSON.stringify(state))
  }
})

test('a named subsection has its own visit, preserves manual wording, and obeys its chapter privacy', () => {
  const graph = {
    engineVersion: 2, title: '楼层安排', activeId: 'wing1', revision: 1, links: [],
    branches: [{ id: 'core', label: '通行路线', groups: ['花园', '后门', '露台'].map((label, i) => ({
      id: 'wing' + i, label, items: ['先领取通行证', '商场开放时有专人带领', '月底重新开放'].map((text, j) => ({
        id: 'entry' + i + j, text, role: 'observation',
      })),
    })) }],
  }
  const world = layoutField(graph, { simpleMotion: true })
  const api = { current: { world, mode: { fit: true } } }
  const slot = world.byId.get('wing1')
  slot.custom = true
  const rows = directory.fieldIndex(world, { width: 390, height: 365, top: 0 }, fieldOrientation(world)).rows
  const row = rows.find(item => item.current)
  const actual = directory.indexHeading(world, row)
  assert.equal(actual.label, '后门')
  assert.equal(directory.indexDestination(api, world, actual), 'wing1')
  assert.deepEqual(directory.branchPoints(world, row).map(p => p.id), ['entry10', 'entry11', 'entry12'])
  assert.equal(directory.branchPoints(world, rows[0]).length, 9)
  world.byId.get('core').masked = true
  assert.equal(directory.indexHeading(world, row), undefined)
  assert.equal(directory.indexDestination(api, world, actual), undefined)
})
