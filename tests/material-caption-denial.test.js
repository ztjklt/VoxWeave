import test from 'node:test'
import assert from 'node:assert/strict'
import { zipSync, strToU8 } from 'fflate'
import { organizeMaterials } from '../src/materialIntake.js'
import { preparePresentation } from '../src/presentationMaterials.js'
import { recommendedCards } from '../src/recommendedCards.js'
import { applyRecommendations, manualCard } from '../src/presentationGrant.js'
import { safePresentation } from '../src/presentation.js'

const title = '建筑明细图'
const original = (name = title) => new File(['p'], name + '.png', { type: 'image/png' })
const chosen = doc => safePresentation(applyRecommendations(doc, { cards: recommendedCards(doc), terms: new Set() }))
const read = (files, doc = preparePresentation({})) => organizeMaterials(doc, files, {
  readImage: async file => 'data:image/png;base64,' + btoa(await file.text()),
  recognize: async () => ({ empty: true }),
})
const memo = link => [new File(['# 街道布局\n' + link], '材料.md'), original()]

for (const entry of [
  '![' + title + ' 不对\n外公开](' + title + '.png)',
  '![' + title + '](' + title + '.png "请勿投影")',
  '![' + title + '](<' + title + '.png> "不得对外公开")',
  '![' + title + '](' + title + ".png '不要公开')",
  '![' + title + '](\n' + title + '.png "请勿上屏"\n)',
]) test('a warning on the linked image prevents automatic reuse · ' + entry.replace('\n', ' '), async () => {
  const files = memo(entry)
  const { doc } = await read(files)
  assert.equal(doc.cards.length, 1)
  assert.equal(chosen(doc).cards[0].visibility, 'private')
  assert.ok(doc.cards[0].sectionId)
  const first = chosen((await read([original()])).doc)
  assert.ok(first.cards[0].quickGranted)
  assert.equal((await read(files, first)).doc.cards[0].visibility, 'private')
  const manual = { ...first, cards: [manualCard(first.cards[0], 'manual')] }
  assert.equal((await read(files, manual)).doc.cards[0].visibility, 'manual')
})

test('a long original file name must be checked before the visible card caption is shortened', async () => {
  const file = original(title + ' '.repeat(82) + '不得公开')
  const { doc, warnings } = await read([file])
  assert.equal(chosen(doc).cards[0].visibility, 'private')
  assert.ok(warnings.some(w => w.includes('核对')))
  assert.ok(!JSON.stringify(doc).includes('不得公开'))
  const first = chosen((await read([original()])).doc)
  const merged = await read([file], first)
  assert.equal(merged.doc.cards[0].visibility, 'private')
})

function office(meta, page = '建筑设计') {
  return new File([zipSync({
    'ppt/slides/slide1.xml': strToU8('<sld xmlns:r="r"><p><t>' + page +
      '</t></p><pic><cNvPr ' + meta + '/><blip r:embed="a"/></pic></sld>'),
    'ppt/slides/_rels/slide1.xml.rels': strToU8('<Relationships><Relationship Id="a" Target="../media/a.png"/></Relationships>'),
    'ppt/media/a.png': strToU8('p'),
  })], '图解.pptx')
}

test('a friendly Office description cannot mask its alternate title, an omitted suffix or a page ban', async () => {
  const clean = 'descr="' + title + '"'
  assert.equal(chosen((await read([office(clean)])).doc).cards[0].visibility, 'auto')
  for (const file of [
    office(clean + ' title="不对外公开"'),
    office('descr="' + title + ' '.repeat(90) + '不可外传"'),
    office(clean, '禁止外传'),
  ]) {
    const { doc } = await read([file])
    assert.equal(chosen(doc).cards[0].visibility, 'private')
    const first = chosen((await read([original()])).doc)
    assert.equal((await read([file], first)).doc.cards[0].visibility, 'private')
  }
})

test('an ordinary reference title keeps image selection and does not read an external source', async () => {
  const { doc } = await read(memo('![' + title + '](' + title + '.png "公开图例")\n![外部图](https://example.invalid/image.png)'))
  assert.equal(doc.cards.length, 1)
  assert.equal(doc.cards[0].title, title)
  assert.equal(chosen(doc).cards[0].visibility, 'auto')
})
