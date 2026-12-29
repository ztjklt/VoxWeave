import test from 'node:test'
import assert from 'node:assert/strict'
import { namedPhrases } from '../src/namedPhrases.js'
import { recommendedTerms } from '../src/recommendedTerms.js'
import { preparePresentation, presentationHintList } from '../src/presentationMaterials.js'
import { termBudget } from '../src/terms.js'

const names = (doc, manual) => [...recommendedTerms(doc, manual)].map((t) => t.name)
const entry = (name, fields = {}) => ({
  name,
  kind: '手填',
  selected: false,
  sectionId: '',
  reading: '',
  aliases: '',
  ...fields,
})
const budget = (doc, manual = '') => {
  const extra = recommendedTerms(doc, manual)
  const terms = doc.terms.map((t) => (extra.has(t) ? { ...t, selected: true } : t))
  return termBudget(presentationHintList({ terms }, manual).hints)
}

test('one-click names preserve original objects, multiword names, acronyms and explicitly introduced terms', () => {
  const outline =
    '项目名为蓝湾。合作品牌，例如石竹引擎。我们采用的是晨光环境的语音服务。\n现场介绍 Bright Harbor Studio、AUR 和「松竹」。'
  const doc = preparePresentation({ outline })
  const before = structuredClone(doc)
  const extra = recommendedTerms(doc)
  assert.deepEqual(
    new Set(names(doc)),
    new Set(['蓝湾', '石竹引擎', '晨光环境', 'Bright Harbor Studio', 'AUR', '松竹']),
  )
  assert.ok([...extra].every((t) => doc.terms.includes(t)))
  assert.deepEqual(doc, before)
  const { hotwords, terms } = budget(doc)
  assert.ok(terms.includes('Bright Harbor Studio'))
  assert.ok(!hotwords.includes('Bright Harbor Studio'))
  assert.ok(hotwords.includes('晨光环境'))
  assert.equal(presentationHintList(doc).hints, '')
})

test('never use hidden sections, withheld material, unverified OCR, stale names, credentials, paths or file labels', () => {
  const sections = [
    ['保密项目叫海上蓝鲸。', {}],
    ['请看「云中之城」', { private: true }],
    ['海鸥工作室发布 Blue Storm。', { ocrConfidence: 72 }],
    ['这项产品叫海盐。\nAPI Key = sky9token-XX', {}],
    ['请访问 https://example.invalid/BlueBird ，或联系 Joy@example.invalid。', {}],
    ['图片 /Private/Guide.png 和一个文件「ModelX.PDF」。', {}],
    ['C:\\work\\Docs\\LogoMark.png', {}],
    ['文件名是 Original Name。', {}],
    ['请看 Red Bay。', {}],
  ].map(([text, rest], i) => ({ id: 'part' + i, text, title: '材料', share: false, ...rest }))
  const doc = preparePresentation({
    sections,
    cards: [{ title: 'Not A Name', keywords: 'External Caption', visibility: 'auto' }],
  })
  doc.terms.push(
    entry('Blue Survey', { sectionId: 'missing', custom: true }),
    entry('HugeKey012345678'),
    entry('Crimson', { reading: '密码' }),
    entry('Bright Horizon', { kind: '外文名', sectionId: 'part8' }),
  )
  assert.deepEqual(names(doc), ['Red Bay'])
})

test('an explicit negative choice excludes duplicates and readings while aliases stay local', () => {
  const doc = {
    terms: [
      entry('海岬', { excluded: true }),
      entry('清波', { reading: '海岬' }),
      entry('Pavilion', { excluded: true }),
      entry('PAVILION'),
      entry('白沙湾', { selected: true }),
      entry('White Bay', { aliases: '老码头', custom: true, reading: '湾区' }),
    ],
  }
  assert.deepEqual(names(doc), ['White Bay'])
  assert.deepEqual(budget(doc).terms, ['白沙湾', 'White Bay', '湾区'])
  assert.deepEqual(names(doc, 'White Bay'), [])
})

test('new names never displace the speaker’s typed terms or later confirmed terms and readings', () => {
  const manual = Array.from({ length: 21 }, (_, i) => '海岛' + i).join(',')
  const doc = {
    terms: [entry('Night Bay'), entry('South Bay'), entry('Lake View', { reading: '湖畔', selected: true })],
  }
  assert.deepEqual(names(doc, manual), ['Night Bay'])
  const result = budget(doc, manual)
  assert.equal(result.terms.length, 24)
  assert.ok(result.terms.includes('湖畔'))
  assert.ok(result.terms.includes('Lake View'))
  assert.ok(result.terms.every((t) => t !== 'South Bay'))
  const full = { terms: Array.from({ length: 18 }, (_, i) => entry('River North ' + i)) }
  const b = budget(full)
  assert.ok(b.terms.length >= 10 && b.terms.length < 18)
  assert.ok(b.terms.join('').length <= 160)
  assert.equal(b.excluded.length, 0)
})

test('mentions of actions, errors, unquoted ordinary words or instructions do not become names', () => {
  const text =
    '我们正在讨论，继续讨论。\n我叫大家一起说。\n别念错词，纠正念错的“晚班车”。\n我是在表达一个观点。\n请打开「使用说明」并选择下一步。\n有人说“我不同意”。'
  const doc = preparePresentation({ outline: text })
  assert.deepEqual(names(doc), [])
  assert.equal(namedPhrases(text).size, 0)
  const safe = preparePresentation({ outline: '# 天河实验室\n天河实验室开展了季度交流。' })
  assert.ok(names(safe).includes('天河实验室'))
})
