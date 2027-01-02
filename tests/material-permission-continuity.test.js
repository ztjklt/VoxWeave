import { test } from 'node:test'
import assert from 'node:assert/strict'
import { placePosters, presentationCue, safePresentation } from '../src/presentation.js'
import { preparePresentation, presentationHints } from '../src/presentationMaterials.js'
import { rebuildMaterials } from '../src/presentationImport.js'
import { removeSection } from '../src/materialIntake.js'
import { recommendedCards } from '../src/recommendedCards.js'
import { recommendedTerms } from '../src/recommendedTerms.js'
import { reopenMaterials } from '../src/presentationScope.js'
import {
  applyRecommendations, keepPrivateCopy, manualCard, manualTerm, recheckGrants, releaseRecommendations,
} from '../src/presentationGrant.js'
import { contextPayload } from '../src/asrSession.js'
import { buildAsrContext, parseContextFrame } from '../server/asrContext.js'

// Distinct source markers, no pixel or microphone claims.
const png = word => 'data:image/png;base64,' + Buffer.from(word).toString('base64')
const full = (title, id = 'parent') => ({
  title, id, src: png(id), keywords: '', sectionId: 'a', visibility: 'auto',
})
const cut = { src: png('crop'), region: [0.1, 0.25, 0.6, 0.8] }
const section = (id, title, name) => ({ id, title, text: '测序记录「' + name + '」的变化。', share: false })
const current = (doc, sections = doc.sections, cards = doc.cards) =>
  rebuildMaterials(doc, sections, cards, sections.map(s => s.text).join('\n'))
const approve = doc => applyRecommendations(doc, { terms: recommendedTerms(doc), cards: recommendedCards(doc) })
const hints = doc => buildAsrContext(parseContextFrame(
  'context:' + JSON.stringify(contextPayload(null, presentationHints(doc, '手填词'))),
)).hotwords

function documentWithTerm(name) {
  const first = section('a', '光栅测量', name)
  return preparePresentation({
    outline: first.text, sections: [first],
    cards: [{ ...full('焦面位移图'), visibility: 'private' }],
  })
}

test('明确排除后，旧的章节短口令失效。独立授权的图片名和手填热词仍可用', () => {
  const term = '斜入射仪'
  const doc = approve(documentWithTerm(term))
  assert.equal(presentationCue(term, doc.cards), doc.cards[0])
  assert.deepEqual(hints(doc), { 手填词: 5, [term]: 5 })
  const pending = { ...doc, terms: doc.terms.map(t => t.name === term ? manualTerm(t, false) : t) }
  for (const next of [recheckGrants(pending), current(pending), safePresentation(pending)]) {
    assert.deepEqual(hints(next), { 手填词: 5 })
    assert.equal(presentationCue(term, next.cards), null)
    assert.equal(presentationCue('焦面位移图', next.cards), next.cards[0])
    assert.ok(!next.cards[0].cueHints?.includes(term))
    const again = approve(releaseRecommendations(next))
    assert.equal(presentationCue(term, again.cards), null)
    assert.deepEqual(hints(again), { 手填词: 5 })
  }
})

test('同名新章、隐藏新章、同章第二张图都能让旧短口令失效，去掉冲突后也不追认', () => {
  const term = '斜入射仪'
  const doc = approve(documentWithTerm(term))
  const extra = section('b', '波长测量', term)
  const other = { ...full('相位漂移图', 'other'), visibility: 'private' }
  for (const next of [
    current(doc, [...doc.sections, extra]),
    current(doc, [...doc.sections, { ...extra, private: true }]),
    current(doc, doc.sections, [...doc.cards, other]),
    safePresentation({ ...doc, sections: [...doc.sections, extra] }),
  ]) {
    assert.equal(presentationCue(term, next.cards), null)
    assert.equal(presentationCue('焦面位移图', next.cards), next.cards[0])
    assert.equal(presentationCue('相位漂移图', next.cards), null)
    assert.equal(presentationCue(term, current(next, doc.sections, [next.cards[0]]).cards), null)
    assert.deepEqual(hints(next), { 手填词: 5, [term]: 5 })
  }
  assert.equal(presentationCue(term, doc.cards), doc.cards[0])
})

test('同名词的首章被移除时，只沿用排除选择，不保留已删章节的读音或别名', () => {
  const doc = documentWithTerm('Ion Forge')
  const sibling = section('b', '备件测量', 'ION FORGE')
  const next = current(doc, [...doc.sections, sibling])
  const denied = { ...next, terms: next.terms.map(t => t.name === 'Ion Forge'
    ? manualTerm({ ...t, reading: '自用读音', aliases: '自用别名' }, false) : t) }
  const clean = removeSection(denied, denied.sections[0])
  const kept = clean.terms.find(t => t.name.toLowerCase() === 'ion forge')
  assert.equal(kept?.sectionId, 'b')
  assert.equal(kept.excluded, true)
  assert.doesNotMatch(JSON.stringify(clean), /自用读音|自用别名/u)
  assert.deepEqual(hints(approve(clean)), { 手填词: 5 })
  // A fully wide spelling is not currently extracted as an ASR candidate.
  // It must not silently turn a removed name or reading into an allowed one.
  const wide = current(denied, [denied.sections[0], section('b', '备件测量', 'Ｉｏｎ Ｆｏｒｇｅ')])
  const left = removeSection(wide, wide.sections[0])
  assert.deepEqual(hints(approve(left)), { 手填词: 5 })
  assert.doesNotMatch(JSON.stringify(left), /自用读音|自用别名/u)
  const empty = removeSection(clean, clean.sections[0])
  assert.ok(!empty.terms.some(t => t.name.toLowerCase() === 'ion forge'))
})

test('私密标记在保存与重开后继续保护热词，手选读音、手动图和明确排除均保留', () => {
  const doc = documentWithTerm('斜入射仪')
  const term = doc.terms.find(t => t.name === '斜入射仪')
  doc.terms = [
    { ...term, private: true, selected: true },
    manualTerm({ ...term, name: '圆弧尺', reading: '圆弧标尺' }, true),
    manualTerm({ ...term, name: '银盐板' }, false),
  ]
  doc.cards.push(manualCard(full('刻度参照', 'manual'), 'manual'))
  const expected = { 手填词: 5, 圆弧尺: 5, 圆弧标尺: 5 }
  assert.deepEqual(hints(doc), expected)
  const saved = safePresentation(approve(doc))
  assert.deepEqual(hints(saved), expected)
  const opened = reopenMaterials({ presentation: saved }, { id: 'local', manualHints: '手填词' })
  assert.equal(opened.hints, '手填词,圆弧尺,圆弧标尺')
  assert.equal(opened.desk.presentation.cards[1].visibility, 'manual')
  assert.equal(opened.desk.presentation.terms[2].excluded, true)
  assert.equal(safePresentation({ ...doc, terms: [{ ...term, private: 'yes' }] }), undefined)
})

function placed(cards, speech) {
  const rows = speech.map((row, i) => ({
    sourceId: 'row-' + i, order: i, speaker: 1, beginMs: i * 1100, endMs: i * 1100 + 800,
    ...(typeof row === 'string' ? { text: row } : row),
  }))
  const graph = { sceneMode: 'auto', branches: [], weights: {} }
  let id = 0
  placePosters(graph, cards, rows, () => null, {
    key: () => 'v' + ++id, narrated: true, safe: () => true, posterRows: new Set(rows),
    evidence: new Map(rows.map(r => [r.sourceId, r])),
    publicTime: new Map(rows.map(r => [r.sourceId, r.order])),
  })
  return graph.branches.flatMap(b => b.groups.flatMap(g => g.items.map(item => item.image)))
}

test('只要求局部但选区已失效，不能退回整页。原图内普通方向指示和图名照用', () => {
  const card = full('储料槽剖面')
  const [, part] = keepPrivateCopy([card], 0, cut, 'crop')
  for (const cards of [[card], [card, part], [card, { ...part, title: '溢流段' }]]) {
    for (const text of [
      '请看储料槽剖面的选区。', '只展示裁剪后的储料槽剖面。', '请看储料槽剖面裁剪部分。',
      '请看储料槽剖面局部。', '请看储料槽剖面的截取部分。', '请看储料槽剖面，只放局部。',
    ]) assert.deepEqual(placed(cards, [text]), [], text)
    assert.deepEqual(placed(cards, ['请看储料槽剖面的右上角。']), [card.src])
    assert.deepEqual(placed(cards, ['请看储料槽剖面整页。']), [card.src])
  }
  for (const name of ['局部热膨胀', '选区分布图', '皮革裁剪图']) {
    const original = full(name)
    assert.deepEqual(placed([original], ['请看' + name + '。']), [original.src])
  }
})

const topics = ['花纹拓本', '釉面色谱', '潮位曲线', '丝网走线', '转子截面',
  '果房记录', '刻刀图谱', '库房动线', '标本色卡', '方言分布图']
for (const [i, name] of topics.entries()) test('局部与原件同名时的正反对照 ' + (i + 1), () => {
  const [original, crop] = keepPrivateCopy([full(name)], 0, cut, 'part')
  const selected = { ...manualCard(crop, 'auto'), keywords: name }
  const cards = [original, selected]
  const suffix = ['局部', '的局部', '选区', '的选区', '截取部分', '的截取部分'][i % 6]
  const command = '请看' + name + suffix + '。'
  const masked = [original, manualCard(selected, 'private')]
  const reopened = [original, manualCard(masked[1], 'auto')]
  const pairs = [
    [cards, [i % 2 ? '不要展示' + name + suffix : '请先别看' + name + suffix]],
    [cards, ['请看' + name + '。']],
    [cards, [i % 2 ? '下次再看' + name + suffix : '稍后展示' + name + suffix]],
    [cards, [i % 2 ? '他刚才说：“' + command + '”' : '举例，' + command]],
    [cards, [{ text: command, private: true }]],
    [[original, manualCard(selected, 'manual')], [command]],
    [masked, [command, command], reopened],
  ]
  for (const [options, negative, positive = cards] of pairs) {
    assert.deepEqual(placed(options, negative), [], JSON.stringify(negative))
    assert.deepEqual(placed(positive, [command]), [cut.src])
  }
  assert.deepEqual(placed(cards, [{ text: command, final: false }]), [])
  assert.deepEqual(placed(cards, ['请看' + name + '的', { text: '选区。', speaker: 2 }]), [])
  assert.deepEqual(placed(cards, ['请看' + name + '的', '选区。']), [cut.src])
})

test('改写另一个词时明确排除相同读音，旧快速授权同步失效，独立手选仍保留', () => {
  const doc = documentWithTerm('折光仪')
  const term = doc.terms.find(t => t.name === '折光仪')
  const chosen = manualTerm({ ...term, name: '视场直径' }, true)
  const first = { ...term, reading: '折光仪', name: '折光单元', custom: true }
  const setup = { ...doc, terms: [first, chosen] }
  const active = applyRecommendations(setup, { terms: new Set([first]), cards: new Map() })
  assert.ok(active.terms[0].quickGranted)
  const deny = manualTerm(term, false)
  const changed = recheckGrants({ ...active, terms: [...active.terms, deny] })
  assert.deepEqual(hints(changed), { 手填词: 5, 视场直径: 5 })
  assert.equal(changed.terms[0].selected, false)
  assert.equal(changed.terms[1], chosen)
  assert.deepEqual(hints(recheckGrants({ ...changed, terms: changed.terms.slice(0, 2) })), hints(changed))
})

test('新章节没有可读来源时，旧的批量图词授权不生效，独立手动图不被改写', () => {
  const doc = approve(documentWithTerm('斜入射仪'))
  const manual = manualCard(full('晶面角度', 'manual'), 'manual')
  const cards = [...doc.cards, manual]
  for (const sections of [[], [{ ...doc.sections[0], private: true }]]) {
    const adjusted = safePresentation({ ...doc, cards, sections })
    assert.ok(adjusted)
    assert.equal(presentationCue('焦面位移图', adjusted.cards), null)
    assert.deepEqual(hints(adjusted), { 手填词: 5 })
    assert.equal(adjusted.cards[1].visibility, 'manual')
  }
})
