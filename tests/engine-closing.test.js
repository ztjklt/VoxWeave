import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { planField } from '../src/engine/plan.js'
import { localCard, localTurnBoundary } from '../src/engine/liveTurns.js'
import { mergeTopics } from '../src/topicFlow.js'

const answer = '通过公众参与，才能一起讨论城市发展的最好答案'
const supporting = '我们不相信上述说法，市民最清楚老城要保留什么'
const closing =
  '回到今天的题目，有人说只有专家懂规划。可是我们不相信，市民最清楚老城要保留什么。而且通过公众参与，其实我们才能一起来讨论城市发展的最好答案。谢谢。'

function speech(text = closing, point = answer) {
  return {
    id: 'keynote',
    title: '城市发展谁说了算',
    writer: 'deepseek',
    records: [
      { text: '公众参与适合在规划阶段开始。', recorded: true },
      { text, recorded: true },
    ],
    outline: [
      {
        topicId: 't1',
        label: '公众参与',
        points: ['公众参与适合在规划阶段开始', point],
        pointSources: [0, 1],
      },
      { topicId: 't2', label: '共议发展', points: [supporting], pointSources: [1] },
    ],
    sources: { 公众参与: [0, 1], 共议发展: [1] },
    routeBook: {},
  }
}

function project(live, previous) {
  const shadow = createShadow(live.id)
  shadow.sync(live.records)
  return projectStage(live, shadow, {}, previous)
}
const points = (graph) => graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items))
const selected = (graph) => points(graph).find((p) => p.id === graph.activeId)?.text

function separateEnding() {
  const records = [
    '回到今天的题目有人说这种规划的事情其实一般市民是不会明白的',
    '可是我们不相信因为其实最了解广州城有什么是珍贵的、需要保留的一定是在座的各位市民、各位街坊',
    '而且通过公众参与其实我们才能一起来讨论广州发展往哪走的最好答案',
  ].map((text, i) => ({ text, recorded: true, speaker: '发言人3', begin: i * 8, end: i * 8 + 7.9 }))
  return { id: 'speech', writer: 'qwen', speech: 'whisper-speakers', records, outline: [], sources: {}, title: '城市规划' }
}

test('分段收尾只用已公开的完整结语，独立待核的致谢不触发、改变或污染结语', () => {
  const live = separateEnding()
  assert.deepEqual(localTurnBoundary(live, [1], 2), { flush: true, ready: true })
  const note = localCard(live, [2])
  const point = live.records[2].text.slice(2)
  assert.deepEqual(note, { label: '公众参与', points: [point], pointSources: [2] })
  Object.assign(live, mergeTopics(live, [note], [2]))
  const first = project(live)
  assert.equal(selected(first.graph), point)
  assert.equal(points(first.graph).find(p => p.id === first.graph.activeId).sceneLabel, '结论')
  live.records.push({ text: '谢谢', recorded: true, speakerReview: 'short' })
  const next = project(live, first)
  assert.equal(selected(next.graph), point)
  assert.equal(points(next.graph).find(p => p.id === next.graph.activeId).sceneLabel, '结论')
  assert.doesNotMatch(JSON.stringify(next.graph), /谢谢|不会明白|发言人3/)
  live.records[0].withdrawn = true
  assert.ok(!points(project(live, next).graph).some(p => p.sceneLabel === '结论'))
  live.records[2].withdrawn = true
  assert.doesNotMatch(JSON.stringify(project(live, next).graph), /最好答案/)
})

test('结语要有相邻同人定稿，假设、引述、跨人、久停、非演讲模式不提前定调', () => {
  for (const mode of ['interview', 'debate', 'brainstorm'])
    assert.equal(localCard({ ...separateEnding(), sceneMode: mode }, [2]), undefined)
  for (const [index, patch] of [
    [0, { private: true }], [1, { withdrawn: true }], [1, { speaker: '发言人2' }], [2, { begin: 34 }],
    [1, { text: '可是我们不认为' }], [0, { text: '有人说回到题目' }], [2, { draft: true }],
    [1, { text: '可是我们不同意下面这个说法' }], [1, { text: '但是我们不认同以下结论' }],
    [1, { text: '可是我们反对：' }], [1, { text: '然而我们引用他的原话是' }],
    [2, { text: '通过公众参与我们才能讨论可能的最好答案' }],
    [2, { text: '通过公众参与我们才能讨论发展的最好答案吗？' }],
    [2, { text: '他说通过公众参与我们才能讨论发展的最好答案' }],
  ]) {
    const live = separateEnding()
    Object.assign(live.records[index], patch)
    assert.equal(localCard(live, [2]), undefined)
  }
})

test('反驳前述看法在停顿前完成，独立的因为、而且和待核致谢不跳回旧街区', () => {
  const live = separateEnding()
  const [intro, reason, answer] = live.records
  intro.text += '只有通过媒体或是专家来带领才有可能做到可是我们不相信'
  reason.text = reason.text.slice('可是我们不相信'.length)
  const note = localCard(live, [2])
  assert.deepEqual(note, { label: '公众参与', points: [answer.text.slice(2)], pointSources: [2] })
  Object.assign(live, mergeTopics(live, [note], [2]))
  const first = project(live)
  live.records.push({ text: '谢谢', recorded: true, speakerReview: 'short' })
  const end = project(live, first)
  assert.equal(selected(end.graph), answer.text.slice(2))
  assert.equal(points(end.graph).find(p => p.id === end.graph.activeId).sceneLabel, '结论')
  reason.text += '不过我们不赞成以下结论'
  assert.equal(localCard(live, [2]), undefined)
  assert.ok(!points(project(live, end).graph).some(p => p.sceneLabel === '结论'))
})

test('同一条收尾发言落到多个分支时，优先已公开的完整答案，片尾空转不改变焦点', () => {
  for (const sceneMode of ['auto', 'talk']) {
    const live = { ...speech(), sceneMode }
    const projection = project(live)
    const { graph } = projection
    assert.equal(selected(graph), answer)
    assert.deepEqual(
      points(graph)
        .filter((p) => p.sceneLabel === '结论')
        .map((p) => p.id),
      [graph.activeId],
    )
    assert.equal(points(graph).length, 3)
    assert.ok(points(graph).some((p) => p.text === supporting))
    assert.doesNotMatch(JSON.stringify(graph), /sourceId|pointSources|有人说只有专家|谢谢/)
    assert.equal(project(live, projection).graph, graph)
    live.records.push({ text: '感谢收听本期节目。', recorded: true })
    assert.equal(selected(project(live, projection).graph), answer)
  }
})

test('结语只匹配同源的已公开末句，不改普通讨论、待核文本、疑问、否定和限定条件', () => {
  for (const live of [
    speech(closing.replace('谢谢。', '')),
    speech(closing.replace('而且通过', '我们并不认为通过')),
    speech(closing.replace('答案。', '答案吗？')),
    speech(closing.replace('而且通过', '可能通过')),
    speech(closing, '通过居民表决，才能一起讨论城市发展的最好答案'),
    { ...speech(), summaryReview: true },
    { ...speech(), sceneMode: 'interview' },
    { ...speech(), sceneMode: 'debate' },
    { ...speech(), sceneMode: 'brainstorm' },
  ])
    assert.equal(selected(project(live).graph), supporting)
  const mixed = speech()
  mixed.outline[0].pointSources = [0, 0]
  assert.equal(selected(project(mixed).graph), supporting)
  const written = speech()
  delete written.records[1].recorded
  assert.equal(selected(project(written).graph), supporting)
})

test('换到收尾画面依旧服从手动取景、锁定和黑屏，撤回后不可保留旧的答案', () => {
  const before = project(speech(closing.replace('谢谢。', '')))
  const live = speech()
  const final = project(live, before)
  const initial = planField(before.graph)
  assert.equal(initial.text, supporting)
  for (const key of ['manual', 'held', 'blackout', 'paused']) {
    const frozen = planField(final.graph, initial, null, { [key]: true }, 10000)
    assert.equal(frozen.targetId, initial.targetId)
    assert.equal(frozen.pending, null)
    assert.equal(planField(final.graph, frozen, null, {}, 11000).text, answer)
  }
  for (const flag of ['withdrawn', 'private', 'speakerReview', 'draft']) {
    const live = speech()
    live.records[1][flag] = true
    const revoked = project(live, final)
    const graph = planField(revoked.graph, planField(final.graph), null, { held: true }, 12000).graph
    assert.doesNotMatch(JSON.stringify(graph), /最好答案|上述说法/)
  }
})
