import test from 'node:test'
import assert from 'node:assert/strict'
import { requestedMedium } from '../src/sourceMedia.js'
import { offerOriginalPicker } from '../src/presentation.js'
import { livingDetail, pictureFor, retainedPicture } from '../src/motion/album.js'
import { plainVerse } from '../src/motion/spread.js'
import { permittedArtwork } from '../src/artPlan.js'
import { arrange } from '../src/composition.js'
import { legacyProjection } from '../src/legacyPublication.js'
import { snapshot } from '../src/playbook.js'
import { publicHistory } from '../src/publicHistory.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { fillAccess, fillPlan } from '../src/engine/canvasFill.js'
import { stageView } from '../src/editorial.js'
import { appendExcerpt, transcriptRows } from '../src/corrections.js'
import { identifyTopics } from '../src/topicFlow.js'
import { layoutField } from '../src/fieldLayout.js'
import { fieldIllustrations } from '../src/fieldIllustrations.js'

const src = 'data:image/png;base64,cGFnZQ=='
const chosen = 'data:image/png;base64,bWluZQ=='
const card = { id: 'p', title: '风车照片', src, visibility: 'auto', quickGranted: true }
const shelf = { cards: [{ ...card, title: '附录', visibility: 'manual' }] }
const prompt = text => offerOriginalPicker(shelf, { text })

function project(text, cards = [], { picked = false, veto = false } = {}) {
  const records = transcriptRows([{ recorded: true, speaker: '讲者', begin: 1, end: 4, text }])
  const excerpt = appendExcerpt([], {}, records[0], 0)
  const outline = identifyTopics(excerpt.outline)
  const label = outline[0]?.label
  if (veto) assert.equal(outline.length, 0, text)
  else assert.ok(label, text)
  const photos = picked ? { [label]: { src: chosen, automatic: false } } : {}
  // Exercise the queue planner with local flags only. No requests are sent.
  const grant = { provider: 'gemini', status: { gemini: true, deepseek: true } }
  const session = {
    ...excerpt, outline, records, photos, id: 'act', title: '说明', writer: 'excerpt',
    motionSession: true, sceneMode: 'auto', theme: 'ink', autoArt: true, allowUpload: true,
    ...fillAccess({ grant, photos: true, limit: 2 }),
  }
  const stage = stageView(session)
  const shadow = createShadow(session.id)
  shadow.sync(records, [], { restoring: true })
  const projection = projectStage(stage, shadow, { presentationCards: cards })
  const { graph } = projection
  const plan = fillPlan({ graph, session, projection, rows: shadow.rows, theme: 'ink', allowDraw: true, allowPhoto: true })
  assert.deepEqual(plan.queue, [], text)
  const scene = { kind: 'illustration', text, source: '原文', theme: 'ink', img: '/art/ink-camera.webp' }
  const shot = snapshot(scene, { indices: [0] }, stage, records)
  assert.deepEqual(publicHistory(legacyProjection(stage), [shot]), [], text)
  return [true, false].flatMap(simpleMotion => {
    const { nodes } = layoutField(graph, { simpleMotion, scenes: true })
    const notes = nodes.filter(n => n.kind === 'note')
    if (veto) assert.equal(notes.length, 0, text)
    else assert.ok(notes.length && notes.every(n => n.label), text)
    return notes
  })
}

function noSubstitute(text, cards) {
  assert.equal(prompt(text), false, text)
  assert.equal(permittedArtwork(text), false, text)
  assert.equal(permittedArtwork(text, true), false, text)
  assert.ok(!arrange([{ text }]).some(c => c.img), text)
  const event = { serial: 4, text, final: false }
  assert.ok(!livingDetail(event, event)?.picture, text)
  const notes = project(text, cards)
  for (const n of notes) {
    assert.ok(!n.image && !n.penKey && (!n.performance || plainVerse(n.performance)), text)
    assert.equal(fieldIllustrations([n]).size, 0, text)
  }
}

test('读书进度不再发出原件请求，明确的翻页和页面证据保持独立', () => {
  for (const text of ['翻到第六页就到了故事的结尾。', '看完第十六页再开始分工。', '翻到第七页时下课铃响了。']) {
    assert.equal(requestedMedium(text), undefined, text)
    noSubstitute(text)
  }
  for (const text of ['请打开第六页。', '翻到第三页就行了。', '看完第四页再展示原图。']) {
    assert.equal(requestedMedium(text), 'original', text)
    assert.equal(prompt(text), true, text)
  }
  const evidence = '看完第八页才发现图上写着公交车站。'
  assert.equal(requestedMedium(evidence), 'original')
  noSubstitute(evidence)
})

test('转交的是影像本身，现场、历史和外发候选均不补相机或题材图', () => {
  for (const text of [
    '我们这张照片刚刚寄给编辑。', '我把展厅照片寄给了同事。', '相片已经送达。',
    '这张图纸交给了师傅。', '照片寄出去之后才发现没写日期。', '拍好一张照片后发给我。',
    '她发了一张蝴蝶的照片。', '前台刚签收了寄来的图片。',
  ]) {
    assert.equal(requestedMedium(text), undefined, text)
    noSubstitute(text)
  }
  const named = '她发了一张蝴蝶的照片。'
  assert.equal(pictureFor(named)?.word, '蝴蝶')
  assert.equal(retainedPicture('蝴蝶', named, { word: '蝴蝶', picture: 'garden' }), false)
  assert.equal(pictureFor('我把展厅照片寄给了同事。'), undefined)
  const captured = '她把大树拍了两张照片寄给编辑。'
  assert.equal(permittedArtwork(captured), false)
  assert.equal(permittedArtwork(captured, true), false)
  const [local] = project(captured)
  assert.deepEqual([local.penKey, local.penWord], ['camera', '拍了两张照片'])
})

test('寄送一句可以匹配本场唯一获准的原图，未获准、同名和谢绝展示均不投', () => {
  const text = '风车照片寄给编辑。'
  assert.equal(prompt(text), false)
  assert.ok(project(text, [card]).every(n => n.image === src))
  assert.ok(project(text, [card], { picked: true }).every(n => n.image === chosen))
  for (const cards of [
    [], [{ ...card, visibility: 'manual' }], [{ ...card, visibility: 'private' }],
    [{ ...card, excluded: true }], [card, { ...card, id: 'b', src: chosen }],
  ]) noSubstitute(text, cards)
  const stop = '风车照片寄给编辑，请不要展示。'
  assert.equal(prompt(stop), false)
  assert.deepEqual(project(stop, [card], { veto: true }), [])
})

test('指明寄来的原件和描述送件动作的公开照片不能互换', () => {
  for (const text of ['请看我寄给你的照片。', '请查看我昨天寄给同事的照片。', '请打开我收到的相片。']) {
    assert.equal(requestedMedium(text), 'original', text)
    assert.equal(prompt(text), true, text)
    assert.equal(permittedArtwork(text, true), false, text)
  }
  for (const text of ['请找一张邮局照片。', '请找一张快递员送达包裹的照片。', '请找一张鸟儿发出叫声的照片。']) {
    assert.equal(requestedMedium(text), 'photo', text)
    assert.equal(prompt(text), false, text)
    assert.equal(permittedArtwork(text, true), true, text)
  }
  for (const text of ['我把信件寄出去了。', '我在快递站拍了一张照片。', '拍完照片才发现相机发出响声。']) {
    assert.equal(requestedMedium(text), undefined, text)
    assert.equal(permittedArtwork(text), true, text)
  }
})
