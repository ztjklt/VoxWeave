import assert from 'node:assert/strict'
import test from 'node:test'
import { archiveAccess, canvasData, incompleteArchive, startArchive } from '../src/sessions.js'
import { versionRestricted } from '../src/archiveSafety.js'
import { observeArchive } from '../src/archivePublication.js'
import { contextPayload } from '../src/asrSession.js'
import { buildAsrContext, parseContextFrame } from '../server/asrContext.js'
import { presentationCue } from '../src/presentation.js'
import { applyRecommendations, manualCard, manualTerm, releaseRecommendations } from '../src/presentationGrant.js'
import { presentationHints, preparePresentation } from '../src/presentationMaterials.js'
import { reopenMaterials } from '../src/presentationScope.js'
import { recommendedTerms } from '../src/recommendedTerms.js'
import { recommendedCards } from '../src/recommendedCards.js'
import { removeSection } from '../src/materialIntake.js'

const image = id => 'data:image/png;base64,' + Buffer.from(id).toString('base64')
const title = '潮线分布图'
const name = '验潮尺'
const manual = '手写词'
const card = { id: 'shore', src: image('shore'), title, keywords: '' }
const section = { id: 'tide', text: '使用「验潮尺」观测水位。', title: '潮间带', share: false }
function grant() {
  const base = preparePresentation({ outline: section.text, sections: [section],
    cards: [{ ...card, sectionId: section.id, visibility: 'private' }] })
  const doc = applyRecommendations(base, { terms: recommendedTerms(base), cards: recommendedCards(base) })
  assert.ok(doc.terms.some(t => t.name === name && t.quickGranted))
  assert.ok(doc.cards[0].quickGranted && presentationCue('请看' + title, doc.cards))
  return doc
}
const row = doc => ({ id: 'one', title: '观察记录', outline: [], records: [], desk: { presentation: doc },
  manualHints: manual, hints: presentationHints(doc, manual) })
function hotwords(data) {
  const opened = reopenMaterials(data.desk, data)
  const frame = contextPayload(data, opened.hints ?? data.hints)
  return buildAsrContext(parseContextFrame('context:' + JSON.stringify(frame))).hotwords
}

test('旧档资料校验失败时，合成热词串不能退回手填输入', () => {
  const raw = row(grant())
  raw.desk.presentation.cards[0].src = 'broken'
  assert.deepEqual(hotwords(canvasData(raw)), { [manual]: 5 })
  delete raw.manualHints
  const damaged = canvasData(raw)
  assert.ok(incompleteArchive(raw, damaged))
  assert.equal(damaged.desk.presentation, undefined)
  assert.deepEqual(hotwords(damaged), {})
  assert.deepEqual(hotwords(canvasData({ ...raw, desk: {}, hints: manual })), { [manual]: 5 })
})

test('重开早期图片时只继承明确可见性，手选自动和手放原样保留', () => {
  const picked = manualCard({ ...card, id: 'chosen', src: image('chosen'), title: '起伏曲线图' }, 'auto')
  const held = manualCard({ ...card, id: 'held', src: image('held'), title: '操作示意稿' }, 'manual')
  for (const doc of [{ outline: '', cards: [card, picked, held] }, preparePresentation({ cards: [card, picked, held] })]) {
    const data = canvasData(row(doc))
    const restored = reopenMaterials(data.desk, data).desk.presentation
    assert.equal(presentationCue('请看' + title, restored.cards), null)
    assert.equal(presentationCue('请看' + picked.title, restored.cards)?.src, picked.src)
    assert.deepEqual(restored.cards[2], held)
    assert.equal(data.desk.presentation.cards[0].visibility, undefined)
  }
})

// In-memory readonly adapter for the same comparison used by active windows.
function reader(t, current) {
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')
  const db = {
    transaction(names, mode) {
      assert.deepEqual([names, mode], [['sessions'], 'readonly'])
      const tx = { objectStore: () => ({
        get(id) {
          const req = { result: structuredClone(current(id)) }
          queueMicrotask(() => { req.onsuccess(); tx.oncomplete() })
          return req
        },
      }) }
      return tx
    },
  }
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: { open() {
    const req = { result: db }
    queueMicrotask(() => req.onsuccess())
    return req
  } } })
  t.after(() => {
    db.onclose?.()
    if (prior) Object.defineProperty(globalThis, 'indexedDB', prior)
    else delete globalThis.indexedDB
  })
}

test('另一窗口收紧本场授权时，活跃窗口不能沿用已移除的原图或专名', async t => {
  const doc = grant()
  const before = canvasData(row(doc))
  const cursor = startArchive(before, true)
  let current = { ...before, desk: { ...before.desk, notes: '补充手记' } }
  reader(t, id => id === before.id && current)
  assert.equal(await archiveAccess(cursor), '')
  for (const [reason, edited] of [
    ['删章', removeSection(doc, doc.sections[0])],
    ['移除图片', { ...doc, cards: [] }],
    ['同名换图', { ...doc, cards: [{ ...doc.cards[0], src: image('other') }] }],
    ['排除专名', { ...doc, terms: doc.terms.map(x => x.name === name ? manualTerm(x, false) : x) }],
    ['撤销一键授权', releaseRecommendations(doc)],
    ['移除文件', undefined],
  ]) {
    current = row(edited)
    assert.equal(await archiveAccess(cursor), 'restricted', reason)
  }
  // A passive historical copy cannot revive a quick grant in the first place.
  const passive = canvasData(row(releaseRecommendations(doc)))
  assert.equal(versionRestricted(before, passive), false)
  assert.equal(await archiveAccess(startArchive(passive, true)), '')
})

test('一次性授权不能替代已撤下的长期手选，迟到核查不能重新放行', async t => {
  const doc = grant()
  const chosen = canvasData(row({ ...doc, cards: doc.cards.map(c => manualCard(c, 'auto')) }))
  const cursor = startArchive(chosen, true)
  let current = chosen
  reader(t, () => current)
  let hold = false, arrived, release
  const pending = new Promise(resolve => { arrived = resolve })
  const gate = new Promise(resolve => { release = resolve })
  const monitor = observeArchive(cursor, () => cursor, () => {}, async owner => {
    const result = await archiveAccess(owner)
    if (hold) {
      hold = false
      arrived()
      await gate
    }
    return result
  }, () => () => {})
  t.after(() => monitor.close())
  assert.equal(await monitor.ready, true)
  hold = true
  const stale = monitor.verify()
  await pending
  current = row(doc)
  assert.equal(monitor.verify(), stale)
  assert.equal(monitor.outputBlocked(), true)
  release()
  assert.equal(await stale, false)
  assert.equal(cursor.archiveIssue, 'restricted')
  current = chosen
  assert.equal(await monitor.verify(), false)
  assert.equal(monitor.outputBlocked(), true)
})
