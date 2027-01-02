import assert from 'node:assert/strict'
import test from 'node:test'
import { organizeMaterials } from '../src/materialIntake.js'
import { preparePresentation, textSections } from '../src/presentationMaterials.js'
import { recommendedCards } from '../src/recommendedCards.js'
import { recommendedTerms } from '../src/recommendedTerms.js'

async function batch(lines, ext = 'md') {
  return (await organizeMaterials(preparePresentation({}), [
    new File([lines.join('\n')], '资料.' + ext),
    new File(['a'], '东侧.png', { type: 'image/png' }),
    new File(['b'], '西侧.png', { type: 'image/png' }),
  ], {
    readImage: async f => 'data:image/png;base64,' + btoa(await f.text()),
    recognize: async () => ({ empty: true }),
  })).doc
}

const links = [
  '接下来是名为「雾杉」的路线图。', '![校舍东区图](东侧.png)',
  '## 阅览区', '首先是名为「风庭」的路线图。', '![书院西区图](西侧.png)',
]

test('explicit Markdown headings keep ownership across spoken transitions and list lines', async () => {
  const doc = await batch(['# 参观引导', '1. 走廊', ...links], 'markdown')
  assert.deepEqual(doc.sections.map(s => s.title), ['参观引导', '阅览区'])
  assert.deepEqual(doc.cards.map(c => c.sectionId), doc.sections.map(s => s.id))
  assert.equal(recommendedCards(doc).size, 2)
  assert.ok(doc.cards.every(c => c.visibility === 'private'))
})

test('a heading restriction follows its body and cannot silence the next independent section', async () => {
  for (const intro of [[], ['墙'.repeat(895) + '。']]) {
    const doc = await batch(['## 内部资料', ...intro, ...links])
    const [first, second] = doc.cards
    assert.equal(recommendedCards(doc).has(first), false)
    assert.equal(recommendedCards(doc).has(second), true)
    const terms = Array.from(recommendedTerms(doc), t => t.name)
    assert.ok(!terms.includes('雾杉') && terms.includes('风庭'))
    assert.ok(doc.sections.find(s => s.id === first.sectionId).title.includes('内部资料'))
    assert.equal(doc.sections.find(s => s.id === second.sectionId).title, '阅览区')
  }
})

test('plain outlines and Markdown before an explicit heading retain the original speech segmentation', async () => {
  const plain = '开场流程。\n接下来是校门。\n最后是书院。'
  assert.equal(textSections(plain).length, 3)
  const doc = await batch([plain, '# 东区', '![校舍东区图](东侧.png)', '# 西区', '![书院西区图](西侧.png)'])
  assert.deepEqual(doc.sections.map(s => s.title), ['开场流程', '接下来是校门', '最后是书院', '东区', '西区'])
})
