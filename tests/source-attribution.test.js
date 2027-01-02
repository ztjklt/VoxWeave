import assert from 'node:assert/strict'
import test from 'node:test'
import { checkedOutline } from '../src/engine/claimChecks.js'
import { contentRole } from '../src/engine/contentRoles.js'
import { projectStage, projectKnowledge } from '../src/engine/project.js'
import { createShadow } from '../src/engine/adapters.js'
import { closingSummary } from '../src/engine/closingSummary.js'
import { stageView } from '../src/editorial.js'
import { snapshotFor } from '../src/engine/storage.js'
import { canvasData } from '../src/sessions.js'
import { modelSource, publicSession } from '../src/legacyPublication.js'
import { publicReport } from '../src/publicReport.js'

const row = (text, order = 0) => ({ text, sourceId: 'r' + (order + 1), order, revision: 1, recorded: true, speaker: '甲' })
const branch = (point, ref = 0) => ({ topicId: 't1', label: '讨论意见', points: [point], pointSources: [ref] })

function accept(text, point, clip = false) {
  const start = clip ? text.indexOf(point) : 0, end = clip ? start + point.length : text.length
  const records = [row(text)], outline = [branch(point)]
  const result = { outline, audit: { accepted: [{ ref: 0, start, end }] } }
  return checkedOutline({ records, outline: [] }, [0], result, records, outline)
}

const cases = [
  ['质检员说，', '布料已经全部合格', '我不同意，样品仍有色差'],
  ['负责人称，', '校车已经恢复通行', '我们不赞同，山路仍有积雪'],
  ['她在会上表示，', '冷库已经恢复供电', '我不认同，备用机仍在运行'],
  ['有人提到，', '展览已经全部结束', '我不同意，版画展仍在开放'],
]

test('转述不能裁成主张、变更说话方或翻转原意。与会者本人发言和真实分工照常保留', () => {
  for (const [voice, claim] of cases) {
    const speech = voice + claim + '。'
    assert.equal(contentRole(claim, speech), 'reported')
    assert.equal(accept(speech, voice + claim).length, 1)
    assert.equal(accept('我认为，' + claim + '。', claim).length, 1)
    for (const clip of [true, false]) {
      assert.deepEqual(accept(speech, claim, clip), [])
      assert.deepEqual(accept(voice.slice(0, -1) + '。嗯。' + claim + '。', claim, clip), [])
    }
    assert.deepEqual(accept(speech, '对方表示，' + claim), [])
    assert.deepEqual(accept(speech, voice + claim.replace('已经', '尚未')), [])
  }
  assert.equal(contentRole('负责人是维修班长，周一提交报告。'), 'action')
  assert.equal(contentRole('实验结果显示，样品色差缩小。'), 'evidence')
  assert.equal(contentRole('我的观点是，换句话说，试点可以继续。'), 'claim')
  assert.notEqual(contentRole('这个仪器被称为色度计。'), 'reported')
})

test('转述与回应不依赖要点排列或断句，原话齐备才将反驳从本人指向被转述者', () => {
  for (const [voice, claim, reply] of cases) {
    const statement = voice + claim
    for (const pause of ['，但是', '。然而']) {
      const text = statement + pause + reply + '。'
      assert.equal(accept(text, reply).length, 1)
      for (const reverse of [false, true]) {
        const points = [{ id: 'subject', text: statement, refs: ['r1'], role: 'claim' },
          { id: 'response', text: reply, refs: ['r1'] }]
        const view = projectKnowledge({
          rows: [row(text)], base: { title: '意见' },
          topics: [{ id: 't1', label: '讨论意见', refs: ['r1'], points: reverse ? points.reverse() : points }],
        })
        assert.equal(view.knowledge.nodes.find(n => n.id === 'subject').role, 'reported')
        assert.deepEqual(view.knowledge.edges.map(e => [e.kind, e.from, e.to]), [['rebut', 'response', 'subject']])
        assert.deepEqual(view.graph.links.map(e => [e.kind, e.from, e.to]),
          [['rebut', view.publicIds.get('response'), view.publicIds.get('subject')]])
      }
      for (const unsafe of ['“' + text + '”', '如果' + text, '据说' + text, '有人说' + text])
        assert.deepEqual(accept(unsafe, reply), [])
    }
  }
})

test('旧档和重开时，去掉归属或冒用来源的正文不进画布、报告、模型。原话与另一条独立内容保留', () => {
  const [who, claim] = cases[0], other = '打样工作照常进行'
  for (const [lines, point] of [
    [[who + claim + '。'], claim],
    [[who.slice(0, -1) + '。', '嗯。', claim + '。'], claim],
    [[who + claim + '。'], '厂方表示，' + claim],
  ]) {
    const ref = lines.length - 1
    const live = {
      id: 'review', title: '现场', speech: 'whisper', writer: 'deepseek', theme: 'ink',
      records: [...lines, other + '。'].map(text => ({ text, speaker: '甲', recorded: true })),
      sources: { 讨论意见: [ref], 工作安排: [ref + 1] },
      outline: [branch(point, ref), { topicId: 't2', label: '工作安排', points: [other], pointSources: [ref + 1] }],
    }
    const original = structuredClone(live)
    function check(data) {
      const a = createShadow(data.id, () => 1)
      a.sync(data.records, [], { restoring: !!data.engineV2, snapshot: data.engineV2 })
      const p = projectStage(stageView(data), a)
      for (const out of [p.graph, publicSession(data).branches, publicReport(data).outline, modelSource(data).outline]) {
        assert.equal(JSON.stringify(out).includes(claim), false)
        assert.ok(JSON.stringify(out).includes(other))
      }
      assert.equal(JSON.stringify(closingSummary(p, a.rows)).includes(claim), false)
      return snapshotFor(data, a, [], [], p)
    }
    const copy = canvasData(JSON.parse(JSON.stringify({ ...live, engineV2: check(live) })))
    assert.ok(copy.engineV2)
    check(copy)
    assert.deepEqual(live, original)
  }
})

test('回看有完整先行转述时能认出讲者反驳，不跨引号、假设、改口或嵌套归属', () => {
  const claim = '演员不需要排练'
  const reason = '临场配合需要练习'
  const reply = '我们不同意，' + reason
  const restored = '我们不同意上述说法，' + reason
  function outcomes(text, point, changes = {}) {
    const live = {
      id: 'reply', title: '交流', speech: 'whisper', writer: 'deepseek', theme: 'ink',
      records: [{ text, speaker: '甲', recorded: true, ...changes }],
      sources: { 讨论意见: [0] }, outline: [branch(point)],
    }
    const a = createShadow(live.id, () => 1)
    a.sync(live.records)
    return [projectStage(stageView(live), a).graph, publicSession(live).branches,
      publicReport(live).outline, modelSource(live).outline].map(x => JSON.stringify(x).includes(point))
  }
  const report = '负责人说' + claim + '。'
  const speech = report + '但是' + reply + '。'
  for (const intro of ['', '接着谈舞台准备，']) {
    const source = intro + speech + '下午会另行讨论音响吗？'
    assert.ok(outcomes(source, restored).every(Boolean))
    for (const change of [{ withdrawn: true }, { private: true }, { speakerReview: 'unknown' }, { draft: true }])
      assert.ok(outcomes(source, restored, change).every(v => !v))
    for (const point of [claim, reason, '他们不同意上述说法，' + reason, restored.replace('需要', '无需')])
      assert.ok(outcomes(source, point).every(v => !v), point)
  }
  for (const source of ['假设' + speech, '她认为' + speech, '有人说“' + speech + '”', '转述' + speech,
    speech + '这句话不对。', speech + reply, speech.replace('。但是', '，如果'), speech.replace('。但是', '。例如')])
    assert.ok(outcomes(source, restored).every(v => !v), source)
  for (const [start, stop] of [['“', '”'], ['「', '」'], ['『', '』'], ['"', '"']]) {
    const quoted = '有人说' + start + '注意这个观点。' + reply + '。' + stop
    assert.ok(outcomes(quoted, reply).every(v => !v), quoted)
    assert.deepEqual(accept(quoted, reply, true), [])
    assert.ok(outcomes('有人说' + start + '注意这个观点。' + stop + '。' + reply + '。', reply).every(Boolean))
  }
})
