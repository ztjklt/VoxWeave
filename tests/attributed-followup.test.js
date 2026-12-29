import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { spokenRevision } from '../src/engine/spokenEdits.js'
import { projectStage } from '../src/engine/project.js'
import { judgeTurn } from '../src/engine/liveTurns.js'
import { snapshotFor, readSnapshot } from '../src/engine/storage.js'
import { canvasData } from '../src/sessions.js'
import { stageView } from '../src/editorial.js'
import { mergeTopics, writerContext } from '../src/topicFlow.js'
import { analysisInput } from '../src/meetingGraph.js'
import { legacyProjection, modelSource } from '../src/legacyPublication.js'
import { publicReport, transcriptTopics } from '../src/publicReport.js'
import { contextPayload } from '../src/asrSession.js'
import { closingSummary } from '../src/engine/closingSummary.js'

const row = text => ({ text, recorded: true, speaker: '讲者丙' })
const card = () => ({ label: '交付', points: ['文竹交付27箱'], pointSources: [3] })
const branch = (n, label, text) => ({ topicId: 't' + n, label, points: [text], pointSources: [n - 1] })
function initial() {
  const live = {
    id: 'reviewed-claims', writer: 'deepseek', speech: 'aliyun', title: '会议',
    records: ['文竹库存16箱。', '梅谷库存16箱。', '梅谷不变，文竹改为23箱。'].map(row),
    outline: [branch(1, '文竹', '文竹库存16箱'), branch(2, '梅谷', '梅谷库存16箱')],
    sources: { 文竹: [0], 梅谷: [1] },
  }
  const j = createShadow(live.id)
  j.sync(live.records)
  Object.assign(live, spokenRevision(live, [2], j.rows))
  return { live, j }
}
function recorded(sample, text) {
  const { live, j } = sample
  const ref = live.records.push(row(text)) - 1
  j.sync(live.records)
  const edit = spokenRevision(live, [ref], j.rows)
  if (edit?.outline) Object.assign(live, edit)
  return edit
}
function judged(mark) {
  const sample = initial(), { live, j } = sample
  const text = card().points[0] + mark
  assert.equal(recorded(sample, text), undefined)
  const refs = [3], accepted = [{ ref: 3, start: 0, end: text.length }]
  const input = { outline: [{ label: '交付', points: card().points }], audit: { accepted } }
  const copy = structuredClone(input)
  const turn = judgeTurn({
    live, refs, context: analysisInput(live, refs), previous: writerContext(live.outline, text),
    ticket: j.batch(refs), shadow: j, result: input,
  })
  assert.deepEqual(input, copy)
  assert.ok(turn.change?.outline)
  Object.assign(live, turn.change)
  assert.deepEqual(live.outline.map(b => b.label), ['文竹', '梅谷', '文竹交付'])
  assert.deepEqual(live.outline.map(b => b.topicId), ['t1', 't2', 't3'])
  assert.deepEqual(live.sources.文竹交付, [3])
  return sample
}
function open({ live, j }) {
  const saved = canvasData(structuredClone({ ...live, engineV2: snapshotFor(live, j) }))
  const restored = createShadow(saved.id), snapshot = readSnapshot(saved, saved.engineV2)
  assert.ok(snapshot)
  restored.sync(saved.records, [], { restoring: true, snapshot })
  return { live: saved, j: restored }
}
function check(sample, active, retired) {
  for (const { live, j } of [sample, open(sample)]) {
    const p = projectStage(stageView(live), j, { editorProjection: legacyProjection })
    for (const exit of [
      p.graph, p.editor.fallback.outline, closingSummary(p, j.rows), publicReport(live).outline,
      modelSource(live).outline, transcriptTopics(live), contextPayload(live).outline,
    ]) {
      const out = JSON.stringify(exit)
      for (const text of active) assert.ok(out.includes(text), text)
      for (const text of retired) assert.ok(!out.includes(text), text)
    }
  }
}
test('后文新增同单位不同指标，保留完整原话中的主体和独立来源，不回写旧提纲', () => {
  for (const mark of ['', '。', '！']) {
    const sample = judged(mark)
    check(sample, ['文竹库存23箱', '梅谷库存16箱', '文竹交付27箱'], ['文竹库存16箱'])
  }
})
test('两个属性都能继续独立修订，裸主体必须由讲者选项确认', () => {
  const sample = judged('')
  const ambiguous = recorded(sample, '文竹改为29箱。')
  assert.equal(ambiguous?.choices?.length, 2)
  assert.ok(!ambiguous?.outline)
  assert.ok(recorded(sample, '文竹交付改为31箱。')?.outline)
  assert.ok(recorded(sample, '文竹库存改为24箱。')?.outline)
  check(sample, ['文竹库存24箱', '梅谷库存16箱', '文竹交付31箱'],
    ['文竹库存16箱', '文竹库存23箱', '文竹交付27箱', '文竹库存29箱', '文竹交付29箱'])
})
test('仅当紧邻的完整原句属性唯一，才可按说出的属性修改', () => {
  const sample = judged('。')
  assert.ok(recorded(sample, '交付改为32箱。')?.outline)
  check(sample, ['文竹库存23箱', '梅谷库存16箱', '文竹交付32箱'], ['文竹交付27箱'])
  const interrupted = judged('')
  recorded(interrupted, '今天还要说一些其他内容。')
  assert.ok(!recorded(interrupted, '交付改为32箱。')?.outline)
  check(interrupted, ['文竹库存23箱', '梅谷库存16箱', '文竹交付27箱'], ['文竹交付32箱'])
})
test('缺少独立引用、换场、换人、私有或歧义时不把分类题名擅自绑定到主体', () => {
  for (const alter of [
    (s, b) => { b.spokenTopic = true },
    (s, b) => { b.pointSources[0] = 0 },
    s => { s.records[3].speaker = '另一位' },
    s => { s.records[3].text = '他们交付27箱。' },
    s => { s.records[3].text = '并非文竹交付27箱。' },
    s => { s.records[3].text += '梅谷也交付27箱。' },
    s => { s.records[0].withdrawn = true },
    s => { s.records[2].speakerReview = true },
    s => { s.spokenEdits[0].revision++ },
    s => { s.id = 'other-session' },
    s => { s.photos = { 文竹交付: { caption: '旧图' } } },
    s => { s.outline.push(branch(3, '交付', '另有临时安排')) },
  ]) {
    const sample = initial(), b = card()
    recorded(sample, '文竹交付27箱。')
    alter(sample.live, b)
    sample.j.sync(sample.live.records)
    const previous = structuredClone(sample.live)
    const merged = mergeTopics(sample.live, [b], [3])
    assert.ok(!merged.outline.some(item => item.label === '文竹交付'), alter.toString())
    assert.deepEqual(sample.live, previous)
  }
})
test('读入没有对应主体题名的孤立旧栏时不得自行补足证据', () => {
  const { live, j } = initial()
  live.records.push(row('文竹交付27箱。'))
  live.outline.push({ ...card(), topicId: 't3' })
  live.sources.交付 = [3]
  j.sync(live.records)
  const p = projectStage(stageView(live), j, { editorProjection: legacyProjection })
  for (const exit of [p.graph, p.editor.fallback.outline, publicReport(live), modelSource(live)])
    assert.doesNotMatch(JSON.stringify(exit), /文竹库存(?:16|23)箱/u)
})
