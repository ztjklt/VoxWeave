import test from 'node:test'
import assert from 'node:assert/strict'
import { projectStage } from '../src/engine/project.js'
import * as sections from '../src/engine/longSession.js'
import { branchAt, composeAtlas, currentQuote, directoryQuotes } from '../src/engine/sessionAtlas.js'
import { graphStream, atlasInput } from './fixtures/long-graph.js'

function scene(count = 81) {
  const stream = graphStream(count)
  const projection = projectStage(stream.session, stream.shadow)
  const select = n => atlasInput(stream, projection, sections, projection.publicIds.get('p:r' + n + ':1'))
  return { select, projection }
}

function requireSource(input, claim, required) {
  const node = input.projection.knowledge.nodes.find(n => n.id === 'p:r' + claim + ':1')
  const { sourceId, revision, text } = input.rows[required - 1]
  node.requires = [{ sourceId, revision, start: 0, end: text.length }]
}

test('主引用和远端依赖的署名、版本及权限原地改变，旧证明立即退出三个入口', () => {
  const { select } = scene()
  const base = select(2)
  const query = currentQuote(base).text
  requireSource(base, 2, 79)
  const mutations = {
    original: (x,i) => x.session.records[i].speaker = '重新核对',
    journal: (x,i) => x.rows[i].speaker = '重新核对',
    published: (x,i) => x.projection.fallback.records[i].speaker = '重新核对',
    review: (x,i) => x.projection.fallback.records[i].speakerReview = true,
    changed: (x,i) => x.rows[i].revision++,
    duplicate: (x,i) => x.rows.at(-1).sourceId = x.rows[i].sourceId,
    withdrawn: (x,i) => x.projection.withdrawn.add(i),
    pending: (x,i) => x.session.records[i].checking = true,
    blocked: (x,i) => x.projection.blocked.add(i),
    erased: (x,i) => x.projection.fallback.records[i].text = '',
  }
  for (const i of [1, 78]) for (const [name, change] of Object.entries(mutations)) {
    const x = structuredClone(base)
    x.projection.fallback = structuredClone(x.projection.fallback)
    const place = branchAt(x)
    assert.equal(currentQuote(x)?.text, query)
    assert.equal(directoryQuotes(x, { query })?.total, 1)
    assert.ok(composeAtlas(x, place, null))
    change(x, i)
    const reason = name + '/' + (i + 1)
    assert.equal(currentQuote(x), null, reason)
    assert.equal(directoryQuotes(x, { query })?.total ?? 0, 0, reason)
    assert.equal(composeAtlas(x, place, null), null, reason)
  }
})

test('别处加入同名署名、重复知识节点或公开地址，旧定位不能借给新主体', () => {
  const { select } = scene()
  const base = select(2)
  const query = currentQuote(base).text
  for (const change of [
    x => x.session.outline.at(-1).from = '　' + query + ' ',
    x => x.session.records.at(-1).speaker = query,
    x => x.projection.fallback = { ...x.session, id: 'another-session' },
    x => x.projection.fallback = { ...x.session, records: x.session.records.slice(1) },
    x => x.projection.fallback = { ...x.session, records: undefined },
    x => x.projection.publicIds.set('unrelated', x.view.focusId),
    x => x.projection.knowledge.nodes.push({ ...x.projection.knowledge.nodes.find(n => n.id === 'p:r2:1') }),
  ]) {
    const x = structuredClone(base)
    const place = branchAt(x)
    assert.ok(composeAtlas(x, place, null))
    change(x)
    assert.equal(currentQuote(x), null)
    assert.equal(directoryQuotes(x, { query })?.total ?? 0, 0)
    assert.equal(composeAtlas(x, place, null), null)
  }
  const live = select(81)
  const here = branchAt(live), previous = branchAt(base)
  requireSource(live, 2, 79)
  assert.ok(composeAtlas(live, here, previous)?.prior)
  live.session.records[78].speaker = '重新核对'
  const card = composeAtlas(live, here, previous)
  assert.equal(card.prior, null)
  assert.equal(card.here.page, live.section.latest + 1)
  assert.equal(currentQuote(live).number, 81)
})

test('504 条逐窗核对全部字段，窗口外的依赖失效仍扣除两条，恢复后总数与末窗一致', () => {
  const { select, projection } = scene(504)
  const x = select(504)
  const index = sections.sectionIndex(x.graph, projection, x.rows)
  const entries = []
  for (let offset = 0; offset !== null;) {
    const found = directoryQuotes(x, { offset })
    assert.equal(found.total, 504)
    assert.equal(found.previous, offset ? offset - 6 : null)
    assert.equal(found.next, offset < 498 ? offset + 6 : null)
    assert.equal(found.entries.length, 6)
    entries.push(...found.entries)
    offset = found.next
  }
  assert.equal(new Set(entries.map(e => e.number)).size, 504)
  for (const entry of entries) {
    const { number } = entry
    const id = projection.publicIds.get('p:r' + number + ':1')
    const text = x.session.records[number - 1].text.slice(0, -1)
    assert.deepEqual(entry, { page: index.byId.get(id) + 1, number, text, whole: true })
  }
  const a = entries[496].number, b = entries[498].number
  requireSource(x, a, b)
  assert.equal(directoryQuotes(x).total, 504)
  projection.withdrawn.add(b - 1)
  const expected = entries.filter(e => e.number !== a && e.number !== b)
  assert.equal(directoryQuotes(x).total, 502)
  assert.deepEqual(directoryQuotes(x, { offset: 498 }).entries, expected.slice(498))
  projection.withdrawn.delete(b - 1)
  assert.equal(directoryQuotes(x).total, 504)
  assert.deepEqual(directoryQuotes(x, { offset: 492 }).entries, entries.slice(492, 498))
  x.section.pages.at(-1).text += '旧内容'
  assert.equal(directoryQuotes(x), null)
})

test('查证与导航的分段、来源序、计数和锚点一致，包含续页、空分组、公式与跨页连接', () => {
  const { select, projection } = scene()
  const { graph, rows } = select(81)
  const branch = graph.branches[0]
  branch.groups.push({ id: 'blank', label: '附项', items: [] }, {
    id: 'split', label: '统计', items: Array.from({ length: 248 }, (_, i) => ({
      id: 'part-' + i, text: '定稿' + i, formula: i % 10 === 0, poster: i % 17 === 0,
    })),
  })
  graph.links.push({ from: 'part-2', to: 'part-243' })
  const nav = sections.sectionIndex(graph, projection, rows)
  const proof = sections.sectionProofIndex(graph, projection, rows)
  assert.ok(nav.pages.length >= 4)
  assert.ok(nav.overview.some(p => p.related.length))
  assert.equal(proof.latest, nav.latest)
  assert.deepEqual(proof.byId, nav.byId)
  assert.deepEqual(proof.overview, nav.overview.map(({ anchor, count, text }) => ({ anchor, count, text })))
  assert.deepEqual(proof.pages.map(p => p.entries), nav.pages.map(p => p.entries))
  rows.forEach((row, i) => assert.equal(proof.ordinal.get(row.sourceId), i))
})
