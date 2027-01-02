import assert from 'node:assert/strict'
import test from 'node:test'
import { strToU8, zipSync } from 'fflate'
import { organizeMaterials } from '../src/materialIntake.js'
import { preparePresentation } from '../src/presentationMaterials.js'
import { recommendedCards } from '../src/recommendedCards.js'
import { recommendedTerms } from '../src/recommendedTerms.js'
import { applyRecommendations, manualCard } from '../src/presentationGrant.js'
import { safePresentation } from '../src/presentation.js'

const first = '下面是沿岸平面图。\n![沿岸平面图](a.png)'
const second = '然后是园区建筑图。\n![园区建筑图](b.png)'
const note = text => new File([text], '展板.md')
const neighbour = () => new File(['# 路线说明\n这里有个名为「梨苑」的花园。\n![交通线路图](c.png)'], '导览.md')
const images = (...items) => items.map(id => new File([id], id + '.png', { type: 'image/png' }))
const ingest = (files, doc = preparePresentation({})) => organizeMaterials(doc, files, {
  readImage: async f => 'data:image/png;base64,' + btoa(await f.text()),
  recognize: async () => ({ empty: true }),
})
const accept = doc => safePresentation(applyRecommendations(doc, { cards: recommendedCards(doc), terms: recommendedTerms(doc) }))
const states = doc => accept(doc).cards.map(c => c.visibility)

test('a direct next-illustration ban remains attached across an inferred speech break', async () => {
  for (const phrase of ['下图禁止外传。','下一张图不对外公开。','请勿展示下一张图。','下幅插图：仅供内部。']) {
    const {doc,warnings} = await ingest([note([phrase, first, second].join('\n')), ...images('a','b')])
    assert.deepEqual(states(doc), ['private', 'auto'], phrase)
    assert.ok(warnings.some(w => w.includes('仅手动')))
    const chosen = safePresentation({ ...doc, cards: [manualCard(doc.cards[0], 'manual'), doc.cards[1]] })
    assert.equal(chosen.cards[0].visibility, 'manual')
    assert.equal(chosen.cards[0].src, doc.cards[0].src)
  }
})

test('a direct file restriction covers all its local chapters but not another document or folder', async () => {
  for (const notice of ['本材料不得对外公开。','整份文件禁止传播','请勿分享本文档','本报告：仅限内部']) {
    const text = [notice, '# 结构设计', first, '# 整修项目', '名为「涧鹿」的工序。', second].join('\n')
    const {doc} = await ingest([note(text), neighbour(), ...images('a','b','c')])
    assert.deepEqual(states(doc), ['private', 'private', 'auto'], notice)
    assert.ok(![...recommendedTerms(doc)].some(t=>t.name==='涧鹿'))
    assert.ok([...recommendedTerms(doc)].some(t=>t.name==='梨苑'))
  }
})

test('no transfer through a prior reference, a quotation, an unrelated denial, or an explicit chapter', async () => {
  for (const notice of ['上一张图禁止外传。', '有人说“下图禁止外传”。', '本报告的附页禁止外传。', '下图可以公开。',
    '下一张图禁止外传。\n# 新的单独章节']) {
    const {doc} = await ingest([note(notice+'\n'+first), ...images('a')])
    assert.deepEqual(states(doc), ['auto'], notice)
  }
})

test('the archive path is part of ownership, not a reason to limit a sibling file with the same local name', async () => {
  const zip = zipSync({
    'x/note.md': strToU8('整份文件禁止传播。\n# 线路\n![沿岸平面图](a.png)'),
    'x/a.png': strToU8('p'),
    'y/note.md': strToU8('# 路线\n![书店交通图](a.png)'),
    'y/a.png': strToU8('q'),
  })
  const {doc} = await ingest([new File([zip], '资料.zip')])
  const result = accept(doc)
  assert.equal(result.cards.find(c => c.title === '沿岸平面图').visibility, 'private')
  assert.equal(result.cards.find(c => c.title === '书店交通图').visibility, 'auto')
})

test('a missed first file consumes the reference and a restricted duplicate retires just the quick grant', async () => {
  const pair = note(['下图禁止外传。', first, second].join('\n'))
  const missed = await ingest([pair, ...images('b')])
  assert.deepEqual(states(missed.doc), ['auto'])
  const one = accept((await ingest([note('![沿岸平面图](a.png)'), ...images('a')])).doc)
  assert.ok(one.cards[0].quickGranted)
  const duplicate = (await ingest([pair, ...images('a','b')], one)).doc
  assert.equal(duplicate.cards[0].visibility, 'private')
  assert.equal(duplicate.cards[0].reviewReason, 'conflict')
  const selected = { ...one, cards:[manualCard(one.cards[0],'manual')] }
  const kept = await ingest([pair, ...images('a','b')], selected)
  assert.equal(kept.doc.cards[0].visibility, 'manual')
})
