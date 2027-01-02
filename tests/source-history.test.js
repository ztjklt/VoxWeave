import test from 'node:test'
import assert from 'node:assert/strict'
import { legacyProjection } from '../src/legacyPublication.js'
import { cueList, safeHistory, snapshot } from '../src/playbook.js'
import { publicHistory, sceneAllowed } from '../src/publicHistory.js'

const pixels = 'data:image/png;base64,b3JpZ2luYWw='
const stock = '/art/ink-bike.webp'
const request = '请看资料里的自行车照片。'
const ordinary = '我骑自行车去了公园。'
function session(text, photos = {}) {
  return {
    id: 'history', writer: 'excerpt', title: '骑行分享',
    records: [{ text, at: '00:00', speaker: '甲' }, { text: '第二段介绍路线。', at: '00:05', speaker: '甲' }],
    outline: [
      { label: '交通', topicId: 'a', points: [text] },
      { label: '线路', topicId: 'b', points: ['第二段介绍路线'] },
    ],
    sources: { 交通: [0], 线路: [1] }, photos,
  }
}
function cut(live, src, text = live.records[0].text) {
  const scene = { kind: 'illustration', theme: 'ink', text, source: '原文', img: src }
  return snapshot(scene, { indices: [0] }, live, live.records, 100)
}
function picked(text, src) {
  const live = session(text, { 交通: { src } })
  const deck = cueList(live.records, live, false).deck
  const item = deck.find(c => c.kind === 'illustration' && c.indices?.includes(0))
  assert.equal(item?.img, src)
  return { live, shot: snapshot(item, item, live, live.records, 100) }
}

for (const line of [request, '展示我拍的自行车原图。', '请找一张自行车的照片。']) {
  test('旧图库候选不能作为指定媒介回放或重发  ' + line, () => {
    const live = session(line)
    const shot = cut(live, stock)
    const quote = snapshot({ kind: 'quote', text: line }, { indices: [0] }, live, live.records, 200)
    const stored = safeHistory([shot, quote])
    const view = legacyProjection(live)
    assert.equal(sceneAllowed(view, shot.scene, shot.ids), false)
    assert.deepEqual(publicHistory(view, stored), [stored[1]])
    assert.equal(stored[0].scene.img, stock)
    assert.equal(publicHistory(view, [{ ...shot, version: null, ids: [] }]).length, 0)
  })
}
test('短标题不是原话，图像不能绕过完整原话的限定', () => {
  const live = session(request)
  assert.equal(publicHistory(legacyProjection(live), [cut(live, stock, '自行车')]).length, 0)
  const normal = session(ordinary)
  assert.equal(publicHistory(legacyProjection(normal), [cut(normal, stock, request)]).length, 0)
})
test('保留同话题的手选图片、手选图库及正常叙述的旧插图', () => {
  for (const src of [pixels, stock, '/relay/scene.webp']) {
    const { live, shot } = picked(request, src)
    assert.deepEqual(publicHistory(legacyProjection(live), [shot]), [shot])
  }
  for (const line of [ordinary, '我们讲了自行车照片的构图。', '请用手绘示意图来介绍自行车。']) {
    const live = session(line)
    const shot = cut(live, stock)
    assert.deepEqual(publicHistory(legacyProjection(live), [shot]), [shot])
  }
})
test('不能借用另一条发言的选图、已移除的图或改成自动生成的图', () => {
  for (const src of [pixels, stock]) {
    const { live, shot } = picked(request, src)
    for (const photos of [{}, { 线路: { src } }, { 交通: { src, automatic: true, generatedBy: 'gemini' } }]) {
      assert.equal(publicHistory(legacyProjection({ ...live, photos }), [shot]).length, 0)
    }
    const revised = { ...live, records: live.records.map(r => ({ ...r, private: true })) }
    assert.equal(publicHistory(legacyProjection(revised), [shot]).length, 0)
  }
})
test('普通手选图也不能跨话题借用同样的像素', () => {
  const { live, shot } = picked(ordinary, pixels)
  assert.deepEqual(publicHistory(legacyProjection(live), [shot]), [shot])
  const elsewhere = { ...live, photos: { 线路: { src: pixels } } }
  assert.equal(publicHistory(legacyProjection(elsewhere), [shot]).length, 0)
  const ambiguous = { ...live, sources: { 交通: [0], 线路: [0, 1] } }
  assert.equal(publicHistory(legacyProjection(ambiguous), [shot]).length, 0)
})
test('保留普通讲述明确持有的生成图，拒绝改口后过期的帧', () => {
  const live = session(ordinary, { 交通: { src: pixels, automatic: true, generatedBy: 'gemini' } })
  const card = cueList(live.records, live, false).deck.find(c => c.kind === 'illustration')
  assert.equal(card?.img, pixels)
  const shot = snapshot(card, card, live, live.records, 100)
  assert.deepEqual(publicHistory(legacyProjection(live), [shot]), [shot])
  const edits = { ...live, records: [{ ...live.records[0], text: '我改坐地铁了。' }, live.records[1]] }
  assert.equal(publicHistory(legacyProjection(edits), [shot]).length, 0)
})
