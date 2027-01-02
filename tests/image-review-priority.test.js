import assert from 'node:assert/strict'
import test from 'node:test'
import { organizeMaterials, undoImport } from '../src/materialIntake.js'
import { preparePresentation } from '../src/presentationMaterials.js'
import { safePresentation } from '../src/presentation.js'
import { manualCard, applyRecommendations } from '../src/presentationGrant.js'
import { recommendedCards } from '../src/recommendedCards.js'
import { holdDuplicate } from '../src/materialPrivacy.js'

// Same one-pixel diagram under different file names. These tests supply
// local OCR results explicitly; no image engine or external services.
const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const image = name => new File([Uint8Array.from(atob(pixel), c => c.charCodeAt(0))], name + '.png', { type: 'image/png' })
const normal = '手工装订示意图'
const restricted = '请勿公开'
async function add(names, scan, base = preparePresentation({})) {
  const skipped = scan === 'skipped'
  const result = await organizeMaterials(base, names.map(image), {
    readImage: async file => 'data:image/png;base64,' + Buffer.from(await file.arrayBuffer()).toString('base64'),
    recognize: async () => scan,
    scanSignal: { aborted: skipped },
  })
  assert.ok(safePresentation(result.doc))
  assert.equal(result.doc.cards.length, 1)
  const card = result.doc.cards[0]
  assert.equal(recommendedCards(result.doc).has(card), false)
  const applied = applyRecommendations(result.doc, { terms:new Set(), cards:new Map([[card, '']]) })
  assert.equal(applied.cards[0].visibility, card.visibility)
  assert.equal(applied.cards[0].quickGranted, undefined)
  return result
}

for (const [label, scan] of [['weak', { unclear:true }], ['skipped', 'skipped'], ['unavailable', undefined]]) {
  test('an explicit publication restriction survives an image scan that is ' + label, async () => {
    const {doc} = await add([restricted], scan)
    assert.equal(doc.cards[0].reviewReason, 'sensitive')
  })
}
test('an explicit same-batch conflict survives an inconclusive scan', async () => {
  const {doc} = await add([normal, restricted], { unclear:true })
  assert.equal(doc.cards[0].reviewReason, 'conflict')
})
test('a later conflict is visible even after an earlier weak reading', async () => {
  const {doc:before} = await add([normal], { unclear:true })
  assert.equal(before.cards[0].reviewReason, 'unclear')
  const {doc:after} = await add([restricted], { empty:true }, before)
  assert.equal(after.cards[0].reviewReason, 'conflict')
  assert.equal(undoImport(before,after).cards[0].reviewReason, 'conflict')
})
test('explicit manual and declined choices survive a later duplicate retaining its conflict', async () => {
  const {doc} = await add([normal], { unclear:true })
  for (const choice of ['private','manual','auto']) {
    const before = {...doc, cards:[manualCard(doc.cards[0], choice)]}
    const {doc:after} = await add([restricted], { empty:true }, before)
    assert.equal(after.cards[0].visibility,choice)
    assert.equal(after.cards[0].reviewReason,'conflict')
    assert.equal(after.cards[0].excluded, before.cards[0].excluded)
  }
})
test('a simple weak image still needs a deliberate choice', async () => {
  const {doc} = await add([normal], { unclear:true })
  assert.equal(doc.cards[0].reviewReason, 'unclear')
  assert.equal(doc.cards[0].visibility, 'private')
})
test('only a real collision can promote a weak or missing scan to a conflict', async () => {
  for (const scan of [{unclear:true}, 'skipped', undefined]) {
    const {doc:before} = await add([normal], scan)
    const {doc:copy} = await add([normal], {empty:true}, before)
    assert.equal(copy.cards[0].reviewReason, before.cards[0].reviewReason)
    const {doc:held} = await add([restricted], {empty:true}, before)
    assert.equal(held.cards[0].reviewReason, 'conflict')
    for (const different of [{id:'other'}, {src:'data:image/png;base64,AA=='}]) {
      const unrelated = {...held, cards:[{...held.cards[0], ...different}]}
      assert.equal(undoImport(before, unrelated), before)
    }
    assert.equal(undoImport(before, held).cards[0].reviewReason, 'conflict')
  }
})
test('specific checks stay visible and a new sensitive reading is still applied', async () => {
  const {doc} = await add([normal, restricted], { sensitive:true })
  assert.equal(doc.cards[0].reviewReason, 'sensitive')
  for (const reason of ['sensitive','masked','animated','conflict']) {
    const card = {...doc.cards[0], reviewReason:reason}
    assert.equal(holdDuplicate(card).reviewReason, reason)
  }
})
test('an actual bulk grant is removed, with no consent carried by its old cues', async () => {
  const {doc} = await organizeMaterials(preparePresentation({}), [image(normal)], {
    readImage: async () => 'data:image/png;base64,' + pixel,
    recognize: async () => ({empty:true}),
  })
  const cards = recommendedCards(doc)
  assert.ok(cards.has(doc.cards[0]))
  const before = applyRecommendations(doc, {terms:new Set(), cards})
  assert.equal(before.cards[0].quickGranted, true)
  const {doc:after} = await add([restricted], { empty:true }, before)
  for (const state of [after, undoImport(before, after)]) {
    const [card] = state.cards
    assert.equal(card.reviewReason, 'conflict')
    assert.equal(card.visibility, 'private')
    assert.equal(card.quickGranted, undefined)
    assert.equal(card.cueHints, undefined)
  }
})
