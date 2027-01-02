import test from 'node:test'
import assert from 'node:assert/strict'
import { appendExcerpt } from '../src/corrections.js'
import { stageView } from '../src/editorial.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { captureVeto, posterFragments, posterStopOffer, posterStopStatus } from '../src/engine/captureVeto.js'
import { focusedOriginal } from '../src/engine/posterControl.js'
import { posterCautionTurn, posterCautionScope } from '../src/posterCaution.js'
import { restrictedReading } from '../server/speechPrivacy.js'

const show = '请看岩层走向图。'
const draft = { id: 'b', partial: '麻烦先别显示', private: true, replace: true }
const stop = { id: 'b', final: '麻烦先别显示。', private: true }
const row = { recorded: true, text: show, speaker: '' }

test('只提示已禁发的未完指令，引用、改口、普通草稿与完整撤图不接续', () => {
  assert.equal(posterCautionTurn(draft, row), 'draft')
  for (const final of [stop.final, '不要再展示这', '请先不要展示这幅']) {
    assert.equal(restrictedReading(final), true)
    assert.equal(posterCautionTurn({ ...stop, final }, row), 'final')
  }
  for (const packet of [draft, stop]) {
    assert.equal(posterCautionTurn(packet, { ...row, text: show + '原话如下。' }), undefined)
    for (const changes of [{ private: false }, { speakerReview: true }, { screenPending: true },
      { screenNext: false }, { replayed: true }, { checking: true }, { repair: true },
      { gapRestored: true }, { imported: true }, { warning: true }, { provisional: true },
      { heard: '还有另一种听法' }, { posterVeto: true }])
      assert.equal(posterCautionTurn({ ...packet, ...changes }, row), undefined)
  }
  for (const final of ['', '不要再展示这幅图。', '不要再展示吗？', '她说不要再展示。',
    '这张图不显示。', '不要再耽搁时间。', '下一句别展示。', '这幅图。', '请先不要'])
    assert.equal(posterCautionTurn({ ...stop, final }, row), undefined, final)
})

function visible() {
  const cards = [{ id: 'rock', title: '岩层走向图', visibility: 'auto', src: 'data:image/png;base64,UQ==' }]
  const doc = { cards }, stream = {}
  const session = { id: 'ridge', records: [row], speech: 'aliyun', sceneMode: 'talk', writer: 'excerpt',
    theme: 'ink', autoArt: true, ...appendExcerpt([], {}, row, 0) }
  const journal = createShadow(session.id)
  journal.sync(session.records, [], { begin: 0, end: 1 })
  const project = (value, before) => projectStage(stageView(value), journal, { presentationCards: cards }, before)
  const projection = project(session)
  assert.deepEqual(projection.posterSources, [cards[0].src])
  const position = { projection, graph: projection.graph }
  const scope = packet => posterCautionScope(posterCautionTurn(packet, row), session, position,
    stream, doc, 1, cards[0].src)
  return { cards, doc, stream, session, journal, project, projection, position, scope }
}

test('私密定稿后画面仍是同一张图，提醒不能取得操作权，也不能替代已有确认', () => {
  for (const final of [stop.final, '请先不要展示这幅']) {
    const { cards, doc, stream, session, journal, project, projection, position, scope } = visible()
    const observe = posterFragments()
    observe({ id: 'a', final: show, at: 0, to: 1 }, undefined)
    const packet = { ...stop, final, at: 1.2, to: 2 }
    const notice = scope(packet)
    observe(packet, projection)
    const cue = { recorded: true, speaker: '', private: true, text: final }
    const next = { ...session, records: [row, cue] }
    journal.sync(next.records, [], { begin: 1.2, end: 2 })
    const args = [session, next.records, journal, projection, cards, packet, 0]
    assert.equal(captureVeto(...args), undefined)
    const ticket = posterStopOffer(...args, position)
    const after = project(next, projection)
    const graph = after.graph
    assert.notEqual(after, projection)
    assert.equal(focusedOriginal(next, after, graph, { sessionId: next.id, revision: graph.revision,
      focusId: graph.activeId, visible: [{ pointId: graph.activeId }] }), true)
    assert.equal(notice.matches(next, after, stream, doc, 1), true)
    assert.equal(posterStopStatus(ticket, next, journal, after, cards, graph),
      final === stop.final ? undefined : 'ready')
    assert.deepEqual(after.posterSources, [cards[0].src])
    assert.equal(next.posterHolds, undefined)
    assert.equal(journal.rows.at(-1).text, '')
    assert.ok(!JSON.stringify([graph, notice]).includes(final))
    assert.ok(!JSON.stringify(notice).includes(show))
    for (const records of [[row, { ...cue, speaker: '发言人2' }], [row, { ...cue, speakerReview: true }],
      [row, { ...cue, text: '重新开始。' }], [{ ...row }, cue], [row, cue, { ...cue }]])
      assert.ok(!notice.matches({ ...next, records }, after, stream, doc, 1))
  }
})

test('同图也要核对当前连接、资料、授权和来源，旧草稿不能借另一份投影恢复', () => {
  const { session, projection, scope, stream, doc, cards } = visible()
  const notice = scope(draft)
  assert.ok(notice.matches(session, projection, stream, doc, 1))
  assert.ok(!notice.matches(session, { ...projection }, stream, doc, 1))
  assert.ok(!notice.matches(session, projection, {}, doc, 1))
  assert.ok(!notice.matches(session, projection, stream, { cards }, 1))
  assert.ok(!notice.matches(session, projection, stream, doc, 2))
  assert.ok(!notice.sameImage({ currentSrc: 'changed' }))
  for (const change of [{ excluded: true }, { quickGranted: true }, { visibility: 'manual' },
    { region: {} }, { id: 'other' }, { src: 'new' }]) {
    const original = { ...cards[0] }
    Object.assign(cards[0], change)
    assert.ok(!notice.matches(session, projection, stream, doc, 1))
    for (const key of Object.keys(change)) delete cards[0][key]
    Object.assign(cards[0], original)
  }
  doc.cards = [...cards]
  assert.ok(!notice.matches(session, projection, stream, doc, 1))
})
