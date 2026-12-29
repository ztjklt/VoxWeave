import test from 'node:test'
import assert from 'node:assert/strict'
import { sparseSensitive } from '../src/materialPrivacy.js'
import { preparePresentation, presentationHintList } from '../src/presentationMaterials.js'
import { recommendedTerms } from '../src/recommendedTerms.js'
import { recommendedCards } from '../src/recommendedCards.js'
import { applyRecommendations, manualTerm, manualCard } from '../src/presentationGrant.js'

const scan = (text, confidence = 93) => ({
  id: 'photo', title: '沿湖观测图', text, ocrConfidence: confidence, share: false,
})
const written = (text, extra = {}) => ({ id: 'notes', title: '正文', text, share: false, ...extra })
function review(sections) {
  const doc = preparePresentation({
    sections,
    cards: [{ title: '沿湖观测图', keywords: '', sectionId: 'photo', visibility: 'private' }],
  })
  const cards = recommendedCards(doc)
  const terms = recommendedTerms(doc)
  const applied = applyRecommendations(doc, { cards, terms })
  const forged = applyRecommendations(doc, {
    terms: new Set(doc.terms),
    cards: new Map([[doc.cards[0], '沿湖观测图']]),
  })
  return { doc, cards, applied, forged, names: Array.from(terms, t => t.name) }
}

test('sparse margin marks require independent, confident text before being discounted', () => {
  const clear = [{ text: '沿湖湿地', confidence: 90 }]
  for (const s of ['沿湖湿地\n\n@', '＠\r\n\r\n沿湖湿地']) assert.equal(sparseSensitive(s, clear), false)
  for (const s of [
    '@', '沿湖湿地\n@', '沿湖湿地\n\n@bright', 'contact\n\n@\n\nbright.test',
    '沿湖湿地\n\n@\n\n12345678', '私密\n\n@', '沿湖湿地\n\n保密\n\n@',
    '沿湖湿地\n\n@\n\n追加', '不同的字\n\n@', '沿湖湿地@example.test',
  ]) assert.equal(sparseSensitive(s, clear), true, s)
  for (const confidence of [0, 42, 89])
    assert.equal(sparseSensitive('沿湖湿地\n\n@', [{ ...clear[0], confidence }]), true)
  assert.equal(sparseSensitive('沿湖湿地\n\n@', []), true)
  assert.equal(sparseSensitive('正常内容', []), false)
})

test('scan-only terms and pictures remain available for manual confirmation, never one-click', () => {
  for (const score of [1, 79, 80, 90, 100]) {
    const { doc, cards, applied, forged, names } = review([scan('Blue Circle', score)])
    assert.deepEqual(names, [])
    assert.equal(cards.size, 0)
    for (const result of [applied, forged]) {
      assert.equal(presentationHintList(result).hints, '')
      assert.equal(result.cards[0].visibility, 'private')
    }
    const term = doc.terms.find(t => t.name === 'Blue Circle')
    assert.ok(term)
    assert.equal(presentationHintList({ terms: [manualTerm(term, true)] }).hints, 'Blue Circle')
    assert.equal(manualCard(doc.cards[0], 'auto').visibility, 'auto')
  }
})

test('one-click may use independent typed evidence even when the OCR occurrence was first', () => {
  const name = 'River Watch'
  for (const sections of [
    [scan(name), written('本节介绍 River Watch。')],
    [written('本节介绍 River Watch。'), scan(name)],
  ]) {
    const { names, applied, cards } = review(sections)
    assert.deepEqual(names, [name])
    assert.equal(cards.size, 0)
    assert.equal(presentationHintList(applied).hints, name)
  }
})

test('prefixes, unrelated filenames, another scan, withheld or restricted text do not verify a spelling', () => {
  const term = 'River Wat'
  for (const other of [
    written('现场介绍 River Watch。'),
    written('现场介绍 River Wat。', { private: true }),
    written('现场介绍 River Wat。', { ocrConfidence: 100 }),
    written('现场介绍 River Wat。', { ocrConfidence: 0 }),
    written('上次把名字拼错了 River Wat。'),
    written('沿湖湿地示意图', { title: term }),
    written('路径为 /home/River Wat.png'),
    written('保密内容 River Wat。'),
  ]) {
    const { names, forged } = review([scan(term), other])
    assert.ok(!names.includes(term))
    assert.ok(!forged.terms.find(t => t.name === term)?.selected)
  }
})

test('reading an old document never destroys content or releases explicit decisions', async () => {
  const { safePresentation } = await import('../src/presentation.js')
  const source = preparePresentation({
    sections: [scan('Glacier Lodge'), written('新书由 Birch Press 出版。')],
    cards: [{
      title: '沿湖观测图', keywords: '', sectionId: 'photo', visibility: 'auto',
      id: 'map', src: 'data:image/png;base64,Y29weQ==', quickGranted: true,
    }],
  })
  const old = {
    ...source,
    terms: source.terms.map(t => ['Glacier Lodge', 'Birch Press'].includes(t.name)
      ? { ...t, selected: true, quickGranted: true } : t),
  }
  const saved = structuredClone(old)
  const opened = safePresentation(old)
  assert.deepEqual(saved, old)
  assert.equal(opened.cards.length, 1)
  assert.equal(opened.cards[0].src, old.cards[0].src)
  assert.equal(opened.cards[0].visibility, 'private')
  assert.equal(opened.terms.length, old.terms.length)
  assert.equal(opened.terms.find(t => t.name === 'Glacier Lodge').selected, false)
  assert.equal(opened.terms.find(t => t.name === 'Birch Press').quickGranted, true)
  const confirm = safePresentation({
    ...old,
    cards: old.cards.map(c => manualCard(c, 'auto')),
    terms: old.terms.map(t => t.selected ? manualTerm(t, true) : t),
  })
  assert.equal(confirm.cards[0].visibility, 'auto')
  assert.equal(confirm.terms.find(t => t.name === 'Glacier Lodge').selected, true)
})

test('removing the typed reference releases only the dependent scan grant', async () => {
  const { safePresentation } = await import('../src/presentation.js')
  const { rebuildMaterials } = await import('../src/presentationImport.js')
  const { applied } = review([scan('Cedar House'), written('主办方 Cedar House。')])
  const old = safePresentation({ ...applied, cards: [] })
  assert.equal(presentationHintList(old).hints, 'Cedar House')
  const changed = rebuildMaterials(old, [old.sections[0]], [], old.sections[0].text)
  assert.equal(presentationHintList(changed).hints, '')
  assert.equal(changed.terms.find(t => t.name === 'Cedar House').selected, false)
  assert.equal(presentationHintList(old).hints, 'Cedar House')
})
