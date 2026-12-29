import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyRecommendations,
  manualCard,
  manualTerm,
  releaseRecommendations,
} from '../src/presentationGrant.js'
import { recommendedTerms } from '../src/recommendedTerms.js'
import { recommendedCards } from '../src/recommendedCards.js'
import { presentationHints, preparePresentation } from '../src/presentationMaterials.js'
import { launchArt, presentationCue, safePresentation } from '../src/presentation.js'
import { rebuildMaterials } from '../src/presentationImport.js'
import { contextPayload } from '../src/asrSession.js'
import { speakerGuide } from '../src/presenterContext.js'
import { buildAsrContext, parseContextFrame } from '../server/asrContext.js'
import { canvasData } from '../src/sessions.js'

function notes() {
  return preparePresentation({
    outline: '# 观鸟路线\n我们用 Bird Atlas 记录候鸟的行踪。\n# 湿地生态\n红树林里有「黑脸琵鹭」。',
    cards: ['河湾栖息地', '北岸浅滩'].map((title, i) => ({
      id: 'image' + i,
      title,
      keywords: '',
      sectionId: 's' + (i + 1),
      visibility: 'private',
      src: 'data:image/png;base64,' + (i ? 'YWJj' : 'ZGVm'),
    })),
  })
}
function enable(doc, manual) {
  return applyRecommendations(doc, { terms: recommendedTerms(doc, manual), cards: recommendedCards(doc) })
}
function asr(doc, manual) {
  const packet = contextPayload(null, presentationHints(doc, manual))
  return buildAsrContext(parseContextFrame('context:' + JSON.stringify(packet)))
}

test('one selection sends names to decoding, retains the document locally and recovers the grant only on its canvas', () => {
  const base = notes()
  assert.deepEqual(asr(base).hotwords, {})
  assert.equal(presentationCue('现在请看北岸浅滩。', base.cards), null)
  const doc = enable(base, '冬候鸟')
  const start = launchArt({ presentation: doc }, true)
  assert.equal(start.autoArt, false)
  const saved = canvasData({ id: 'talk', title: '生态观察', records: [], outline: [], desk: start.desk })
  const restored = saved.desk.presentation
  assert.deepEqual(restored, doc)
  assert.deepEqual(asr(restored, '冬候鸟').hotwords, { 冬候鸟: 5, 'Bird Atlas': 5, 黑脸琵鹭: 5 })
  assert.ok(!asr(restored).prompt.includes('行踪'))
  assert.equal(speakerGuide(restored, '现在介绍黑脸琵鹭。'), undefined)
  assert.ok(restored.sections.every((s) => !s.share))
  assert.equal(presentationCue('现在介绍黑脸琵鹭。', restored.cards), restored.cards[1])
  for (const line of [
    '先别放北岸浅滩。',
    '黑脸琵鹭和 Bird Atlas。',
    '现在看河湾栖息地？',
    '请展示北岸浅滩。撤回。',
  ]) {
    assert.equal(presentationCue(line, restored.cards), null)
  }
  assert.deepEqual(releaseRecommendations(restored), base)
  assert.deepEqual(enable(doc), doc)
})

test('revoking a grant retains explicit choices and respects explicit exclusions across rebuilds', () => {
  const doc = enable(notes())
  doc.terms = doc.terms.map((t) =>
    t.name === 'Bird Atlas' ? manualTerm(t, true) : t.name === '黑脸琵鹭' ? manualTerm(t, false) : t,
  )
  doc.cards[0] = manualCard(doc.cards[0], 'manual')
  doc.cards[1] = manualCard(doc.cards[1], 'private')
  const checked = rebuildMaterials(doc, doc.sections, doc.cards, doc.outline)
  const reloaded = safePresentation(enable(checked))
  assert.deepEqual(releaseRecommendations(reloaded), reloaded)
  assert.deepEqual(asr(reloaded).hotwords, { 'Bird Atlas': 5 })
  assert.deepEqual(
    reloaded.cards.map((c) => c.visibility),
    ['manual', 'private'],
  )
  assert.deepEqual(recommendedCards(reloaded), new Map())
  assert.deepEqual(recommendedTerms(reloaded), new Set())
})

test('a consent snapshot cannot expand to a later upload, nor does it re-use cues after replacing a chapter', () => {
  const doc = enable(notes())
  const file = { id: 's3', title: '海面调查', text: '项目名为星河计划。', share: false }
  const upload = {
    id: 'image3',
    sectionId: 's3',
    visibility: 'private',
    src: 'data:image/png;base64,Zw==',
    title: '河口样本',
    keywords: '',
  }
  const more = rebuildMaterials(
    doc,
    [...doc.sections, file],
    [...doc.cards, upload],
    doc.outline + '\n' + file.text,
  )
  assert.equal(more.cards[2].visibility, 'private')
  assert.equal(presentationCue('请看河口样本。', more.cards), null)
  assert.ok(!presentationHints(more).includes('星河计划'))
  assert.ok(recommendedCards(more).has(upload))
  assert.ok([...recommendedTerms(more)].some((t) => t.name === '星河计划'))
  const next = more.sections.map((s, i) => (i ? s : { ...s, text: '南岸道路修复。' }))
  const edited = rebuildMaterials(more, next, more.cards, next.map((s) => s.text).join('\n'))
  assert.deepEqual(asr(edited).hotwords, { 黑脸琵鹭: 5 })
  assert.equal(edited.cards[0].visibility, 'private')
  assert.equal(edited.cards[0].cueHints, undefined)
  assert.equal(edited.cards[1].visibility, 'auto')
  assert.deepEqual(safePresentation(edited), edited)
})

test('contradictory grants and hidden automatic cues are rejected at the restore boundary', () => {
  const doc = enable(notes())
  const t = doc.terms.find((t) => t.quickGranted)
  t.excluded = true
  assert.equal(safePresentation(doc), undefined)
  delete t.excluded
  const c = doc.cards[0]
  c.visibility = 'private'
  assert.equal(safePresentation(doc), undefined)
  delete c.quickGranted
  assert.ok(c.cueHints)
  assert.equal(safePresentation(doc), undefined)
})
