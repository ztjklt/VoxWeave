import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reviewProposal, reviewedPlan, toggleProposal, toggleProposedImages } from '../src/presentationGrant.js'

function fixture() {
  const terms = [{ name: '三棱镜' }]
  const cards = ['甲', '乙', '丙', '丁', '戊', '己'].map((name, i) => ({
    title: name, id: name, src: 'src-' + name, visibility: ['private', 'private', 'private', 'auto','manual','private'][i],
    ...(i === 3 && { quickGranted: true }), ...(i === 5 && { excluded: true }),
  }))
  const doc = { terms, cards }
  const original = { terms: new Set(terms), cards: new Map(cards.slice(0,3).map(c => [c, c.title])) }
  return { doc, original, review: reviewProposal(doc, original) }
}
test('一次排除待授权原图，保留专名、原有单选及既有授权，撤销批量操作不改变之前的手选', () => {
  const { doc, original, review } = fixture()
  const manual = toggleProposal(review, 'cards', 1)
  const muted = toggleProposedImages(manual)
  assert.equal(reviewedPlan(muted, original).cards.size, 0)
  assert.equal(reviewedPlan(muted, original).terms.size, 1)
  assert.deepEqual([...muted.batch], [0, 2])
  assert.ok(!('batch' in muted.doc))
  assert.equal(review.omitted.size, 0)
  assert.ok(muted.doc.cards.slice(0,3).every(c => c.excluded && c.visibility === 'private'))
  for (let i = 3; i < 6; i++) assert.equal(muted.doc.cards[i], doc.cards[i])
  const back = toggleProposedImages(muted)
  assert.deepEqual([...reviewedPlan(back, original).cards.keys()], [doc.cards[0], doc.cards[2]])
  assert.equal(back.doc.cards[1], manual.doc.cards[1])
  assert.deepEqual([...back.omitted], ['cards1'])
  assert.equal(toggleProposedImages({ ...review, cards:new Map() }).doc, doc)
})
test('批量排除后先恢复一张再单独排除，批量撤销仍不替用户选它', () => {
  const { original, review } = fixture()
  const without = toggleProposedImages(review)
  const pick = toggleProposal(without, 'cards', 0)
  const undo = toggleProposal(toggleProposal(pick, 'cards', 0), 'terms', 0)
  assert.deepEqual([...undo.batch], [1, 2])
  const back = toggleProposedImages(undo)
  assert.ok(back.doc.cards[0].excluded)
  assert.equal(reviewedPlan(back, original).terms.size, 0)
  assert.equal(reviewedPlan(back, original).cards.size, 2)
})
test('撤销排除不能覆盖已换的文件或恢复已经失效的触发语', () => {
  const { doc, original, review } = fixture()
  const excluded = toggleProposedImages(review)
  const cards = excluded.doc.cards.slice()
  cards[0] = { ...cards[0], src:'different' }
  const restored = toggleProposedImages({ ...excluded, doc: { ...excluded.doc, cards } })
  assert.equal(restored.doc.cards[0], cards[0])
  assert.ok(!reviewedPlan(restored, original).cards.has(doc.cards[0]))
  const now = { terms: original.terms, cards: new Map([[doc.cards[1],'改过的词']]) }
  assert.deepEqual([...reviewedPlan(restored, now).cards], [[doc.cards[1], '']])
})
