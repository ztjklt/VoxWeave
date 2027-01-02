import test from 'node:test'
import assert from 'node:assert/strict'
import { scanReview, sparseSensitive } from '../src/materialPrivacy.js'
import { organizeMaterials } from '../src/materialIntake.js'
import { preparePresentation } from '../src/presentationMaterials.js'
import { recommendedCards } from '../src/recommendedCards.js'
import { recommendedTerms } from '../src/recommendedTerms.js'
import { applyRecommendations, manualCard } from '../src/presentationGrant.js'
import { safePresentation } from '../src/presentation.js'

const source = '秋季客流图'
const note = (caption, prefix = '') => '# 线路说明\n' + prefix + '\n![' + caption + '](平面图.jpg)'
const options = {
  readImage: async f => 'data:image/jpeg;base64,' + btoa(await f.text()),
  recognize: async () => ({ empty: true }),
}
const ingest = (markdown, doc = preparePresentation({}), overrides) =>
  organizeMaterials(doc, [new File([markdown], '提纲.md'), new File(['a'], '平面图.jpg', { type: 'image/jpeg' })],
    { ...options, ...overrides })
const approve = doc => applyRecommendations(doc, { cards: recommendedCards(doc), terms: recommendedTerms(doc) })
const open = doc => safePresentation(JSON.parse(JSON.stringify(doc)))

test('a prohibition in a margin, a broken line or a caption survives confident OCR', () => {
  for (const phrase of [
    '请 勿 公\n开', '不对外公开', '不对外转发', '禁止对外展示', '不可外传', '不要投影', '切勿转发',
    '请不要在投影上显示', '这幅图别上屏', '不得展\u200b示', '非公开', '仅限内部', '不得分享',
    '屏幕上不显示', '仅限讲者', '不要把本图投到大屏上', '勿向外发送',
    'Not for distribution', 'For internal use only', 'Please do\nnot distribute', 'Don’t publish',
  ]) {
    const text = '测量详情\n' + phrase + '\n附件'
    assert.equal(scanReview({ text, confidence: 93 }), 'sensitive', phrase)
    assert.ok(sparseSensitive(text, [{ text, confidence: 97 }]), phrase)
  }
})

test('ordinary illustration subjects, affirmative descriptions and negatives about other actions remain eligible', () => {
  for (const text of ['分别展示', '特别展示区', '识别展示对象', '投影仪不能开机', '不投入经费',
    '这不对外观造成影响', '对外开放', '公开展示', '可公开发布', '不投票', '不影响上屏',
    'Do not touch', 'Share a ride', 'Not for sale', 'Confident speakers']) {
    assert.equal(scanReview({ text, confidence: 95 }), '', text)
  }
})

test('matching a caption does not bypass a negative picture, and a warning still permits manual placement', async () => {
  const {doc, warnings} = await ingest(note(source), undefined, {
    recognize: async () => ({ text: '请勿对外展示', confidence: 95 }),
  })
  const card = doc.cards[0]
  assert.equal(card.reviewReason, 'sensitive')
  assert.ok(warnings.some(x => x.includes('核对')))
  assert.equal(recommendedCards(doc).size, 0)
  assert.equal(open(approve(doc)).cards[0].visibility, 'private')
  const manual = open({ ...doc, cards: [manualCard(card, 'manual')] }).cards[0]
  assert.equal(manual.visibility, 'manual')
  assert.equal(manual.src, card.src)
  assert.ok(!manual.quickGranted)
  assert.doesNotMatch(JSON.stringify(doc), /请勿对外展示/u)
})

test('a restricted caption, including its unabridged suffix, retires a duplicate quick grant, not an explicit choice', async () => {
  const base = (await ingest(note(source))).doc
  const selected = approve(base)
  assert.ok(selected.cards[0].quickGranted)
  for (const suffix of ['仅限内部', '不得对外公开', '路'.repeat(82) + '严禁传播']) {
    const markdown = note(source + suffix, '第二场材料')
    const updated = open((await ingest(markdown, selected)).doc)
    assert.equal(updated.cards[0].visibility, 'private', suffix)
    assert.equal(updated.cards[0].reviewReason, 'conflict', suffix)
    assert.equal(updated.cards.length, 1)
    const manual = { ...base, cards: [manualCard(base.cards[0], 'manual')] }
    const kept = open((await ingest(markdown, manual)).doc)
    assert.equal(kept.cards[0].visibility, 'manual')
    assert.equal(kept.cards[0].reviewReason, 'conflict')
  }
})

for (const warning of ['禁止对外展示', '不得对外公开']) test('a new restriction blocks stale proposals and saved quick grants · ' + warning, async () => {
  const { doc } = await ingest(note(source))
  const edit = draft => ({ ...draft, sections: draft.sections.map(s => ({ ...s, text: s.text + '\n' + warning })) })
  const restricted = edit(doc)
  assert.ok(approve(doc).cards[0].quickGranted)
  assert.equal(recommendedCards(restricted).size, 0)
  const replayed = applyRecommendations(restricted, { cards: recommendedCards(doc), terms: new Set() })
  assert.equal(replayed.cards[0].visibility, 'private')
  assert.equal(open(edit(approve(doc))).cards[0].visibility, 'private')
  const explicit = edit({ ...doc, cards: [manualCard(doc.cards[0], 'auto')] })
  assert.equal(open(explicit).cards[0].visibility, 'auto')
})

test('an uncut caption warning on a heading follows children but does not taint the next peer', async () => {
  const files = [new File([
    '# ![场地示意' + '一'.repeat(81) + '严禁外传](平面图.jpg)\n' +
    '## 滨河公园\n![花园步道图](台阶.jpg)\n# 校区导览\n![校区开放图](校区.jpg)'
  ], '目录.md'), ...['平面图', '台阶', '校区'].map((name, i) =>
    new File([String(i)], name + '.jpg', { type: 'image/jpeg' }))]
  const { doc } = await organizeMaterials(preparePresentation({}), files, options)
  assert.deepEqual(approve(doc).cards.map(c => c.visibility), ['private', 'private', 'auto'])
  assert.ok(!doc.outline.includes('严禁外传'))
})

test('a restricted original filename cannot be hidden by a friendlier local caption', async () => {
  const files = [new File(['# 观察记录\n![校区开放图](不对外公开.jpg)'], '目录.md'),
    new File(['1'], '不对外公开.jpg', { type: 'image/jpeg' })]
  const { doc } = await organizeMaterials(preparePresentation({}), files, options)
  assert.equal(recommendedCards(doc).size, 0)
  assert.equal(approve(doc).cards[0].visibility, 'private')
})
