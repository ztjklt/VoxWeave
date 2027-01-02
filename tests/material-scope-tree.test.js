import assert from 'node:assert/strict'
import test from 'node:test'
import { organizeMaterials } from '../src/materialIntake.js'
import { maxSections, preparePresentation, presentationHints } from '../src/presentationMaterials.js'
import { recommendedCards } from '../src/recommendedCards.js'
import { recommendedTerms } from '../src/recommendedTerms.js'
import { applyRecommendations, manualCard } from '../src/presentationGrant.js'
import { safePresentation } from '../src/presentation.js'

const blank = () => preparePresentation({})
const options = {
  readImage: async f => 'data:image/png;base64,' + btoa(await f.text()),
  recognize: async () => ({ empty: true }),
}
const note = lines => new File([lines.join('\n')], '参会指南.md')
const photo = name => new File([name], name + '.png', { type: 'image/png' })
const first = ['## 东门', '这座园林名为「墨竹苑」。', '![东门步道图](A.png)']
const next = ['# 游览路线', '这座园林名为「桐风园」。', '![南楼步道图](B.png)']
const read = (chapter, base = blank()) => organizeMaterials(base, [note([...chapter, ...next]), photo('A'), photo('B')], options)
const open = doc => safePresentation(JSON.parse(JSON.stringify(doc)))

function check(doc) {
  const [a, b] = doc.cards
  assert.equal(recommendedCards(doc).has(a), false)
  assert.equal(recommendedCards(doc).has(b), true)
  assert.equal(a.visibility, 'private')
  assert.equal(manualCard(a, 'manual').visibility, 'manual')
  const names = [...recommendedTerms(doc)].map(t => t.name)
  assert.ok(!names.includes('墨竹苑') && names.includes('桐风园'))
  const proposal = applyRecommendations(doc, {
    cards: new Map(doc.cards.map(c => [c, ''])), terms: new Set(doc.terms),
  })
  assert.deepEqual(proposal.cards.map(c => c.visibility), ['private', 'auto'])
  assert.ok(!presentationHints(proposal).includes('墨竹苑'))
}

test('explicit restrictions cover descendants even if only a short child section is imported', async () => {
  for (const title of ['内部资料', '仅供本人', '请勿外传', '禁止外发', 'Do not share']) {
    const input = [note(['# ' + title, ...first, ...next]), photo('A'), photo('B')]
    const { preview } = await organizeMaterials(blank(), input, { ...options, preview: true })
    const { doc } = await organizeMaterials(blank(), [], { ...options, batch: preview, selection: preview.sections.slice(1) })
    assert.deepEqual(doc.sections.map(s => s.title), ['东门', '游览路线'])
    check(open(doc))
    assert.ok(!JSON.stringify(doc).includes(title))
  }
})

test('a long heading is checked before its display title or automatic section length is cut', async () => {
  for (const width of [120, 855, 1710]) {
    const { doc } = await read(['# ' + '讲'.repeat(width) + '。下面是内部资料', ...first.slice(1)])
    assert.ok(doc.sections.every(s => s.title.length <= 80))
    check(open(doc))
  }
})

test('a mixed permission and refusal in a single chapter is not an automatic approval', async () => {
  const { doc } = await read(['# 发布范围', '这幅图已获准用于报告，但请勿外传。', ...first.slice(1)])
  check(doc)
})

test('the first excess heading and its picture cannot be merged into the final selected chapter', async () => {
  const chapters = [...Array(maxSections)].map((_, i) => '# 图集 ' + (i + 1))
  const { doc, warnings } = await organizeMaterials(blank(), [
    note([...chapters, '![东门步道图](A.png)', '# 内部资料', '![南楼步道图](B.png)']), photo('A'), photo('B'),
  ], options)
  assert.equal(doc.sections.length, maxSections)
  assert.ok(!doc.sections.at(-1).text.includes('内部资料'))
  assert.deepEqual(doc.cards.map(c => c.title), ['东门步道图'])
  assert.equal(recommendedCards(doc).size, 1)
  assert.ok(warnings.some(w => w.includes(String(maxSections))))
})

test('identical child text with a different sharing context must not reuse a public owner', async () => {
  const { doc: original } = await organizeMaterials(blank(), [note(['# 出行计划', '## 东门', '这座园林名为「墨竹苑」。', '东门步道图'])], options)
  const { doc } = await read(['# 仅供内部', ...first], original)
  assert.notEqual(doc.cards[0].sectionId, original.sections[1].id)
  const restored = open(doc)
  assert.equal(recommendedCards(restored).has(restored.cards[0]), false)
  assert.equal(recommendedCards(restored).size, 1)
})

test('a sibling starts a new scope, and the speaker may still choose a restricted original manually', async () => {
  const { doc } = await read(['# 园区简介', '## 不可展示', '### 东门', ...first.slice(1), '## 南侧公开区'])
  const [a, b] = doc.cards
  const archived = open({ ...doc, cards: [manualCard(a, 'auto'), b] })
  assert.equal(archived.cards[0].visibility, 'auto')
  assert.ok(!archived.cards[0].quickGranted)
  assert.equal(archived.sections.find(s => s.title === '南侧公开区').manualOnly, undefined)
  assert.equal(recommendedCards(archived).size, 1)
  const sections = doc.sections.map(s => s.id === a.sectionId ? { ...s, manualOnly: 'false' } : s)
  assert.equal(open({ ...doc, sections }), undefined)
})
