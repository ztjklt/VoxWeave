import assert from 'node:assert/strict'
import test from 'node:test'
import { organizeMaterials, textMaterial } from '../src/materialIntake.js'
import { outlineSections as fullEdit, rebuildMaterials } from '../src/presentationImport.js'
import { preparePresentation, presentationHints, textSections, maxSections } from '../src/presentationMaterials.js'
import { applyRecommendations } from '../src/presentationGrant.js'
import { recommendedTerms } from '../src/recommendedTerms.js'
import { safePresentation } from '../src/presentation.js'

const raw = '# 仅供本人\n## 备用路线\n这座园林名为「墨霞泉」。\n# 游园计划\n这座庭院名为「白橡园」。'
const hints = doc => presentationHints(applyRecommendations(doc, { terms: recommendedTerms(doc), cards: new Map() }))
// The public chapter contributes its existing project title and quoted name.
const publicHints = '白橡园,游园计划'

test('pasting headed text and adding a plain file preserve the same local restrictions as Markdown', async () => {
  for (const file of [textMaterial(raw), new File([raw], '大纲.text'), new File([raw], '大纲.md')]) {
    const { doc } = await organizeMaterials(preparePresentation({}), [file], {})
    assert.equal(hints(doc), publicHints)
    assert.equal(doc.sections.length, 3)
    assert.ok(doc.sections[1].manualOnly)
    assert.ok(doc.sections.every(s => !s.share))
  }
})

test('pasting into the full editor cannot re-enable a descendant, even after a punctuation change', () => {
  const text = raw + '！'
  const doc = rebuildMaterials(preparePresentation({}), fullEdit(text), [], text)
  assert.equal(hints(doc), publicHints)
  assert.deepEqual(safePresentation(doc), doc)
  const sections = doc.sections.map(s => ({ ...s, text: s.text + '。', share: false }))
  const revised = rebuildMaterials(doc, sections, [], sections.map(s => s.text).join('\n\n'))
  assert.equal(hints(revised), publicHints)
  assert.ok(revised.sections.every(s => s.text.endsWith('。')))
})

test('pasted text does not resolve attachment syntax or change ordinary speech segmentation', async () => {
  const simple = '首先介绍园区。下面是观景平台。最后是出口。'
  assert.deepEqual(fullEdit(simple), textSections(simple))
  const literal = '# 观察\n![画稿](封面.png)'
  const { doc, warnings } = await organizeMaterials(preparePresentation({}), [textMaterial(literal)], {})
  assert.ok(doc.outline.includes('![画稿](封面.png)'))
  assert.deepEqual(doc.cards, [])
  assert.deepEqual(warnings, [])
})

test('full editing must not silently discard the last heading when over capacity', () => {
  const long = Array.from({ length: maxSections + 1 }, (_, i) => '# 路段' + i).join('\n')
  assert.equal(fullEdit(long), undefined)
})
