import assert from 'node:assert/strict'
import test from 'node:test'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage, screenSources } from '../src/engine/project.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { pairCorrectionSources } from '../src/engine/valueProjection.js'
import { readSnapshot, snapshotFor } from '../src/engine/storage.js'
import { canvasData } from '../src/sessions.js'
import { stageView } from '../src/editorial.js'
import { legacyProjection, modelSource } from '../src/legacyPublication.js'
import { publicHistory } from '../src/publicHistory.js'
import { publicReport } from '../src/publicReport.js'
import { contextPayload } from '../src/asrSession.js'
import { liveMarkdown } from '../src/live.js'

const first = '下游流量从41人次升至58人次。'
const second = '上游流量从43人次升至71人次。'
const change = '更正为65人次。'
const named = '上游流量' + change
const pause = '嗯。'

function desk(...lines) {
  const live = { id: 'river', title: '现场', speech: 'aliyun', writer: 'excerpt', theme: 'ink',
    records: [], outline: [], sources: {} }
  const journal = createShadow(live.id, () => 0)
  let projected
  function read() {
    journal.sync(live.records)
    const rows = journal.rows
    projected = projectStage(stageView(live), journal, {}, projected)
    const view = screenSources(live, rows)
    const items = projected.graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
    return { view, rows, graph: projected.graph, cards: items.filter(i => i.mark?.kind === 'pair') }
  }
  function say(input) {
    const at = live.records.length
    const record = { recorded: true, speaker: '讲者', ...(typeof input === 'string' ? { text: input } : input) }
    live.records = [...live.records, record]
    journal.sync(live.records)
    const before = screenSources(live, journal.rows)
    const result = recordedExcerpt(live, record, at, journal.rows)
    if (!result.reason && !result.revisit) Object.assign(live, result)
    return { ...read(), before, result }
  }
  for (const line of lines) say(line)
  return { live, say, read, journal }
}

const values = view => [...view.metrics].map(([i, m]) => [i, m.mark.b])
const marks = cards => cards.map(i => [i.id, i.mark, i.deltaLabel])
const links = (live, state, at) => pairCorrectionSources(live, state.rows, state.view, at)
function exits(live, rows, available, withheld) {
  const history = live.records.map(({ text }, i) => ({ ids: [i], scene: { kind: 'quote', text } }))
  for (const input of [rows, undefined]) {
    const editor = legacyProjection(live, input)
    const model = modelSource(live, input)
    const stack = publicHistory(editor, history)
    for (const i of available) {
      assert.ok(model.available(i) && editor.available(i), 'visible ' + i)
      assert.ok(stack.some(shot => shot.ids[0] === i))
    }
    for (const out of [model, editor.fallback, stack]) assert.doesNotMatch(JSON.stringify(out), withheld)
  }
  for (const out of [contextPayload(live), publicReport(live), liveMarkdown(live)])
    assert.doesNotMatch(JSON.stringify(out), withheld)
  for (const i of available) assert.ok(liveMarkdown(live).includes(live.records[i].text))
}

test('成对复核 · 双卡换序、插话、相同主体和异主体，待核前后不撤任何卡', () => {
  for (const input of [[first, second], [second, first], [first, pause, second],
    [second, '先说其他安排。', first], [first, second.replace('上游', '下游')]]) {
    const d = desk(...input)
    const prior = d.read()
    const fix = input[0] === first && input.at(-1).startsWith('下游') ? '下游流量' + change : change
    const held = d.say(fix)
    assert.deepEqual(values(held.before), values(prior.view))
    assert.deepEqual(values(held.view), values(prior.view))
    assert.equal(held.view.withdrawn.size, 0)
    assert.equal(held.cards.length, 2)
    assert.deepEqual(marks(held.cards), marks(prior.cards))
    assert.doesNotMatch(JSON.stringify(held.graph), /65人次|更正/u)
    exits(d.live, held.rows, [0, input.length - 1], /65人次|更正/u)
    const after = d.say('撤回上一句。')
    assert.deepEqual(values(after.view), values(prior.view))
    assert.deepEqual([...after.view.withdrawn], [input.length])
  }
})

test('成对复核 · 先前已改口的卡仍参与竞争，引用旧值和错误单位置于待核', () => {
  const d = desk(first, '更正为56人次。', second)
  const held = d.say(change)
  assert.deepEqual(values(held.view), [[1, 56], [2, 71]])
  assert.deepEqual(links(d.live, held, 1), [{ index: 1, role: '更正' }, { index: 0, role: '原话' }])
  exits(d.live, held.rows, [2], /(?:58|56|65)人次|更正/u)
  for (const fix of ['上游流量更正为66人。', '流量更正为66人次。', '上游流量更正为66。']) {
    const bad = d.say(fix)
    assert.deepEqual(values(bad.view), [[1, 56], [2, 71]])
    assert.equal(modelSource(d.live, bad.rows).available(d.live.records.length - 1), false)
  }
})

test('成对复核 · 完整指名可越过同声短停顿，回查跳过语气词，重开保持绑定', () => {
  const d = desk(first, second)
  const id = d.read().cards.find(i => i.mark.b === 71).id
  d.say(pause)
  const update = d.say(named)
  assert.ok(update.result.revisit)
  assert.deepEqual(values(update.view), [[0, 58], [3, 65]])
  assert.equal(update.cards.find(i => i.mark.b === 65)?.id, id)
  d.say('我看一下。')
  const latest = d.say('上游流量修正为62人次。')
  assert.deepEqual(values(latest.view), [[0, 58], [5, 62]])
  const trace = [{ index: 5, role: '更正' }, { index: 3, role: '前次更正' }, { index: 1, role: '原话' }]
  assert.deepEqual(links(d.live, latest, 5), trace)
  const excluded = /(?:71|65|62)人次|更正|修正/u
  exits(d.live, latest.rows, [0], excluded)
  const live = canvasData(structuredClone({ ...d.live, engineV2: snapshotFor(d.live, d.journal) }))
  const j = createShadow(live.id, () => 0)
  const snapshot = readSnapshot(live, live.engineV2)
  assert.ok(snapshot)
  j.sync(live.records, [], { restoring: true, snapshot })
  const view = screenSources(live, j.rows)
  assert.deepEqual(values(view), values(latest.view))
  assert.deepEqual(pairCorrectionSources(live, j.rows, view, 5), trace)
  exits(live, j.rows, [0], excluded)
  d.live.records[2].private = true
  assert.equal(links(d.live, latest, 5), undefined)
  assert.equal(d.read().view.metrics.has(5), false)
})

test('成对复核 · 插话不能借用另一位的许可，不能跨过正文、私密、暂稿和无名间隔', () => {
  for (const gap of [{ text: pause, speaker: '其他人' }, { text: pause, private: true },
    { text: pause, provisional: true }, { text: pause, imported: true }, '另说一个问题。', pause]) {
    const d = desk(second, gap)
    const held = d.say(gap === pause ? change : named)
    assert.deepEqual(values(held.view), [[0, 71]])
    assert.equal(held.view.withdrawn.has(0), false)
    exits(d.live, held.rows, [0], /65人次|更正/u)
  }
})

test('成对复核 · 导入、回放、暂稿、长数字和不可信来源不能挤掉原卡或进入其他出口', () => {
  for (const extra of [{ imported: true }, { replayed: true }, { provisional: true }, { private: true },
    { speaker: '其他人' }, { text: '更正为５３４８２人次。' }, { text: '改：65人次。' }]) {
    const d = desk(second)
    const held = d.say({ text: change, ...extra })
    assert.deepEqual(values(held.before), [[0, 71]])
    assert.deepEqual(values(held.view), [[0, 71]])
    exits(d.live, held.rows, [0], /65人次|５３４８２|更正|改：/u)
  }
  const d = desk(second, change)
  const { rows } = d.read()
  for (const override of [{ revision: 2 }, { seq: 8 }, { sourceId: rows[0].sourceId }, { text: '更正为61人次。' }]) {
    const bad = [rows[0], { ...rows[1], ...override }]
    assert.deepEqual(values(screenSources(d.live, bad)), [[0, 71]])
  }
})

test('成对复核 · 其他来源标题待核时保留更正，涉及当前来源的待核不能授权替换', () => {
  const d = desk(first, change, '同事表示桥梁已经通车。')
  function check(ref, point = '同事表示桥梁已经通车') {
    d.live.outline = [{ label: '通车', points: [point], pointSources: [ref] }]
    d.live.sources = { 通车: [ref] }
    const out = d.read()
    assert.ok(out.view.pendingClaims.has(ref))
    assert.doesNotMatch(JSON.stringify(out.graph), /桥梁已经通车/u)
    return out
  }
  // The short point drops the reported speaker in row 2. To trigger the
  // same attribution gate on rows 0/1, cite the full, unsupported quote.
  const unrelated = check(2, '桥梁已经通车')
  assert.deepEqual(values(unrelated.view), [[1, 65]])
  assert.deepEqual(values(check(2).view), [[1, 65]])
  assert.deepEqual(values(check(1).view), [[0, 58]])
  assert.deepEqual(values(check(0).view), [])
})

test('成对复核 · 明确撤回、禁止公开和原话转私密立即生效，其他主体仍可回看', () => {
  for (const cancel of ['撤回上一句。', '上一句不要公开。', { text: '上一句不要公开。', private: true }]) {
    const d = desk(first, second, named)
    const removed = d.say(cancel)
    assert.deepEqual(values(removed.view), [[0, 58]])
    assert.doesNotMatch(JSON.stringify(removed.graph), /(?:71|65)人次|更正/u)
    exits(d.live, removed.rows, [0], /(?:71|65)人次|更正/u)
  }
  const d = desk(first, second, named)
  d.live.records[1].private = true
  const hidden = d.read()
  assert.deepEqual(values(hidden.view), [[0, 58]])
  exits(d.live, hidden.rows, [0], /(?:71|65)人次|更正/u)
})

test('成对复核 · 一张竞争卡转私密不能事后猜中对象，改口转私密不能恢复淘汰值', () => {
  for (const [at, command] of [[0, change], [2, named]]) {
    const d = desk(first, second, command)
    const expected = at === 0 ? [[1, 71]] : [[0, 58]]
    const exclude = at === 0 ? /(?:58|65)人次|更正/u : /(?:71|65)人次|更正/u
    d.live.records[at] = { ...d.live.records[at], private: true }
    const current = d.read()
    assert.deepEqual(values(current.view), expected)
    exits(d.live, current.rows, [at === 0 ? 1 : 0], exclude)
    const saved = canvasData(structuredClone({ ...d.live, engineV2: snapshotFor(d.live, d.journal) }))
    const j = createShadow(saved.id, () => 0)
    const snapshot = readSnapshot(saved, saved.engineV2)
    assert.ok(snapshot)
    j.sync(saved.records, [], { restoring: true, snapshot })
    assert.deepEqual(values(screenSources(saved, j.rows)), expected)
    exits(saved, j.rows, [at === 0 ? 1 : 0], exclude)
  }
  const d = desk(second, named, '更正为61人次。')
  d.live.records[2].withdrawn = true
  const held = d.read()
  assert.deepEqual(values(held.view), [])
  exits(d.live, held.rows, [], /(?:71|65|61)人次|更正/u)
})

test('成对复核 · 同名单值与成对流量冲突时不猜槽位，异名明确更正仍有效', () => {
  const scalar = '上游流量48人次。'
  for (const input of [[scalar, second], [second, scalar]]) {
    const d = desk(...input)
    const held = d.say(named)
    assert.ok(held.result.reason)
    assert.deepEqual(values(held.view), [[input.indexOf(second), 71]])
    assert.equal(d.live.spokenEdits?.length || 0, 0)
    exits(d.live, held.rows, [0, 1], /65人次|更正/u)
  }
  const d = desk('下游流量48人次。', second)
  const updated = d.say(named)
  assert.deepEqual(values(updated.view), [[2, 65]])
  assert.ok(updated.result.revisit)
})

test('成对复核 · 备用记录、历史片段和导出不得带出本机指令及已过期的差额', () => {
  const d = desk(second, named)
  d.live.title = '读数65人次'
  d.live.subtitle = '原增加28人次'
  const { rows, view } = d.read()
  const withheld = /(?:71|65|28|22)人次|更正/u
  assert.doesNotMatch(JSON.stringify(view.fallback), withheld)
  exits(d.live, rows, [], withheld)
  const other = d.say('另外讨论季节变化。')
  const shots = ['增加28人次', '最新65人次', '增加22人次'].map(text =>
    ({ ids: [2], scene: { kind: 'quote', text } }))
  assert.deepEqual(publicHistory(legacyProjection(d.live, other.rows), shots), [])
})

test('成对复核 · 单值编辑与双端点混合存档，无实时日志也只可撤旧不能发布', () => {
  const d = desk('南段客流35人。', '南段客流改为31人。', first, second, named)
  assert.equal(d.live.spokenEdits?.length, 1)
  const live = canvasData(structuredClone({ ...d.live, engineV2: snapshotFor(d.live, d.journal) }))
  const omitted = /(?:71|65)人次|上游流量更正/u
  assert.doesNotMatch(JSON.stringify(modelSource(live)), omitted)
  assert.doesNotMatch(liveMarkdown(live), omitted)
  const j = createShadow(live.id, () => 0)
  const snapshot = readSnapshot(live, live.engineV2)
  assert.ok(snapshot)
  j.sync(live.records, [], { restoring: true, snapshot })
  const view = screenSources(live, j.rows)
  assert.deepEqual(values(view), [[2, 58], [4, 65]])
  exits(live, j.rows, [2], omitted)
  const bad = j.rows.map(({ seq, ...row }) => row)
  assert.equal(screenSources(live, bad).metrics.has(4), false)
})

test('成对复核 · 同组一个终值改口，不移走有独立原句的另一项，不沿用旧组图', () => {
  const d = desk(first, second, named)
  d.live.outline = [{ label: '流量', topicId: 't1',
    points: [first.slice(0, -1), second.slice(0, -1)], pointSources: [0, 1] }]
  d.live.sources = { 流量: [0, 1] }
  d.live.photos = { 流量: { caption: '原71人次' } }
  const { view, rows } = d.read()
  const kept = view.fallback.outline[0]
  assert.deepEqual(kept?.pointSources, [0])
  assert.deepEqual(view.fallback.sources[kept.label], [0])
  assert.deepEqual(view.fallback.photos, {})
  for (const out of [modelSource(d.live, rows), modelSource(d.live), legacyProjection(d.live, rows).fallback,
    publicReport(d.live)]) assert.deepEqual(out.outline.flatMap(b => b.points), [first.slice(0, -1)])
  exits(d.live, rows, [0], /(?:71|65)人次|更正/u)
  d.live.outline[0].pointSources = [1, 0]
  assert.deepEqual(d.read().view.fallback.outline, [])
})

test('成对复核 · 旧投影遇到追加撤回或证据原位变化立即失去回查能力', () => {
  const d = desk(second)
  const before = d.say(named)
  assert.ok(links(d.live, before, 1))
  d.say('撤回上一句。')
  assert.equal(links(d.live, before, 1), undefined)
  const other = desk(second, named)
  const out = other.read()
  other.live.records[1].text = out.rows[1].text = '上游流量更正为63人次。'
  assert.equal(links(other.live, out, 1), undefined)
})

test('成对复核 · 无录音标记的旧入口也隔离指令，更正链的中间停顿转私密不复活旧值', () => {
  for (const input of [[second, change], [first, second, change]]) {
    const d = desk(...input.map(text => ({ text, recorded: false })))
    const { view, rows } = d.read()
    assert.deepEqual(values(view), input.length === 2 ? [[1, 65]] : [[0, 58], [1, 71]])
    for (const out of [modelSource(d.live), modelSource(d.live, rows), publicReport(d.live)])
      assert.doesNotMatch(JSON.stringify(out), /65人次|更正/u)
  }
  const d = desk(second, pause, named)
  d.live.records[1].private = true
  const hidden = d.read()
  assert.deepEqual(values(hidden.view), [])
  exits(d.live, hidden.rows, [], /(?:71|65)人次|更正/u)
  const chain = desk(second, named, '更正为68人次。')
  chain.live.subtitle = '增加25人次'
  exits(chain.live, chain.read().rows, [], /(?:71|65|68|25)人次|更正/u)
})
