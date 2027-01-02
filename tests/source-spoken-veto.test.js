import test from 'node:test'
import assert from 'node:assert/strict'
import { withdrawLastPoster, presentationCue, offerOriginalPicker } from '../src/presentation.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { publicationRights, revoked } from '../src/engine/publication.js'
import { appendExcerpt, transcriptRows } from '../src/corrections.js'
import { identifyTopics } from '../src/topicFlow.js'
import { stageView } from '../src/editorial.js'

const card = { id: 'p', src: 'data:image/png;base64,cGFnZQ==', title: '风车照片', visibility: 'auto', quickGranted: true }
const shelf = { cards: [{ ...card, title: '附录', visibility: 'manual' }] }
const show = '请看风车照片。'
const stop = '刚才那张照片撤掉吧。'
function publish(lines, previous) {
  const records = transcriptRows(lines.map((line, i) => ({
    speaker: '甲', recorded: true, begin: i * 3, end: i * 3 + 2,
    ...(typeof line === 'string' ? { text: line } : line),
  })))
  let data = { outline: [], sources: {} }
  records.forEach((r, i) => { data = appendExcerpt(data.outline, data.sources, r, i) })
  const session = {
    ...data, outline: identifyTopics(data.outline), records, id: 'reply', title: '讲解',
    theme: 'ink', speech: 'whisper', writer: 'excerpt', autoArt: true,
  }
  const shadow = createShadow(session.id)
  shadow.sync(records, [], { restoring: true })
  const projection = projectStage(stageView(session), shadow, { presentationCards: [card] }, previous?.projection)
  const rights = publicationRights(session, projection, shadow.rows, false)
  return { projection, rights, images: [...rights.posters.values()] }
}

test('同一讲者的直接撤图口语收回相邻原件，重新明确点名仍可展示', () => {
  const before = publish([show])
  assert.deepEqual(before.images, [card.src])
  for (const text of [stop, '请撤掉这张图。', '请把那张照片撤掉吧。', '这张图现在撤除。']) {
    assert.equal(withdrawLastPoster(text), true, text)
    const after = publish([show, text], before)
    assert.equal(revoked(before.rights, after.rights), true, text)
    assert.deepEqual(after.images, [], text)
    assert.equal(JSON.stringify(after.projection.graph).includes(card.src), false, text)
    assert.deepEqual(publish([show, text, show], after).images, [card.src], text)
  }
})

test('同一条识别结果内部的撤图只阻止本条展示，不把它当成对上一条的单独指令', () => {
  for (const text of [
    show + stop, '请看风车照片，先撤掉这张图。', '请看风车照片；这张图现在撤除。',
    '风车照片刚寄出，刚才那张照片撤掉吧。', '请看风车照片。请拿掉这张照片。好，继续。',
  ]) {
    assert.equal(withdrawLastPoster(text), false, text)
    assert.equal(presentationCue(text, [card]), null, text)
    assert.equal(offerOriginalPicker(shelf, { text }), false, text)
    assert.deepEqual(publish([text]).images, [], text)
    assert.deepEqual(publish([show, text]).images, [card.src], text)
  }
})

test('其他人、较晚、未经核实、提问、引述和其他撤除对象都无法撤销上一张图', () => {
  for (const line of [
    { text: stop, speaker: '乙' }, { text: stop, begin: 8, end: 10 }, { text: stop, partial: true },
    { text: stop, private: true }, { text: stop, recorded: false }, { text: stop, imported: true },
    '不要撤掉这张图。', '她说刚才那张照片撤掉吧。', '撤掉这张照片吗？',
    '这张图已经撤掉了。', '撤掉那张图旁边的标签。', '请撤掉另一张图。',
  ]) assert.deepEqual(publish([show, line]).images, [card.src], JSON.stringify(line))
  for (const line of ['今天已经撤掉展台。', '上次的标题已经撤掉。', '工作人员说撤掉那张照片。']) {
    assert.deepEqual(publish([show + line]).images, [card.src], line)
  }
})
