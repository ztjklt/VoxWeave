import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { stageView } from '../src/editorial.js'
import { projectStage, screenSources } from '../src/engine/project.js'
import { pointEvidence } from '../src/engine/evidence.js'
import { currentPoints, resolveSpokenChoice, spokenRevision } from '../src/engine/spokenEdits.js'
import { snapshotFor } from '../src/engine/storage.js'
import { canvasData } from '../src/sessions.js'
import { judgeTurn } from '../src/engine/liveTurns.js'
import { analysisInput } from '../src/meetingGraph.js'
import { writerContext } from '../src/topicFlow.js'
import { topicContext, verifyTopicEvents } from '../server/topicEvents.js'

const topicIndex = (live) => live.outline.map(({ topicId: id, label }) => ({ id, label }))

// All records are artificial, final, already in the local journal. No
// recording, provider call, file import or network connection is involved.
function room(points = ['北岸订单35件', '南桥订单35件']) {
  const live = {
    id: 'review',
    title: '进展',
    theme: 'ink',
    speech: 'aliyun',
    writer: 'deepseek',
    records: [],
    outline: points.map((point, i) => ({
      label: point.slice(0, 2) + '组' + String.fromCharCode(65 + i),
      topicId: 't' + (i + 1),
      points: [point],
      pointSources: [i],
    })),
  }
  live.sources = Object.fromEntries(live.outline.map((b, i) => [b.label, [i]]))
  const shadow = createShadow(live.id, () => 0)
  function add(text, extra = {}) {
    const ref = live.records.length
    live.records = [
      ...live.records,
      { text, speaker: '甲', recorded: true, at: '00:' + String(ref).padStart(2, '0'), ...extra },
    ]
    shadow.sync(live.records, topicIndex(live))
    return ref
  }
  points.forEach((point) => add(point + '。'))
  function edit(text, extra) {
    const ref = add(text, extra)
    const value = spokenRevision(live, [ref], shadow.rows)
    if (value?.outline) Object.assign(live, value)
    return value
  }
  const frame = () => projectStage(stageView(live), shadow)
  function reopen() {
    const saved = canvasData(
      JSON.parse(JSON.stringify({ ...live, engineV2: snapshotFor(live, shadow, [], [], frame()) })),
    )
    assert.ok(saved.engineV2)
    const next = createShadow(saved.id, () => 5)
    next.sync(saved.records, topicIndex(saved), { restoring: true, snapshot: saved.engineV2 })
    return { projection: projectStage(stageView(saved), next), rows: next.rows }
  }
  function writer(ref, point, label = '摘要', quote = live.records[ref].text) {
    const refs = [ref],
      text = live.records[ref].text,
      start = text.indexOf(quote)
    const ticket = shadow.batch(refs),
      context = analysisInput(live, refs),
      previous = writerContext(live.outline, text)
    const result = {
      outline: [{ label, points: [point] }],
      audit: { accepted: [{ ref, start, end: start + quote.length }] },
    }
    return () => judgeTurn({ live, shadow, refs, ticket, context, result, previous })
  }
  return { live, shadow, edit, add, frame, reopen, writer, all: () => live.outline.flatMap((b) => b.points) }
}

test('连续更正的全部前序、跨句说明和首次原话都按版本回查，重开不丢失', () => {
  const { edit, frame, shadow, reopen, live } = room()
  edit('北岸改为40件。')
  edit('我要更正一下。')
  edit('北岸订单42件。')
  edit('北岸改为44件。')
  const projection = frame()
  const links = (p, r) => pointEvidence(p, r).find((v) => v.label === '北岸订单44件')?.links
  const expected = [
    { index: 5, role: '更正' },
    { index: 4, role: '前次更正' },
    { index: 3, role: '更正说明' },
    { index: 2, role: '前次更正' },
    { index: 0, role: '原话' },
  ]
  assert.deepEqual(links(projection, shadow.rows), expected)
  assert.equal(live.records[0].text, '北岸订单35件。')
  const saved = reopen()
  assert.deepEqual(links(saved.projection, saved.rows), expected)
  for (const i of [0, 2, 3, 4, 5]) {
    const rows = shadow.rows
    for (const bad of [
      { revision: 2 },
      { text: '已变更。' },
      { private: true },
      { withdrawn: true },
      { draft: true },
      { final: false },
      { partial: true },
    ]) {
      const changed = rows.map((r, j) => (j === i ? { ...r, ...bad } : r))
      assert.deepEqual(links(projection, changed), [])
    }
    assert.deepEqual(
      links(
        projection,
        rows.map((r, j) => (i === j ? null : r)),
      ),
      [],
    )
    assert.deepEqual(links({ ...projection, blocked: new Set([i]) }, rows), [])
  }
  assert.deepEqual(links(projection, []), [])
  const nodes = projection.knowledge.nodes.map((n) => ({ ...n, refs: undefined }))
  assert.deepEqual(links({ ...projection, knowledge: { nodes } }, shadow.rows), [])
})

test('旧人名、单位、限定或时间被换时不接受抽掉上下文的模型片段', () => {
  for (const [text, point, quote] of [
    ['南桥订单62件，北岸订单35件。', '北岸订单62件'],
    ['北岸订单62件，北岸库存35件。', '北岸库存62件'],
    ['北岸订单至少62件。', '北岸订单62件'],
    ['去年北岸订单62件。', '北岸订单62件', '北岸订单62件'],
    ['北岸订单162件。', '北岸订单62件'],
    ['有人说，北岸通知南桥。', '北岸通知南桥', '北岸通知南桥'],
    ['北岸通知南桥，这怎么可能呢？', '北岸通知南桥', '北岸通知南桥'],
    ['并非北岸通知南桥。', '北岸通知南桥', '北岸通知南桥'],
    ['北岸通知南桥。', '南桥通知北岸'],
    ['如果北岸通知南桥。', '北岸通知南桥', '北岸通知南桥'],
  ]) {
    const { add, writer } = room([])
    assert.ok(!writer(add(text), point, '会议', quote)().change, text)
  }
  const { add, writer } = room([])
  const ref = add('北岸通知南桥。')
  const reply = writer(ref, '北岸通知南桥')
  assert.ok(reply().change)
  add('撤回上一句。')
  assert.equal(reply().stale, true)
})

test('更正按主体、属性、符号和时段定位，无法同时核对两个修改时一个也不改', () => {
  const points = ['第二季度北岸收入+3.25万元', '第一季度北岸收入+3.25万元', '第二季度北岸支出+3.25万元']
  const { edit, all, live } = room(points)
  for (const sentence of [
    '北岸收入改为4万元。',
    '第二季度北岸收入改为4万元，第一季度北岸收入改成18天。',
    '第二季度北岸收入改为4万元，第一季度北岸收入改成18。',
    '第二季度北岸收入改为4万元。先别改。',
    '第二季度北岸收入改为4万元，第一季度北岸收入改成多少？',
    '听说，第二季度北岸收入改为4万元。',
    '第二季度北岸收入改为4万元，第二季度北岸收入改为5万元。',
  ]) {
    assert.ok(!edit(sentence)?.outline, sentence)
    assert.deepEqual(all(), points)
  }
  const ok = edit('第二季度北岸收入改为-4.5万元，第一季度北岸收入改为6.05万元。')
  assert.equal(ok.spokenEdits.length, 2)
  assert.deepEqual(all(), ['第二季度北岸收入-4.5万元', '第一季度北岸收入6.05万元', points[2]])
  assert.deepEqual(currentPoints(live, [{ label: '迟到', points }]), [{ label: '迟到', points: [points[2]] }])
})

test('等值换算保留原始小数精度，长数字只核对原来公开的量，不公开新一行', () => {
  const { all, edit } = room(['湖西用量1.025升'])
  assert.ok(!edit('湖西用量换算为1024毫升。')?.outline)
  assert.ok(!edit('湖西用量换算为1025克。')?.outline)
  edit('湖西用量换算为1025毫升。')
  assert.deepEqual(all(), ['湖西用量1025毫升'])
  for (const [claim, conversion] of [
    ['桥东预算2.35万元', '桥东预算换算为23500元'],
    ['西岭距离18.2公里', '西岭距离折算成18200米'],
    ['文山用量24升', '文山用量换算为24000毫升'],
  ]) {
    const t = room([claim])
    const reply = t.edit(conversion + '。')
    assert.equal(reply?.revisit, true)
    assert.match(reply.notice, /等值换算/)
    assert.deepEqual(t.all(), [claim])
    assert.ok(screenSources(t.live, t.shadow.rows).blocked.has(1))
    const digits = conversion.match(/\d+/u)[0]
    assert.ok(!JSON.stringify(t.frame().graph).includes(digits))
    assert.ok(!JSON.stringify(t.reopen().projection.graph).includes(digits))
    const original = [{ index: 0, role: '原话' }]
    const links = (projection, rows) => pointEvidence(projection, rows).find(n => n.label === claim)?.links
    assert.deepEqual(links(t.frame(), t.shadow.rows), original)
    const copy = t.reopen()
    assert.deepEqual(links(copy.projection, copy.rows), original)
    assert.equal(copy.rows[0].text, claim + '。')
    assert.ok(!JSON.stringify(pointEvidence(copy.projection, copy.rows)).includes(digits))
    assert.ok(!t.live.spokenEdits)
    assert.ok(!t.edit(conversion.replace(digits, String(+digits + 1)))?.notice)
    assert.ok(!t.edit('电话' + conversion)?.notice)
    assert.ok(!t.edit(conversion + '，住址待填。')?.notice)
    assert.ok(!t.edit(conversion, { speaker: '乙' })?.notice)
  }
})

test('待核选项只接受同一条当前原话与同一对象，伪造、过期、重复点击无效', () => {
  const { live, shadow, edit, frame } = room()
  const pending = edit('把刚才的35件改为41件。')
  const choose = (token, rows = shadow.rows) => resolveSpokenChoice(live, 2, rows, token)
  assert.equal(pending.choices.length, 2)
  const token = pending.choices[1].token
  assert.ok(!choose({ ...token }))
  assert.ok(
    !choose(
      token,
      shadow.rows.map((r, i) => (i === 1 ? { ...r } : r)),
    ),
  )
  assert.ok(
    !choose(
      token,
      shadow.rows.map((r, i) => (i === 2 ? { ...r } : r)),
    ),
  )
  const applied = choose(token)
  assert.deepEqual(
    applied.outline.flatMap((b) => b.points),
    ['北岸订单35件', '南桥订单41件'],
  )
  Object.assign(live, applied)
  assert.ok(!choose(token))
  const links = pointEvidence(frame(), shadow.rows).find((v) => v.label === '南桥订单41件').links
  assert.deepEqual(links, [
    { index: 2, role: '人工确认' },
    { index: 1, role: '原话' },
  ])
  assert.ok(!JSON.stringify(live).includes('token'))
})

test('相反方向需明确选定，能看到两句及更正原话，过期版本不能借现有行号重连', () => {
  const { edit, frame, shadow, live } = room([])
  edit('东门联系北站。')
  edit('嗯。')
  edit('北站联系东门。')
  edit('第一句话说反了。')
  const p = frame()
  const handles = (rows) => pointEvidence(p, rows).find((v) => v.label === '北站联系东门')?.links
  assert.deepEqual(handles(shadow.rows), [
    { index: 3, role: '更正' },
    { index: 0, role: '此前的说法' },
    { index: 2, role: '原话' },
  ])
  for (const i of [0, 2, 3])
    assert.deepEqual(handles(shadow.rows.map((r, j) => (i === j ? { ...r, revision: 2 } : r))), [])
  assert.deepEqual(currentPoints(live, [{ label: '东门联系北站', points: ['回顾'] }]), [])
})

test('切断前序证据后不以最后一版复活旧比例图，原始更正历史仍留在讲者侧', () => {
  const { edit, live, shadow, frame, reopen } = room(['海港完成率32%'])
  const labels = (p) => p.graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items.map((i) => i.text)))
  edit('海港完成率改成43%。')
  edit('海港完成率改成57%。')
  assert.deepEqual(labels(frame()), ['海港完成率57%'])
  assert.deepEqual(labels(reopen().projection), ['海港完成率57%'])
  live.records = live.records.map((r, i) => (i === 0 ? { ...r, text: '当时尚未测量。' } : r))
  shadow.sync(live.records, topicIndex(live))
  assert.deepEqual(labels(frame()), [])
  assert.equal(live.spokenEdits.length, 2)
})

test('引用和引述不能跳过实际说出的目标、限定条件或同一引语中的矛盾', () => {
  const quote = '雪山和水库都在合作。'
  const event = { ref: 0, intent: 'associate', topicIds: ['t1', 't2'], concept: '合作', quote }
  const verify = (text) =>
    verifyTopicEvents(
      [event],
      topicContext({
        title: '分享',
        topicIndex: [
          { id: 't1', label: '雪山' },
          { id: 't2', label: '水库' },
        ],
        turns: [{ ref: 0, text }],
      }),
    )
  assert.equal(verify(quote).length, 1)
  for (const text of [
    '有人说，' + quote,
    '错误示例，' + quote,
    '并非' + quote,
    quote + '其实并非' + quote,
    '雪山在合作。',
  ]) {
    assert.deepEqual(verify(text), [], text)
  }
})
