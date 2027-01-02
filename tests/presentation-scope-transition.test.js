// Synthetic inputs. Run in a candidate tree after overlaying both source files.
import test from 'node:test'
import assert from 'node:assert/strict'
import { placePosters, presentationCue, safePresentation } from '../src/presentation.js'
import { keepPrivateCopy, manualCard } from '../src/presentationGrant.js'
import { evidenceIndex } from '../src/engine/evidence.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'
import { textCanvas } from '../src/launch.js'
import { transcriptRows } from '../src/corrections.js'
import { identifyTopics } from '../src/topicFlow.js'

const bytes = id => 'data:image/png;base64,' + Buffer.from(id).toString('base64')
const page = { id: 'a', src: bytes('whole'), title: '切面纹样图', keywords: '框选操作图，边缘拼接图' }
const full = manualCard(page, 'auto')
const cue = '现在请看' + full.title
const roundTrip = value => JSON.parse(JSON.stringify(value))
function restore(cards) {
  const doc = safePresentation(roundTrip({ version: 2, outline: '', cards, sections: [], terms: [] }))
  assert.ok(doc)
  return doc.cards
}
function rowsOf(texts) {
  return texts.map((text, i) => ({
    text, order: i, sourceId: 's' + i, revision: 1, speaker: 1, beginMs: 1200 * i, endMs: 1200 * i + 900,
  }))
}
const images = graph => graph.branches.flatMap(b => b.groups.flatMap(g => g.items)).filter(p => p.poster)

// Only named indices have a bound point. The real recording-only set may be
// empty on a perfectly valid local text canvas.
function bound(rows, indices, { evidence = rows, safe = () => true, legacy = false, cards = [full] } = {}) {
  const items = indices.map(i => ({ text: '要点', id: 'n' + i }))
  const graph = { branches: [{ groups: [{ items }] }], weights: {} }
  const sourceFor = p => rows[indices[items.indexOf(p)]]
  if (legacy) placePosters(graph, cards, rows, sourceFor)
  else placePosters(graph, cards, rows, sourceFor, {
    evidence: evidenceIndex(evidence), posterRows: new Set(), narrated: false, safe,
  })
  return images(graph)
}

test('bound public note accepts current rows and rejects stale or unsafe rows', () => {
  const rows = roundTrip(rowsOf([cue + '。']))
  assert.ok(bound(rows, [0])[0]?.image === full.src)
  assert.ok(bound(rows, [0], { legacy: true })[0]?.image === full.src)
  assert.equal(bound(rows, [0], { safe: () => false }).length, 0)
  const next = { ...rows[0], revision: 2, text: '这一页只谈色彩。' }
  for (const evidence of [[], [next], [rows[0], next], [{ ...next, private: true }]])
    assert.equal(bound(rows, [0], { evidence }).length, 0)
  // Revision identity must also protect a cross-row prefix.
  const split = rowsOf(['现在请看切面', '纹样图。'])
  assert.ok(bound(split, [0, 1])[0]?.image === full.src)
  assert.equal(bound(split, [0, 1], { evidence: [next, split[1]] }).length, 0)
})

for (const legacy of [true, false]) {
  test('qualifier without its own note can veto but cannot grant, legacy=' + legacy, () => {
    const opts = { legacy }
    const location = '请看它的左下角'
    const rows = rowsOf([cue + '。', location, '还是右边？'])
    const held = bound(rows, [0, 1], opts)
    assert.ok(held.length === 1 && held[0].image === full.src && !held[0].posterFocus)
    const denied = bound(rowsOf([cue + '。', location, '，先别放大了。']), [0, 1], opts)
    assert.ok(denied.length === 1 && !denied[0].posterFocus)
    const yes = bound(rowsOf([cue + '。', location + '。']), [0, 1], opts)
    assert.equal(yes[0]?.posterFocus, 'sw')
    const unbound = bound(rowsOf([cue + '。', location + '。']), [0], opts)
    assert.ok(unbound.length === 1 && !unbound[0].posterFocus)
    for (const patch of [{ speaker: 2 }, { beginMs: 8000 }, { private: true }, { provisional: true }]) {
      const detached = [...rows.slice(0, 2), { ...rows[2], ...patch }]
      assert.equal(bound(detached, [0, 1], opts)[0]?.posterFocus, 'sw')
    }
    assert.equal(bound(rowsOf([cue, '的圈选范围。']), [0], opts).length, 0)
    assert.ok(bound(rowsOf([cue, '。接下来讲构图。']), [0], opts)[0]?.image === full.src)
  })
}

test('manual crop and explicit whole remain distinct through JSON and scope loss', () => {
  const cut = { src: bytes('cut'), region: [0.15, 0.2, 0.51, 0.75] }
  const [parent, child] = keepPrivateCopy([full], 0, cut, 'part')
  const manual = { ...manualCard(child, 'auto'), keywords: '中心拼片' }
  const live = restore([parent, manual])
  assert.equal(presentationCue('请看中心拼片。', live)?.src, cut.src)
  assert.equal(presentationCue('选区。', live, cue + '的')?.src, cut.src)
  assert.equal(presentationCue(cue + '。', live), null)
  const lost = restore([manualCard(parent, 'auto'), manualCard(manual, 'private')])
  assert.equal(presentationCue('请看框选操作图。', lost)?.src, full.src)
  assert.equal(presentationCue('请看边缘拼接图的右上角。', lost)?.src, full.src)
  assert.equal(presentationCue('请看中心拼片。', lost), null)
  for (const cards of [lost, [lost[0]]]) {
    for (const phrase of ['被选中的区域', '手动圈出的那一块', '选框内的内容', '指定的部分']) {
      assert.equal(presentationCue('请看边缘拼接图的' + phrase + '。', cards), null)
      assert.equal(presentationCue(cue + '的\n' + phrase + '。', cards), null)
      assert.equal(bound(rowsOf([cue, '的' + phrase + '。']), [0], { cards }).length, 0)
    }
    assert.equal(presentationCue(cue + '的选区\n接着说明。', cards), null)
  }
})

test('real local text projection retains a bound poster and honors manual-only replacement', async () => {
  const input = await textCanvas({ text: '引入：先说明纹样的分布。\n展示：' + cue + '。', writer: 'excerpt' },
    () => assert.fail('local excerpts must not request a provider'))
  const live = { ...input, id: 'local-scope', title: '图案分析', theme: 'ink', speech: 'local', writer: 'excerpt',
    autoArt: false, records: transcriptRows(input.records), outline: identifyTopics(input.outline) }
  const shadow = createShadow(live.id)
  shadow.sync(live.records, [], { restoring: true })
  const first = projectStage(stageView(live), shadow, { presentationCards: restore([full]) })
  assert.ok(images(first.graph).some(p => p.image === full.src))
  const replacement = manualCard({ ...page, src: bytes('next') }, 'manual')
  const off = projectStage(stageView(live), shadow, { presentationCards: restore([replacement]) }, first)
  assert.equal(images(off.graph).length, 0)
  const approved = projectStage(stageView(live), shadow,
    { presentationCards: restore([manualCard(replacement, 'auto')]) }, off)
  assert.ok(images(approved.graph).some(p => p.image === replacement.src))
})
