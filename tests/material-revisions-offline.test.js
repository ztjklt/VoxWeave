import test from 'node:test'
import assert from 'node:assert/strict'
import { presentationCue, safePresentation } from '../src/presentation.js'
import { preparePresentation, presentationHints } from '../src/presentationMaterials.js'
import { rebuildMaterials } from '../src/presentationImport.js'
import { reopenMaterials } from '../src/presentationScope.js'
import {
  applyRecommendations, hasQuickGrant, keepPrivateCopy, manualCard, manualTerm,
  releaseRecommendations, reviewProposal, reviewedPlan,
} from '../src/presentationGrant.js'

const bytes = id => 'data:image/png;base64,' + Buffer.from(id).toString('base64')
const page = (id, title) => ({ id, title, sectionId: 'edit', keywords: '', src: bytes(id), visibility: 'private' })
const section = (id, text) => ({ id, title: '材料对照', text, share: false })
const word = name => ({ name, sectionId: 'fixed', kind: '手填', reading: '', aliases: '' })
const revise = (doc, sections, cards) => rebuildMaterials(doc, sections, cards, sections.map(s => s.text).join('\n'))
const reopen = doc => reopenMaterials({ presentation: safePresentation(structuredClone(doc)) }, { id: 'series' })
const snapshot = (term, card) => ({ terms: new Set([term]), cards: new Map([[card, '']]) })

test('01d · ten consecutive document revisions with separate originals, manual crops and late additions', t => {
  const fixed = section('fixed', '核对「纸样针脚」与「纸样对位」。')
  const manual = { ...manualCard(page('held', '位置索引图'), 'manual'), sectionId: 'fixed' }
  const excluded = { ...manualCard(page('deny', '页边余量表'), 'private'), sectionId: 'fixed' }
  const chosen = manualTerm(word('纸样针脚'), true)
  const denied = manualTerm(word('纸样对位'), false)
  let doc = preparePresentation({
    outline: fixed.text, sections: [fixed], cards: [manual, excluded], terms: [chosen, denied],
  })
  const verify = (value, n) => {
    assert.ok(value && !hasQuickGrant(value))
    assert.equal(presentationHints(value), chosen.name)
    assert.deepEqual(value.terms.slice(0, 2), [chosen, denied])
    assert.deepEqual(value.cards.slice(0, 2), [manual, excluded])
    assert.ok(value.sections.every(s => !s.share))
    assert.equal(value.cards.filter(c => c.visibility === 'auto').length, n)
    for (let i = 1; i <= n; i++) {
      const p = value.cards.find(c => c.id === 'p' + i)
      assert.ok(p.excluded && p.visibility === 'private')
      assert.equal(presentationCue('请看' + p.title + '。', value.cards), null)
      const hit = presentationCue('请看裁片标记' + i + '。', value.cards)
      assert.ok(hit?.region && hit.src === bytes('c' + i))
    }
  }
  for (let i = 1; i <= 10; i++) {
    const title = '轮廓描线图' + i, name = '针板间距' + i
    const source = page('p' + i, title)
    const edit = section('edit', '比对「' + name + '」与「纸样对位」。')
    const next = revise(doc, [fixed, edit], [...doc.cards.filter(c => c.id !== 'incoming'), source])
    verify(next, i - 1)
    const term = next.terms.find(item => item.name === name)
    assert.ok(term && !term.selected && !term.excluded)
    const plan = snapshot(term, source)
    const review = reviewProposal(next, plan)
    const twin = page('incoming', title)
    const late = reviewedPlan(review, { terms: new Set([term, denied]), cards: new Map([[source, ''], [twin, '']]) })
    assert.deepEqual([...late.cards.keys()], [source])
    assert.deepEqual([...late.terms], [term])
    const granted = applyRecommendations(next, late)
    assert.equal(granted.cards.at(-1).quickGranted, true)
    assert.ok(granted.terms.find(item => item.name === name).quickGranted)
    assert.equal(presentationCue('请看' + title + '。', granted.cards)?.src, source.src)
    verify(releaseRecommendations(granted), i - 1)
    verify(reopen(granted).desk.presentation, i - 1)
    const replacement = section('edit', '本轮改用「针板宽度' + i + '」。')
    const changed = revise(granted, [fixed, replacement], granted.cards)
    verify(changed, i - 1)
    assert.equal(presentationCue('请看' + title + '。', changed.cards), null)
    const cards = keepPrivateCopy(changed.cards, changed.cards.length - 1, {
      src: bytes('c' + i), region: [0.15, 0.11, 0.68, 0.65],
    }, 'c' + i)
    assert.ok(cards.at(-1).excluded && cards.at(-1).visibility === 'private')
    cards[cards.length - 1] = { ...manualCard(cards.at(-1), 'auto'), keywords: '裁片标记' + i }
    const appended = revise(changed, changed.sections, [...cards, twin])
    assert.equal(presentationCue('请看' + title + '的选区。', appended.cards), null)
    assert.equal(appended.cards.at(-1).visibility, 'private')
    verify(appended, i)
    doc = reopen(releaseRecommendations(appended)).desk.presentation
    verify(doc, i)
    t.diagnostic('round=' + i + ' cards=' + doc.cards.length)
  }
  assert.equal(doc.cards.length, 23)
})
