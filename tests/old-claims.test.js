import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { legacyProjection, modelSource } from '../src/legacyPublication.js'
import { publicReport, transcriptTopics } from '../src/publicReport.js'
import { publicMap } from '../src/publicMap.js'
import { stageView } from '../src/editorial.js'
import { projectStage } from '../src/engine/project.js'
import { snapshotFor } from '../src/engine/storage.js'
import { sectionIndex, sectionGraph } from '../src/engine/longSession.js'
import { canvasData } from '../src/sessions.js'

const command = '不用再次检查现场'
const other = '上午的接待工作正常进行'
const signal = '技术助理答复，设备已经通过验收。'
const shared = '同一笔还有器材收费27块'
const contains = (v, p) => JSON.stringify(v).includes(p)
const copy = (v) => JSON.parse(JSON.stringify(v))
function record(text, i) {
  const timestamp = n => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0')
  return {
    text, recorded: true, speaker: '', at: timestamp(i * 4), to: timestamp(i * 4 + 3),
  }
}
function old() {
  return {
    id: 'isolatedArchive', speech: 'aliyun', writer: 'excerpt', theme: 'ink',
    title: '现场摘录', subtitle: '', page: 0, records: [signal, command + '。', other + '。'].map(record),
    outline: [{ label: '片段 1', from: '记录', topicId: 't1', points: [command, other], pointSources: [1, 2] }],
    photos: {}, sources: { '片段 1': [1, 2] },
  }
}
function view(live) {
  const shadow = createShadow(live.id, () => 0)
  shadow.sync(live.records, live.outline.map(b => ({ id: b.topicId, label: b.label })),
    live.engineV2 ? { restoring: true, snapshot: live.engineV2 } : {})
  const stage = stageView(live)
  const frame = projectStage(stage, shadow, { editorProjection: legacyProjection })
  const exits = {
    stage: frame.graph,
    original: publicMap(legacyProjection(stage, shadow.rows).fallback, false),
    switched: publicMap(frame.editor.fallback, true),
    topics: transcriptTopics(live, true),
    report: publicReport(live),
    model: modelSource(live),
  }
  return { exits, frame, shadow }
}

for (const path of ['stage', 'original', 'switched', 'topics', 'report', 'model']) {
  test('未经复核的自动建议不经旧档重发，可信同组邻项保留 ' + path, () => {
    const live = old()
    const saved = copy(live)
    const { exits } = view(live)
    assert.equal(contains(exits[path], command), false)
    assert.equal(contains(exits[path], other), true)
    assert.deepEqual(live, saved)
  })
}

test('存档和重开重新筛选，仍可核对原话和原提纲', () => {
  const live = old()
  const { shadow, frame } = view(live)
  const saved = canvasData(copy({ ...live, engineV2: snapshotFor(live, shadow, [], [], frame) }))
  assert.ok(saved.engineV2)
  assert.deepEqual(saved.records, live.records)
  assert.deepEqual(saved.outline, live.outline)
  const again = view(saved)
  assert.ok(!contains(again.exits, command))
  assert.ok(again.frame.editor.pendingClaims.has(1))
  assert.ok(!again.frame.editor.pendingClaims.has(2))
  assert.ok(!again.frame.editor.available(1) && again.frame.editor.available(2))
  assert.deepEqual(again.frame.editor.fallback.sources['片段 1'], [2])
})

test('旧版误加的一笔关系不能成为标题、摘要或模型输入', () => {
  const live = old()
  live.writer = 'deepseek'
  live.title = shared
  live.subtitle = shared
  live.records[1].text = '手续收费27块，器材收费27块。'
  live.outline[0].points[0] = shared
  const { exits } = view(live)
  assert.ok(!contains(exits, shared))
  assert.ok(contains(exits.stage, other))
  assert.ok(contains(live, shared))
})

test('未核定的同笔关系不能借用同一时段的另一项支出', () => {
  const live = old()
  live.writer = 'deepseek'
  live.records[1].text = '材料收费12元。'
  live.records[2].text = '器材收费27块。'
  live.outline = [{ topicId: 't1', label: '开支', points: [shared] }]
  live.sources = { 开支: [1, 2] }
  assert.ok(!contains(view(live).exits, shared))
})

test('旧档同金额不可替换主体，同时保留与原文相符的收费', () => {
  const live = old()
  live.writer = 'deepseek'
  const fact = '维修收费41块'
  const unsupported = '检测收费41块'
  live.records[1].text = fact + '。'
  live.outline[0].points[0] = unsupported
  assert.ok(!contains(view(live).exits, unsupported))
  live.outline[0].points[0] = fact
  assert.ok(contains(view(live).exits.stage, fact))
})

test('无逐点来源的旧自动摘录不能作为同人判断或恢复无主语建议', () => {
  const live = old()
  delete live.outline[0].pointSources
  delete live.sources
  const before = copy(live)
  const v = view(live)
  assert.ok(!contains(v.exits, command))
  assert.deepEqual(live, before)
})

test('同名单独取证、手动审过、撤权和不同讲话方分开判断', () => {
  const live = old()
  const edited = { ...live, corrected: true }
  assert.ok(contains(view(edited).exits.stage, command))
  const withdrawn = copy(edited)
  withdrawn.records[1].withdrawn = true
  assert.ok(!contains(view(withdrawn).exits, command))
  const hidden = copy(edited)
  hidden.records[1].private = true
  assert.ok(!contains(view(hidden).exits, command))
  const separate = copy(live)
  separate.records[0].speaker = '甲'
  separate.records[1].speaker = '乙'
  assert.ok(contains(view(separate).exits.stage, command))
  const independent = copy(live)
  independent.records[0].text = '操作规程发生变化。'
  assert.ok(contains(view(independent).exits.stage, command))
  assert.ok(!contains(view(live).exits.stage, command))
})

test('来源发生改变，遮掉此前旧图、旧标签和旧授权，原件不丢', () => {
  const live = old()
  const src = 'data:image/png;base64,aGVsbG8='
  live.photos['片段 1'] = { src, automatic: true }
  live.citations = { '片段 1': { point: command, name: '待核' } }
  live.structure = { groups: [{ label: command, children: [0] }] }
  const v = view(live)
  assert.ok(!contains(v.exits, command))
  assert.ok(!contains(v.exits, src))
  assert.equal(live.photos['片段 1'].src, src)
})

test('真实公开分段的总览与各段引用只来自筛选后画布', () => {
  const live = old()
  for (let i = 0; i < 91; i++) {
    const n = live.records.length, label = '小组' + (i + 1)
    const p = label + '已经检查记录'
    live.records.push(record(p + '。', n))
    live.outline.push({ topicId: 't' + (i + 2), label, points: [p], pointSources: [n] })
    live.sources[label] = [n]
  }
  const { frame, shadow } = view(live)
  const index = sectionIndex(frame.graph, frame, shadow.rows)
  assert.ok(index?.pages.length > 1)
  assert.ok(!contains(index.overview, command))
  assert.ok(contains(index.overview, other))
  for (const page of index.pages) {
    assert.ok(!contains(sectionGraph(frame.graph, index, page.index), command))
  }
})
