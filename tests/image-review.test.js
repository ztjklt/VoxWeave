import test from 'node:test'
import assert from 'node:assert/strict'
import { imageChecks, checkSummary, checkMessage } from '../src/imageReview.js'
import { manualCard, releaseRecommendations } from '../src/presentationGrant.js'

const unclear = { title: '样品详情', id: 'one', visibility: 'private', reviewReason: 'unclear' }
const sensitive = { title: '结构详图', id: 'two', visibility: 'private', reviewReason: 'sensitive' }
const doc = (...cards) => ({ cards, terms: [], sections: [] })
const message = (card) => checkMessage(card, imageChecks(doc(card)).get(card))

test('only current protected originals enter the review, without copying titles into the summary', () => {
  const clear = { visibility: 'private', title: '普通图片' }
  const cards = [clear, unclear, sensitive, manualCard(clear, 'private')]
  const checks = imageChecks(doc(...cards))
  assert.deepEqual([...checks.keys()], [unclear, sensitive])
  const summary = checkSummary(checks)
  assert.match(summary, /文字不清/)
  assert.match(summary, /限用/)
  assert.doesNotMatch(summary, /样品|结构|普通/)
  assert.equal(imageChecks(doc(clear, manualCard(clear, 'private'))).size, 0)
  assert.equal(imageChecks(doc({...unclear})).has(unclear), false)
})

test('explicitly restricted sources keep their warning even if OCR only returned unclear', () => {
  const card = { ...unclear, sectionId: 'a' }
  for (const data of [{manualOnly:true}, {private:true}, {text:'本文件禁止对外展示。'}]) {
    const input = { ...doc(card), sections: [{id:'a', ...data}] }
    const checks = imageChecks(input)
    const text = checkMessage(card, checks.get(card))
    assert.match(text, /章节/)
    assert.match(text, /仅自己/)
    assert.doesNotMatch(text, /自动展示|确认可公开后/)
  }
  assert.match(message(sensitive), /仅自己/)
  assert.doesNotMatch(message(sensitive), /自动展示|确认可公开后/)
})

test('manual permission persists independently of bulk access and is not described as pending', () => {
  const conflict = manualCard({ ...unclear, reviewReason:'conflict' }, 'auto')
  const granted = {visibility:'auto',quickGranted:true}
  const input = doc(granted, conflict)
  const before = checkSummary(imageChecks(input))
  assert.match(before, /冲突/)
  assert.match(before, /自动展示/)
  assert.equal(checkSummary(imageChecks(releaseRecommendations(input))), before)
  assert.match(message(conflict), /自动展示/)
  assert.match(message(manualCard(unclear, 'private')), /已选仅自己/)
  assert.match(message(manualCard(unclear, 'manual')), /仅手动/)
  assert.match(message(unclear), /核对原图/)
  assert.match(message({...unclear,visibility:undefined}), /旧/)
})

test('the scan itself, a warning or a masked copy never becomes a grant', () => {
  const card = { title: '插页', sectionId: 'page', visibility: 'private' }
  const scanned = { ...doc(card), sections: [{id:'page',ocrConfidence:97}] }
  const checks = imageChecks(scanned)
  assert.equal(checks.get(card), 'scanned')
  assert.match(checkMessage(card, 'scanned'), /不能代替原图授权/)
  for (const reason of ['masked', 'animated', 'skipped', 'unavailable']) {
    const item = Object.freeze({ ...card, reviewReason:reason })
    assert.equal(imageChecks(doc(item)).get(item), reason)
    assert.doesNotMatch(message(item), /自动展示/)
  }
  for (const field of ['title', 'credit', 'keywords']) {
    const limited = {...unclear, [field]:'请勿上屏'}
    assert.match(message(limited), /未经许可/)
    assert.doesNotMatch(message(limited), /自动展示/)
  }
})
