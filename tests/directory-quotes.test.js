import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { sectionIndex, sectionGraph } from '../src/engine/longSession.js'
import { branchAt, composeAtlas, currentQuote, directoryQuotes, readAtlas } from '../src/engine/sessionAtlas.js'
import { spokenRevision } from '../src/engine/spokenEdits.js'
import { snapshotFor } from '../src/engine/storage.js'
import { canvasData } from '../src/sessions.js'

function session(topics = 65, points = 1, extra = false) {
  const records = [], outline = [], sources = {}
  for (let i = 0; i < topics; i++) {
    const label = '展区' + (i + 1)
    const branch = { label, topicId: 't' + (i + 1), points: [], pointSources: [] }
    for (let j = 0; j < points + Number(extra && i === topics - 1); j++) {
      const text = label + '的第' + (j + 1) + '组灯泡已更换'
      branch.points.push(text)
      branch.pointSources.push(records.length)
      records.push({ text: text + '。', recorded: true })
    }
    outline.push(branch)
    sources[label] = branch.pointSources
  }
  return { id: 'stage', title: '展馆排查', records, outline, sources, theme: 'ink',
    speech: 'whisper', writer: 'deepseek', autoArt: false, review: true }
}

function present(live, shadow = createShadow(live.id), previous, page) {
  shadow.sync(live.records, live.outline.map(b => ({ id: b.topicId, label: b.label })),
    live.engineV2 && { restoring: true, snapshot: live.engineV2 })
  const projection = projectStage(live, shadow, {}, previous)
  const { graph } = projection, rows = shadow.rows
  const index = sectionIndex(graph, projection, rows)
  const n = page ?? index?.latest
  const visible = index ? sectionGraph(graph, index, n) : graph
  const section = index && { index: n, total: index.pages.length, latest: index.latest, pages: index.overview }
  return { session: live, rows, graph, projection, visible, section, view: null }
}

function all(input, options = {}) {
  const entries = []
  let offset = 0
  do {
    const batch = directoryQuotes(input, { ...options, offset })
    assert.ok(batch)
    assert.equal(batch.previous, offset ? offset - 6 : null)
    assert.ok(batch.entries.length <= 6 && (!batch.next || batch.next === offset + 6))
    entries.push(...batch.entries)
    offset = batch.next
    if (offset === null) assert.equal(entries.length, batch.total)
  } while (offset !== null)
  return entries
}

test('the directory opens only at the split, independent of the current screen, then retires on a withdrawal', () => {
  assert.equal(directoryQuotes(present(session(0))), null)
  for (const [base, expanded] of [[session(16, 9), session(16, 9, true)], [session(64), session(65)]]) {
    const shadow = createShadow(base.id)
    const prior = present(base, shadow)
    assert.equal(directoryQuotes(prior), null)
    const split = present(expanded, shadow, prior.projection)
    assert.equal(split.section.total, 2)
    const size = expanded.records.length
    const quotes = all(split)
    assert.equal(quotes.length, size)
    assert.equal(new Set(quotes.map(q => q.number)).size, size)
    assert.ok(quotes.every(q => q.text + '。' === expanded.records[q.number - 1].text))
    const reduced = { ...expanded, records: expanded.records.map((r, i) =>
      i === size - 1 ? { ...r, withdrawn: true } : r) }
    const result = present(reduced, shadow, split.projection)
    assert.equal(result.section, undefined)
    assert.equal(directoryQuotes(result), null)
  }
})

test('a split topic and carried neighbours have one home, and an overview can look up any section privately', () => {
  const input = present(session(1, 255), undefined, undefined, 1)
  const place = branchAt(input)
  const card = composeAtlas(input, place, null)
  const before = JSON.stringify(card), original = JSON.stringify(input.visible)
  assert.equal(input.section.total, 3)
  input.view = { fit: true }
  assert.equal(currentQuote(input), null)
  const first = all(input, { page: 0 })
  const middle = all(input, { page: 1 })
  const last = all(input, { page: 2 })
  assert.deepEqual([first.length, middle.length, last.length], [119, 119, 17])
  assert.deepEqual([...first, ...middle, ...last], all(input))
  const match = directoryQuotes(input, { query: '　第２５４组 ' })
  assert.deepEqual(match.entries, [{ page: 3, number: 254, text: '展区1的第254组灯泡已更换', whole: true }])
  assert.equal(JSON.stringify(input.visible), original)
  assert.equal(JSON.stringify(readAtlas(card)), before)
  assert.doesNotMatch(before, /灯泡|sourceId|第254组/)
  assert.equal(readAtlas({ ...card, entries: match.entries }), null)
  assert.equal(input.section.index, 1)
})

test('only public literal slices are searchable, with no byline, record suffix, raw version or audio', () => {
  const live = session()
  const line = live.records[0]
  const label = live.outline[0].points[0]
  Object.assign(line, {
    speaker: '北楼讲者', text: '今日巡查，' + line.text + '晚间给车间补充一份表格。',
    heard: '早先识别的数字', original: '撤掉的字句', audio: '内部音轨',
  })
  const input = present(live)
  const result = directoryQuotes(input, { query: '展区1的' })
  assert.deepEqual(result.entries, [{ page: 1, number: 1, text: label, whole: false }])
  for (const term of ['晚间', '车间', '早先识别', '撤掉', '音轨', '北楼讲者'])
    assert.equal(directoryQuotes(input, { query: term }).total, 0)
  for (const bad of [{ page: null }, { page: -1 }, { page: 2 }, { page: '1' }, { query: {} },
    { query: 'a'.repeat(97) }, { offset: 1 }, { offset: -6 }, { offset: 204 }])
    assert.equal(directoryQuotes(input, bad), null)
})

test('reject a missing, withdrawn, reused, stale, disputed, pending or private source without searching other rows', () => {
  const base = present(session())
  const find = value => directoryQuotes(value, { query: '展区1的' })?.total ?? 0
  assert.equal(find(base), 1)
  const change = {
    'journal withdrawn': x => x.rows[0].withdrawn = true,
    'stale journal': x => x.rows[0].revision++,
    'different text': x => x.session.records[0].text += '已经替换。',
    'different speaker': x => x.session.records[0].speaker = '展区',
    'withheld final': x => x.session.records[0].private = true,
    'blocked source': x => x.projection.blocked.add(0),
    'withdrawn source': x => x.projection.withdrawn.add(0),
    'missing owner': (_x, n) => delete n.owner,
    'owner mismatch': (_x, n) => n.owner = 't5',
    'ambiguous': (_x, n) => n.refs.push(n.refs[0]),
    'requires another source': (_x, n) => n.requires = [{ sourceId: 'r3', revision: 999 }],
    'placeholder origin': (_x, n) => n.generated = true,
    'unconfirmed node': (_x, n) => n.status = 'proposed',
    'ambiguous mapping': x => x.projection.publicIds.set('t999', x.projection.publicIds.get('p:r1:1')),
    'duplicate record': x => x.rows[1].sourceId = x.rows[0].sourceId,
    'unknown row': x => x.rows[0] = null,
    'redacted fallback': x => x.projection.fallback.records[0] = { text: '' },
    'caption review': x => x.session.records[0].captionCheck = true,
    'pending assignment': x => x.rows[0].speakerReview = 'short',
    'private': x => x.session.records[0].visibility = 'private',
    'draft': x => x.rows[0].event = 'draft',
    'words in doubt': x => x.session.records[0].checking = true,
    'other session': x => x.session.id = 'elsewhere',
    'wrong section': x => x.section.total++,
    'old index': x => x.section.pages[0].text = '旧目录',
    'replaced selection': x => x.visible.sessionSection = 0,
    'review shown': x => x.visible.closing = true,
    'proposal': x => x.projection.failed = true,
  }
  for (const [name, mutate] of Object.entries(change)) {
    const x = structuredClone(base)
    const node = x.projection.knowledge.nodes.find(n => n.id === 'p:r1:1')
    mutate(x, node)
    assert.equal(find(x), 0, name)
  }
})

test('editing an earlier page keeps only the new literal after reopening and none after withdrawal', () => {
  const original = session(70)
  const shadow = createShadow(original.id)
  const before = present(original, shadow)
  const target = 12, text = '展区13的蓝色座椅已经补齐'
  const revised = { ...original,
    outline: original.outline.map((b, i) => i === target ? { ...b, points: [text] } : b),
    records: original.records.map((r, i) => i === target ? { ...r, text: text + '。', original: r.text } : r) }
  const changed = present(revised, shadow, before.projection)
  const saved = canvasData({ ...revised, engineV2: snapshotFor(revised, shadow, [], [], changed.projection) })
  const reopened = present(saved)
  for (const input of [changed, reopened]) {
    const found = directoryQuotes(input, { query: '展区13的' })
    assert.deepEqual(found.entries, [{ number: target + 1, page: 1, text, whole: true }])
    assert.doesNotMatch(JSON.stringify(found), /灯泡|speaker|original|audio|sourceId/)
  }
  const hidden = present({ ...revised, records: revised.records.map((r, i) =>
    i === target ? { ...r, withdrawn: true } : r) }, shadow, changed.projection)
  assert.equal(directoryQuotes(hidden, { query: '展区13的' }).total, 0)
})

test('a later correction can cite its spoken amount, without publishing its old value or an invented quote', () => {
  const live = session(70)
  live.records = live.records.map(r => ({ ...r, speaker: '甲' }))
  for (const [i, name] of ['北岸', '南岸'].entries()) {
    const label = name + '组', line = name + '订单35件'
    delete live.sources[live.outline[i].label]
    live.records[i] = { text: line + '。', recorded: true, speaker: '甲' }
    live.outline[i] = { topicId: 't' + (i + 1), label, points: [line], pointSources: [i] }
    live.sources[label] = [i]
  }
  const shadow = createShadow(live.id)
  let input = present(live, shadow)
  function correct(text) {
    const at = live.records.length
    live.records = [...live.records, { text, speaker: '甲', recorded: true }]
    shadow.sync(live.records, live.outline.map(b => ({ id: b.topicId, label: b.label })))
    const next = spokenRevision(live, [at], shadow.rows)
    if (next?.outline) Object.assign(live, next)
    input = present(live, shadow, input.projection, 1)
  }
  const north = x => directoryQuotes(x, { query: '北岸' })?.entries
  correct('北岸改为40件。')
  assert.deepEqual(north(input), [
    { page: 1, number: 71, text: '40件', whole: false, correction: '北岸订单40件' },
  ])
  assert.deepEqual(directoryQuotes(input, { query: '35件' }).entries,
    [{ page: 1, number: 2, text: '南岸订单35件', whole: true }])
  for (const modify of [
    x => x.projection.blocked.add(0),
    x => x.projection.withdrawn.add(70),
    x => x.rows[0].revision++,
    x => x.session.records[70].withdrawn = true,
    x => x.session.spokenEdits.at(-1).quote = '北岸改为140件',
    x => x.session.spokenEdits.at(-1).unit = '个',
    x => x.session.spokenEdits.at(-1).manual = true,
    x => x.session.spokenEdits.at(-1).editSession = 'different',
  ]) {
    const changed = structuredClone(input)
    modify(changed)
    assert.deepEqual(north(changed), [])
  }
  correct('我要更正一下。')
  correct('北岸订单42件。')
  assert.deepEqual(north(input), [{ number: 73, page: 1, text: '北岸订单42件', whole: true }])
  assert.equal(directoryQuotes(input, { query: '40件' }).total, 0)
})
