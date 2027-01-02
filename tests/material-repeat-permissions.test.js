import assert from 'node:assert/strict'
import test from 'node:test'
import * as intake from '../src/materialIntake.js'
import { preparePresentation, presentationHints } from '../src/presentationMaterials.js'
import { recommendedCards } from '../src/recommendedCards.js'
import { recommendedTerms } from '../src/recommendedTerms.js'
import { applyRecommendations, manualCard } from '../src/presentationGrant.js'
import { safePresentation, maxCards } from '../src/presentation.js'

const options = {
  readImage: async f => 'data:image/png;base64,' + btoa(await f.text()),
  recognize: async () => ({ empty: true }),
}
const note = body => new File([body], '说明.md')
const original = (name = 'a', bytes = 'p') => new File([bytes], name + '.png', { type: 'image/png' })
const chapter = '# 内部资料\n名为「栖雾」的线路。\n![校内藏书图](b.png)'
const add = (doc, files) => intake.organizeMaterials(doc, files, options)
const accept = doc => applyRecommendations(doc, { cards: recommendedCards(doc), terms: recommendedTerms(doc) })
const reopen = doc => safePresentation(JSON.parse(JSON.stringify(doc)))
const restricted = doc => add(doc, [note(chapter), original('b')])
async function setup() {
  const body = '# 馆藏\n![竹林藏书图](a.png)\n# 游览\n名为「满庭芳」的花园。\n![花园走廊图](c.png)'
  return (await add(preparePresentation({}), [note(body), original(), original('c', 'q')])).doc
}

test('identical bytes from an actual restricted chapter revoke just the one-tap image', async () => {
  const active = accept(await setup())
  assert.ok(active.cards.every(c => c.quickGranted))
  const { doc, warnings } = await restricted(active)
  const [a, c] = reopen(doc).cards
  assert.equal(a.visibility, 'private')
  assert.ok(a.reviewReason && !a.quickGranted && !a.cueHints)
  assert.ok(warnings.some(s => s.includes('核对')))
  assert.equal(c.quickGranted, true)
  assert.equal(presentationHints(accept(doc)), presentationHints(active))
  assert.ok(!presentationHints(accept(doc)).includes('栖雾'))
  assert.ok(active.cards[0].quickGranted)
  const clean = intake.removeSection(doc, doc.sections.at(-1))
  assert.equal(accept(clean).cards[0].visibility, 'private')
  const prior = intake.undoImport(active, doc)
  assert.equal(prior.sections.length, active.sections.length)
  assert.equal(accept(prior).cards[0].visibility, 'private')
  assert.equal(accept(prior).cards[1].visibility, 'auto')
})

test('manual and excluded choices keep their exact scope, with a visible conflict notice', async () => {
  const draft = await setup()
  for (const choice of ['manual', 'private', 'auto']) {
    const selected = manualCard(draft.cards[0], choice)
    const before = { ...draft, cards: [selected, draft.cards[1]] }
    const { doc, warnings } = await restricted(before)
    const [card] = reopen(doc).cards
    assert.equal(card.visibility, choice)
    assert.equal(card.excluded, selected.excluded)
    assert.ok(card.reviewReason && !card.quickGranted && warnings.some(s => s.includes('核对')))
  }
})

test('pending and legacy default choices never inherit display from an ambiguous duplicate', async () => {
  const draft = await setup()
  for (const mode of ['private', undefined]) {
    const before = { ...draft, cards: [{ ...draft.cards[0], visibility: mode }, draft.cards[1]] }
    const { doc } = await restricted(before)
    assert.equal(accept(reopen(doc)).cards[0].visibility, 'private')
  }
})

test('a restored page link and a full library cannot mask an exact denial', async () => {
  const active = accept(await setup())
  const earlier = await add(active, [note(chapter)])
  const restored = await restricted(earlier.doc)
  assert.equal(restored.doc.sections.length, earlier.doc.sections.length)
  assert.equal(restored.doc.cards[0].visibility, 'private')
  const more = Array.from({ length: maxCards - 2 }, (_, i) => ({
    ...active.cards[1], id: 'p' + i, src: 'data:image/png;base64,' + btoa('image' + i),
  }))
  const full = { ...active, cards: [...active.cards, ...more] }
  const { doc } = await restricted(full)
  assert.equal(doc.cards.length, maxCards)
  assert.equal(doc.cards[0].visibility, 'private')
})

test('unselected files, a different picture, and unrestricted repeated originals do not change a valid choice', async () => {
  const before = accept(await setup())
  const other = await add(before, [note(chapter), original('b', 'different')])
  assert.equal(other.doc.cards[0].quickGranted, true)
  assert.equal(accept(other.doc).cards.at(-1).visibility, 'private')
  const again = await add(before, [note('# 展览\n![展会效果图](b.png)'), original('b')])
  assert.equal(again.doc.cards[0].quickGranted, true)
  const { preview } = await intake.organizeMaterials(before, [note(chapter), original('b')], { ...options, preview: true })
  const skip = await intake.organizeMaterials(before, [], { ...options, batch: preview, selection: [] })
  assert.equal(skip.doc, before)
})

test('the warning is independent of import order, duplicate references and denied manual terms', async () => {
  const files = [note('# 公开行程\n![书展资料图](a.png)'), original(), new File([chapter], '补充.md'), original('b')]
  for (const list of [files, [...files].reverse()]) {
    const { doc } = await add(preparePresentation({}), list)
    assert.equal(doc.cards.length, 1)
    assert.equal(doc.cards[0].reviewReason, 'conflict')
    assert.equal(accept(doc).cards[0].visibility, 'private')
  }
  const prior = accept(await setup())
  const active = {
    ...prior, cards: [...prior.cards, { ...prior.cards[0], id: 'other' }],
    terms: prior.terms.map(t => ({ ...t, selected: false, excluded: true, quickGranted: false })),
  }
  const { doc } = await restricted(active)
  assert.deepEqual(accept(reopen(doc)).cards.map(c => c.visibility), ['private', 'auto', 'private'])
  assert.equal(presentationHints(accept(doc)), '')
  assert.equal(presentationHints(intake.undoImport(active, doc)), '')
})
