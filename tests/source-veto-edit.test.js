import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createShadow, posterClock } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { snapshotFor } from '../src/engine/storage.js'
import { publicationRights } from '../src/engine/publication.js'
import { appendExcerpt, correctionPatch } from '../src/corrections.js'
import { stageView } from '../src/editorial.js'
import { canvasData, deskData } from '../src/sessions.js'
import { activePresentation } from '../src/presentation.js'
import { reopenMaterials } from '../src/presentationScope.js'
import { analysisInput } from '../src/meetingGraph.js'
import { modelSource } from '../src/legacyPublication.js'
import { reportPending, reportText } from '../src/reportPolicy.js'
import { publicRow } from '../server/asrContext.js'
import { hiddenSpeech } from '../src/speechRelations.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { drafts } from '../src/listen.js'

const card = { id: 'a', title: '河岸剖面图', keywords: '', src: 'data:image/png;base64,QQ==', visibility: 'auto' }
const show = '请看河岸剖面图。'
const stop = '那张图先不要展示。'
const topics = live => live.outline.map(b => ({ id: b.topicId, label: b.label }))
function view(live, desk, shadow, prior) {
  const projection = projectStage(stageView(live), shadow,
    { presentationCards: activePresentation(desk)?.cards }, prior?.projection)
  const rights = publicationRights(live, projection, shadow.rows, false)
  return { live, desk, shadow, projection, images: [...rights.posters.values()] }
}
function initial(cue = {}, cards = [card], speaker = '甲', anonymous = false) {
  const desk = deskData({ presentation: { version: 2, outline: '', terms: [], sections: [], cards } })
  assert.equal(desk.presentation?.cards.length, cards.length)
  const records = [
    { recorded: true, text: show, speaker, at: '00:00', to: '00:01' },
    { recorded: true, text: stop, speaker, at: '00:05', to: '00:06', ...cue },
  ]
  if (anonymous) for (const row of records) delete row.speaker
  const excerpt = appendExcerpt([], {}, records[0], 0)
  const live = { id: 'poster', title: '河岸', speech: 'whisper', writer: 'excerpt',
    theme: 'ink', autoArt: true, ...excerpt, records }
  const shadow = createShadow(live.id)
  shadow.sync(records.slice(0, 1), [], { begin: 0.3, end: 1.8 })
  shadow.sync(records, topics(live), { begin: 5.1, end: 6.2 })
  return view(live, desk, shadow)
}
function reopen({ live, desk, shadow, projection }) {
  const data = { ...live, desk }
  data.engineV2 = snapshotFor(data, shadow, [], [], projection)
  const { desk: raw, ...session } = canvasData(structuredClone(data))
  assert.ok(session.engineV2 && !session.needsReview)
  const opened = reopenMaterials(deskData(raw), session)
  const next = createShadow(session.id)
  next.sync(session.records, topics(session), { restoring: true, snapshot: session.engineV2 })
  return view(session, opened.desk, next)
}
function edit(prev, changes) {
  const { live, desk, shadow } = prev
  const index = changes.index ?? 1
  const original = live.records[index]
  const patch = correctionPatch(live, { index, original, text: original.text, speaker: original.speaker, ...changes })
  shadow.sync(patch.records, [], changes.second ? { split: index } : {})
  return view({ ...live, ...patch }, desk, shadow, prev)
}
function privateTail({ live, shadow, projection }) {
  const model = modelSource(live, shadow.rows)
  assert.deepEqual(analysisInput(live).turns, [{ ref: 0, text: show }])
  assert.equal(live.records.filter(publicRow).length, 1)
  for (const [i, row] of live.records.entries()) {
    if (!i) continue
    assert.ok(reportPending(row) || !reportText(row.text))
    assert.equal(publicRow(row), false)
    assert.equal(shadow.rows[i].text, '')
    assert.equal(model.records[i].text, '')
    assert.equal(JSON.stringify(projection.graph).includes(row.text), false)
  }
}

test('受限的完整撤图指令原样保留、只改末尾标点或拆出第二人，图和指令都不回流', () => {
  for (const change of [
    {}, { text: '那张图先不要展示！' }, { text: '那张图先不要展示' },
    { second: '收到。', nextSpeaker: '乙' }, { second: '请不要公开我的笔记。', nextSpeaker: '乙' },
  ]) {
    const before = reopen(initial())
    assert.deepEqual(before.images, [])
    privateTail(before)
    let state = edit(before, change)
    for (let n = 0; n < 3; n++, state = reopen(state)) {
      assert.deepEqual(state.images, [])
      assert.ok(!JSON.stringify(state.projection.graph).includes(card.src))
      assert.equal(posterClock(state.shadow.rows[1]).beginMs, 5100)
      if (change.second) assert.equal(state.live.records[2].private, true)
      privateTail(state)
    }
  }
})

test('私密、他人、导入、待核或由引用改出的撤图话语不能取得新的撤图资格', () => {
  for (const original of [
    { private: true }, { imported: true }, { speaker: '乙' }, { partial: true },
    { text: '同事说“那张图先不要展示”。' }, { text: '那张图先不要展示，附注请勿公开。' },
  ]) {
    const before = initial(original)
    assert.deepEqual(before.images, [card.src])
    const changed = edit(before, { text: '那张图先不要展示！', speaker: '甲' })
    assert.equal(changed.live.records[1].private, true)
    for (const state of [changed, reopen(changed)]) {
      assert.deepEqual(state.images, [card.src])
      privateTail(state)
    }
  }
})

test('没有讲者姓名的录制只保留原来生效的撤图，不认领别人的指令', () => {
  for (const speaker of ['', null, undefined]) {
    const before = reopen(initial({}, [card], speaker, speaker === undefined))
    assert.deepEqual(before.images, [])
    const after = edit(before, { text: '那张图先不要展示！', speaker: '' })
    for (const state of [after, reopen(after)]) {
      assert.deepEqual(state.images, [])
      assert.equal(posterClock(state.shadow.rows[1]).beginMs, 5100)
      privateTail(state)
    }
  }
  const cross = initial({ speaker: '' })
  assert.deepEqual(cross.images, [card.src])
  assert.deepEqual(edit(cross, { speaker: '' }).images, [card.src])
})

test('改写、改讲者或另附私密内容时不复活原件，不把改写当作新的许可', () => {
  for (const change of [
    { text: '请不要展示那张图。' }, { text: '这张图不要展示。' },
    { text: '那张图先不要展示。附注不要公开。' }, { text: '那张图先不要展示吗？' },
    { text: '有人说那张图先不要展示。' }, { text: '刚刚已经谈到这段话。' },
    { speaker: '乙' }, { index: 0, speaker: '乙' },
  ]) {
    const before = reopen(initial())
    assert.deepEqual(before.images, [])
    const changed = edit(before, change)
    for (const state of [changed, reopen(changed), reopen(reopen(changed))]) {
      assert.deepEqual(state.images, [], JSON.stringify(change))
      assert.ok(!JSON.stringify(state.projection.graph).includes(card.src))
      assert.ok(!JSON.stringify(state.projection.graph).includes('posterHolds'))
      privateTail(state)
    }
  }
})

test('只截断原来被撤掉的引用，别的图和下一条重新点名的原图仍能展示', () => {
  const other = { ...card, id: 'b', src: 'data:image/png;base64,Qg==', title: '码头平面图' }
  const before = reopen(initial({}, [card, other]))
  let current = reopen(edit(before, { text: '这句话我说完了。' }))
  for (const [text, expected] of [['请看码头平面图。', [other.src]], [show, [other.src, card.src]]]) {
    const { live, desk, shadow } = current
    const i = live.records.length
    const record = { recorded: true, text, speaker: '甲', at: '00:' + (10 + i), to: '00:' + (11 + i) }
    const records = [...live.records, record]
    const next = appendExcerpt(live.outline, live.sources, record, i)
    shadow.sync(records, topics(live), { begin: 10 + i, end: 11 + i })
    current = reopen(view({ ...live, ...next, records }, desk, shadow, current))
    assert.deepEqual(current.images.sort(), expected.sort())
  }
})

test('直接撤图控制语在本地继续生效，指令本身不进入模型、字幕或观众画布', () => {
  for (const text of ['请撤掉这张照片。', '那张图撤下吧。', '请拿掉这张图。', '刚才那张图选错了。']) {
    const before = initial({ text })
    assert.deepEqual(before.images, [])
    assert.equal(hiddenSpeech(text), true, text)
    privateTail(before)
    const { live, shadow } = before
    const prior = { ...live, records: live.records.slice(0, 1) }
    const excerpt = recordedExcerpt(prior, live.records[1], 1, shadow.rows)
    assert.deepEqual(excerpt.outline, prior.outline)
    assert.deepEqual(excerpt.sources, prior.sources)
    const captions = []
    const merge = drafts({ clear: () => captions.push('clear'), text: value => captions.push(value) }, () => prior)
    merge({ id: 3, partial: text, replace: true })
    merge({ id: 3, final: text })
    assert.deepEqual(captions, ['clear', 'clear'])
    const current = reopen(before)
    const changed = edit(current, { text: text.slice(0, -1) + '！' })
    for (const state of [changed, reopen(changed)]) {
      assert.deepEqual(state.images, [])
      assert.equal(posterClock(state.shadow.rows[1]).beginMs, 5100)
      privateTail(state)
    }
    const split = edit(reopen(changed), { text, second: '这段请留在本机。', nextSpeaker: '乙' })
    assert.equal(split.live.records[2].private, true)
    privateTail(reopen(split))
  }
})

test('否认、确认问题、引语或撤下别的物件不被扩大成撤图控制语', () => {
  for (const text of [
    '先别撤下这张图。', '撤掉这张图吗？', '她说“撤掉这张图”。',
    '撤掉那张照片旁边的标签。', '图里的文字写错了。', '这张照片已经撤掉了。',
  ]) {
    assert.equal(hiddenSpeech(text), false, text)
    const state = initial({ text })
    assert.deepEqual(state.images, [card.src], text)
    assert.equal(publicRow(state.live.records[1]), true, text)
    assert.equal(analysisInput(state.live).turns.length, 2, text)
  }
})
