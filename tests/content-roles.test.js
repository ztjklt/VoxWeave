import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { stageView } from '../src/editorial.js'
import { appendExcerpt } from '../src/corrections.js'
import { identifyTopics } from '../src/topicFlow.js'
import { buildKnowledge } from '../src/engine/graph.js'
import { projectStage } from '../src/engine/project.js'
import { checkedOutline } from '../src/engine/claimChecks.js'
import { contentRole, qualifiedHeading } from '../src/engine/contentRoles.js'
import { pointEvidence } from '../src/engine/evidence.js'

const row = (text, i = 0) => ({ sourceId: 'r' + i, revision: 1, text, speaker: '甲', order: i })
function check(text, point, clip = false) {
  const from = clip ? text.indexOf(point) : 0
  const to = clip ? from + point.length : text.length
  const outline = [{ label: '温室', points: [point], pointSources: [0] }]
  const result = { outline, audit: { accepted: [{ ref: 0, start: from, end: to }] } }
  return checkedOutline({ records: [row(text)], outline: [] }, [0], result, [row(text)], outline)
}

test('每个原句单独定类，不能把问题、有人转述的问话或暂定安排标为决议', () => {
  const s = '是否开放温室？暂定开放温室。我的观点是，温室需要遮阳。正式决定，周六不再开放温室。'
  for (const [point, role] of [
    ['是否开放温室？', 'question'],
    ['暂定开放温室', 'tentative'],
    ['温室需要遮阳', 'claim'],
    ['周六不再开放温室', 'decision'],
  ])
    assert.equal(contentRole(point, s), role)
  assert.equal(contentRole('我又问过他，温室还接待游客吗？'), 'reported')
  assert.equal(contentRole('我想问，温室还接待游客吗？'), 'question')
  assert.equal(contentRole('我想问他是否还接待游客？'), 'question')
  assert.equal(contentRole('证据是，入园记录仍在增加。'), 'evidence')
  assert.equal(contentRole('举例来说，散客也可预约。'), 'example')
  assert.equal(contentRole('反面的例子，试验田没有遮阳。'), 'counterexample')
  assert.equal(contentRole('由园艺部负责修复遮阳板。'), 'action')
})

test('临时代办、负责人、时间、相反例子和限定词不能在提炼中变造', () => {
  const task = '待办，由苗圃组负责复核温室通风。'
  for (const fake of [
    '由后勤组负责复核温室通风',
    '由苗圃组负责明天复核温室通风',
    '正式决定，即刻修好温室通风',
  ]) {
    assert.deepEqual(check(task, fake), [])
  }
  assert.equal(check(task, '由苗圃组负责复核温室通风').length, 1)
  assert.deepEqual(check('温室暂定恢复开放。', '恢复开放', true), [])
  assert.deepEqual(check('这还是反例，温室没有改善。', '温室没有改善', true), [])
  assert.equal(check('举个例子，温室增加补光。', '温室增加补光', true).length, 1)
})

test('过渡标题的替换必须有唯一、当前仍可用的字面主体', () => {
  const s = { outline: [{ label: '温室群' }, { label: '补光区' }], sources: { 温室群: [0], 补光区: [1] } }
  const title = (p, blocked) => qualifiedHeading(s, '接下来', p, p, blocked)
  assert.equal(title('温室群需要调温'), '温室群')
  assert.equal(title('温室群需要调温', new Set([0])), '接下来')
  assert.equal(title('温室群比补光区湿润'), '接下来')
  assert.equal(title('明天或许需要调温'), '接下来')
})

test('引语、示错、否认和随后纠正有时在同一条定稿的相邻句，缩短引文不能绕开', () => {
  const line = '降温导致结露'
  const graph = (texts) =>
    buildKnowledge({
      rows: texts.map(row),
      topics: ['降温', '结露'].map((label, i) => ({ id: 't' + i, label, refs: [] })),
    })
  for (const text of [
    '据说。' + line + '。',
    '先看错误示例。嗯。' + line + '。',
    '这是转述。' + line + '。',
    line + '。这种说法有误。',
    line + '。但这只是一个假设。',
    line + '。我不同意这种说法。',
  ]) {
    assert.deepEqual(graph([text]).edges, [], text)
    assert.deepEqual(check(text, line, true), [], text)
    assert.deepEqual(check(text, line, false), [], text)
  }
  assert.deepEqual(graph(['先看反例。', '稍等一下。', line + '。']).edges, [])
  assert.deepEqual(graph([line + '。', '嗯。', '这种说法不成立。']).edges, [])
  const topics = ['降温', '结露'].map((label, i) => ({ id: 't' + i, label, refs: [] }))
  const prior = graph([line + '。'])
  for (const speaker of ['甲', '乙']) {
    const change = buildKnowledge(
      { topics, rows: [row(line + '。'), { ...row('这句话不成立。', 1), speaker }] },
      prior,
    )
    assert.equal(change.edges.length, speaker === '甲' ? 0 : 1)
  }
  assert.deepEqual(
    graph(['刚才是反例。结论是，' + line + '。为什么呢？']).edges.map((e) => e.kind),
    ['cause'],
  )
})

test('关系方向独立于语序，条件、先后和并列不能暗示因果', () => {
  const topics = ['园区停电', '照明中断'].map((label, i) => ({ id: 't' + i, label, refs: [] }))
  for (const [text, kind] of [
    ['照明中断是由园区停电引起的。', 'cause'],
    ['园区停电导致照明中断。', 'cause'],
    ['照明中断在园区停电之后。', 'progress'],
    ['如果园区停电，那么照明中断。', 'condition'],
    ['园区停电和照明中断并列。', 'parallel'],
  ]) {
    const graph = buildKnowledge({ topics, rows: [row(text)] })
    assert.deepEqual(
      graph.edges.map((e) => [e.from, e.kind, e.to]),
      [['t0', kind, 't1']],
      text,
    )
  }
})

function recorded(lines) {
  const live = {
    id: 'excerpt',
    writer: 'excerpt',
    speech: 'whisper',
    title: '现场发言',
    theme: 'ink',
    outline: [],
    records: [],
    sources: {},
  }
  const shadow = createShadow(live.id, () => 0)
  let frame
  for (const raw of lines) {
    const r = { speaker: '甲', recorded: true, ...(typeof raw === 'string' ? { text: raw } : raw) }
    const next = appendExcerpt(live.outline, live.sources, r, live.records.length)
    Object.assign(live, next, {
      records: [...live.records, r],
      outline: identifyTopics(next.outline, live.outline),
    })
    shadow.sync(
      live.records,
      live.outline.map((b) => ({ id: b.topicId, label: b.label })),
    )
    frame = projectStage(stageView(live), shadow, {}, frame)
  }
  const node = frame.knowledge.nodes.findLast(
    (n) => n.owner && n.refs.some((r) => r.sourceId === shadow.rows.at(-1).sourceId),
  )
  const title = frame.knowledge.nodes.find((n) => n.id === node?.owner)?.label
  const sources = pointEvidence(frame, shadow.rows).find((e) => e.id === node?.id)?.links
  return { node, title, live, frame, sources }
}

test('同人连续解释只借用明确命名的公开主题，证据仍直接指向原话', () => {
  const name = '我们把这套方法命名为热能表巡检法。'
  const point = '水箱旁的热能表既能显示流量，又能监控回水温差。'
  for (const lines of [
    [name, point],
    [name, '嗯。', point],
    [name, '它可以直接记录流量。'],
  ]) {
    const result = recorded(lines)
    assert.equal(result.title, '热能表巡检法')
    assert.equal(result.live.outline.length, 2)
    assert.equal(result.node.refs.length, 1)
    assert.deepEqual(result.sources, [{ index: lines.length - 1, role: '原话' }])
  }
  for (const lines of [
    [name, { text: point, speaker: '乙' }],
    [name, { text: point, provisional: true }],
    [name, '举个反例。', point],
    [name, '撤回刚才那句话。', point],
    [name, { text: '这句话私下说。', private: true }, point],
    [name, '另外，' + point],
    [name, '它也许能帮助读表。'],
    [name, '手持设备可以测量流量。'],
    ['这套方式命名为热能表冬季法。', name, point],
  ])
    assert.notEqual(recorded(lines).title, '热能表巡检法', JSON.stringify(lines))
})
