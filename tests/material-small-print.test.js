import test from 'node:test'
import assert from 'node:assert/strict'
import { printBand } from '../src/smallPrint.js'
import { scanReview } from '../src/materialPrivacy.js'
import { organizeMaterials } from '../src/materialIntake.js'
import { preparePresentation } from '../src/presentationMaterials.js'
import { applyRecommendations, manualCard } from '../src/presentationGrant.js'
import { recommendedCards } from '../src/recommendedCards.js'

function page(mark, paper = 245, ink = 155) {
  const width = 164, height = 72
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4
    data[i] = data[i + 1] = data[i + 2] = x < 5 || mark(x, y) ? ink : paper
    data[i + 3] = 255
  }
  return { width, height, data }
}

test('narrow printed regions of either polarity can be checked without treating solid artwork as text', () => {
  const line = (x, y) => y >= 36 && y < 47 && x >= 30 && x < 102 && x % 8 < 4
  for (const band of [page(line), page(line, 20, 94)]) {
    const region = printBand(band)
    assert.ok(region && region.top === 36 && region.h === 11 && region.left > 5)
  }
  assert.equal(printBand(page(() => false)), undefined)
  assert.equal(printBand(page((x, y) => x >= 26 && x < 114 && y >= 30 && y < 48)), undefined)
  assert.equal(printBand(page((x, y) => (x * 37 + y * 29) % 2)), undefined)
})

test('an uncertain blank scan is held per picture, without inventing text or disabling explicit choice', async () => {
  const sources = ['结构示意图', '轮廓示意图', '配色示意图']
  const files = sources.map((s, i) => new File([String(i)], s + '.png', { type: 'image/png' }))
  const results = [{ empty: true, unclear: true }, { empty: true, unclear: true, sensitive: true }, { empty: true }]
  const { doc, warnings } = await organizeMaterials(preparePresentation({}), files, {
    readImage: async file => 'data:image/png;base64,' + btoa(await file.text()),
    recognize: async (src, _, opts) => {
      assert.equal(opts.inspect, true)
      return results[Number(atob(src.split(',')[1]))]
    },
  })
  assert.deepEqual(results.map(scanReview), ['unclear', 'sensitive', ''])
  assert.deepEqual(doc.cards.map(c => c.reviewReason || ''), ['unclear', 'sensitive', ''])
  assert.equal(doc.terms.length + doc.sections.length, 0)
  assert.equal(warnings.length, 2)
  assert.ok(warnings.every((s, i) => s.startsWith(sources[i]) && s.includes('核对')))
  const choices = recommendedCards(doc)
  assert.deepEqual([...choices.keys()], [doc.cards[2]])
  const all = new Map(doc.cards.map(c => [c, choices.get(c) || '']))
  const approved = applyRecommendations(doc, { terms: new Set(), cards: all })
  assert.deepEqual(approved.cards.map(c => c.visibility), ['private', 'private', 'auto'])
  const manual = manualCard(doc.cards[0], 'manual')
  assert.equal(manual.visibility, 'manual')
  assert.equal(manual.src, doc.cards[0].src)
  assert.ok(!manual.quickGranted)
})
