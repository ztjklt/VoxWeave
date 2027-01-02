import assert from 'node:assert/strict'
import test from 'node:test'
import { createShadow } from '../src/engine/adapters.js'
import { pointEvidence } from '../src/engine/evidence.js'
import { projectStage } from '../src/engine/project.js'
import { resolveSpokenChoice, spokenRevision } from '../src/engine/spokenEdits.js'
import { snapshotFor, readSnapshot } from '../src/engine/storage.js'
import { stageView } from '../src/editorial.js'
import { legacyProjection, modelSource, presenterSourceNotes } from '../src/legacyPublication.js'
import { contextPayload } from '../src/asrSession.js'
import { publicReport } from '../src/publicReport.js'
import { canvasData } from '../src/sessions.js'

const final = (text, extra) => ({ text, recorded: true, speaker: '甲', ...extra })

function desk(points, speech = 'aliyun') {
  const live = {
    id: 'water', title: '现场记录', theme: 'ink', speech, writer: 'deepseek',
    records: points.map(point => final(point + '。')), outline: [], sources: {},
  }
  for (const [i, point] of points.entries()) {
    const label = '项目' + String.fromCharCode(65 + i)
    live.outline.push({ label, points: [point], pointSources: [i], topicId: 't' + (i + 1) })
    live.sources[label] = [i]
  }
  return attach(live)
}

function attach(live, restored = false) {
  const j = createShadow(live.id)
  j.sync(live.records, [], restored ? { restoring: true, snapshot: readSnapshot(live, live.engineV2) } : undefined)
  const say = (text, extra) => {
    live.records = [...live.records, final(text, extra)]
    j.sync(live.records)
    return spokenRevision(live, [live.records.length - 1], j.rows)
  }
  const reopen = () => attach(canvasData(structuredClone({ ...live, engineV2: snapshotFor(live, j) })), true)
  const read = (at, previous) => {
    const p = projectStage(stageView(live), j, { editorProjection: legacyProjection })
    const pending = p.editor.pendingClaims
    const notes = presenterSourceNotes(live.records, pending, previous)
    const exits = [p.editor.fallback, publicReport(live), modelSource(live), contextPayload(live)]
    return { note: notes?.get(live.records[at]), exits, p, pending }
  }
  return { live, j, say, read, reopen }
}

test('等值换算只定位同一主体的原件，长数字不上屏，重新打开也不用再次核对', () => {
  for (const speech of ['aliyun', 'whisper', 'whisper-speakers']) {
    const points = ['南面耗水量38升', '西区耗水量38升']
    const d = desk(points, speech)
    const before = d.read(0).p.graph
    const result = d.say('西区耗水量换算为38000毫升。')
    assert.ok(result.revisit && result.active === 1 && !result.outline)
    assert.ok(d.say('南面耗水量折算成３８０００毫升。').revisit)
    for (const sample of [d, d.reopen()]) for (const [at, ref] of [[2, 1], [3, 0]]) {
      const { note, exits, p } = sample.read(at)
      assert.ok(note?.verifiedConversion && note.reviewOnly && !note.choices)
      assert.equal(note.origin, ref)
      assert.match(note.reason, /等值换算已核实.*保留原单位/u)
      assert.doesNotMatch(note.reason, /待核|重试|发送|\p{N}/u)
      assert.ok(p.blocked.has(at) && !modelSource(sample.live).available(at))
      assert.deepEqual(sample.live.outline.map(b => b.points[0]), points)
      assert.deepEqual(p.graph.branches.map(b => b.label), before.branches.map(b => b.label))
      const links = pointEvidence(p, sample.j.rows).find(entry => entry.label === points[ref]).links
      assert.deepEqual(links, [{ index: ref, role: '原话' }])
      for (const output of [p.graph, ...exits])
        assert.doesNotMatch(JSON.stringify(output).normalize('NFKC'), /38000|等值换算已核实/u)
    }
  }
})

test('不等量、不同单位、未授权来源、同主体冲突和未核改口都不能只凭数字相符认定等值', () => {
  for (const [before, extra, text] of [
    [null, {}, '共同车程折算成18501米。'], [null, {}, '共同车程换算为18500克。'],
    [null, {}, '下月共同车程换算为18500米。'], [null, {}, '另一处车程换算为18500米。'],
    [null, { speaker: '乙' }], [null, { replayed: true }], [null, { private: true }],
    [final('共同车程18.5公里。', { private: true })], [final('共同车程27公里。')],
    [final('改为92米。')], [final('根据原文。')], [final('我没有要更正。')],
  ]) {
    const d = desk(['共同车程18.5公里'])
    if (before) d.live.records.push(before)
    const result = d.say(text || '共同车程折算成18500米。', extra)
    assert.ok(!result?.notice && !result?.outline)
    for (const session of [d, d.reopen()]) {
      const { note, exits, p } = session.read(session.live.records.length - 1)
      assert.ok(!note?.verifiedConversion)
      if (note) {
        assert.ok(note.reviewOnly && !note.choices)
        assert.doesNotMatch(note.reason, /重试|发送|\p{N}/u)
      }
      for (const out of [p.graph, ...exits]) assert.doesNotMatch(JSON.stringify(out), /1850[01]/u)
    }
  }
})

test('撤回前一句不能跨过隐藏的换算误撤其他项目，过期提示不能继续携带来源', () => {
  const d = desk(['西场面积0.26平方公里', '东区面积0.39平方公里'])
  d.say('西场面积换算为260000平方米。')
  const { note, pending } = d.read(2)
  assert.equal(note.origin, 0)
  const replaced = d.live.records.map((r, i) => i === 0 ? { ...r } : r)
  const expired = presenterSourceNotes(replaced, pending, null)
  assert.ok(!expired.get(replaced[2])?.verifiedConversion)
  d.say('撤回上一句。')
  for (const sample of [d, d.reopen()]) {
    const { p, note } = sample.read(2)
    assert.ok(!note?.verifiedConversion)
    assert.deepEqual([...p.withdrawn], [2])
    assert.match(JSON.stringify(p.graph), /东区面积0.39平方公里/u)
    assert.match(JSON.stringify(p.graph), /西场面积0.26平方公里/u)
  }
})

test('缺少公开前导时只给私密校对提示；仅余一个可用项目也要亲选，重开时重新签发本机选项', () => {
  for (const flags of [
    { private: true }, { withdrawn: true }, { speakerReview: '待核' }, { draft: true }, { checking: true },
    { partial: true }, { review: true }, { provisional: true }, { final: false },
  ]) {
    const lead = desk(['前厅库存24件'])
    lead.say('我说错了。', flags)
    lead.say('前厅库存89件。')
    for (const d of [lead, lead.reopen()]) {
      const { note, exits } = d.read(2)
      assert.ok(note?.reviewOnly && !note.choices)
      assert.match(note.reason, /校对本段/u)
      for (const out of exits) assert.doesNotMatch(JSON.stringify(out), /库存89件/u)
    }
    const initial = desk(['前厅库存24件', '前厅售出53件'])
    Object.assign(initial.live.records[1], flags)
    const prior = initial.say('前厅改为89件。')
    assert.equal(prior.choices.length, 1)
    const d = initial.reopen()
    const { note, exits } = d.read(2)
    assert.ok(note.reviewOnly && note.choices.length === 1)
    assert.match(note.choices[0].label, /前厅库存24件/u)
    assert.doesNotMatch(note.choices[0].label, /售出/u)
    assert.equal(resolveSpokenChoice(d.live, 2, d.j.rows, prior.choices[0].token), undefined)
    const change = resolveSpokenChoice(d.live, 2, d.j.rows, note.choices[0].token)
    assert.ok(change.spokenEdits.at(-1).manual)
    const current = { ...d.live, ...change }
    assert.match(JSON.stringify(projectStage(stageView(current), d.j).graph), /前厅库存89件/u)
    for (const out of [...exits, modelSource(current), publicReport(current)])
      assert.doesNotMatch(JSON.stringify(out), /89件/u)
    const old = new Map([[d.live.records[2], note]])
    d.say('撤回上一句。')
    assert.equal(d.read(2, old).note, undefined)
    assert.equal(resolveSpokenChoice(d.live, 2, d.j.rows, note.choices[0].token), undefined)
  }
})
