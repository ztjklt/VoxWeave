import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { captionChannel } from "../src/fieldVoice.js"
import { interpret } from "../src/engine/discourse.js"
import { projectKnowledge, projectStage } from '../src/engine/project.js'
import { evidenceIndex, refFor } from '../src/engine/evidence.js'
import { returnTarget } from '../src/engine/collections.js'
import { returnCue } from '../src/engine/returnCue.js'
import { publisher, subscriber, leaseMs } from '../src/engine/publication.js'
import { fieldPaused, planField } from '../src/engine/plan.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { insideFrame, layoutLocks, resolveFieldView, sharedBranchView, validateFieldView } from '../src/fieldCamera.js'
import { followSpokenReturns, returnCandidates } from '../src/spokenReturn.js'
import { continuousScale } from '../src/continuousCanvas.js'

const event = (text) => ({ text, serial: 1, final: true, expires: 5000 })

test('同一来源内重排与修订保留语义身份。撤回和投屏重连不会借用旧图或恢复原话', () => {
  const a = '观测员已经整理海岸资料'
  const b = '潮汐时间需要重新登记'
  const c = '潮汐时间改为明天登记'
  const second = '资料已交给另一位观测员'
  const oldImage = 'data:image/png;base64,AAAA'
  const records = [{ text: a + '。' + b + '。', recorded: true, begin: 1 }, { text: second + '。', recorded: true, begin: 7 }]
  const live = {
    id: 'by-source', title: '现场', records, writer: 'deepseek',
    outline: [
      { topicId: 't1', label: '沿海观察', points: [a, b], pointSources: [0, 0] },
      { topicId: 't2', label: '资料交接', points: [second], pointSources: [1] },
    ],
    sources: { 沿海观察: [0], 资料交接: [1] },
    photos: { 沿海观察: { src: oldImage, anchor: a } },
  }
  const shadow = createShadow(live.id)
  let previous
  function show() {
    shadow.sync(live.records)
    previous = projectStage(live, shadow, {}, previous)
    const world = layoutField(stabilizeField(previous.graph))
    assert.equal(world.nodes.length, world.byId.size)
    return new Map(world.nodes.map((n) => [n.label, n]))
  }
  const before = show()
  assert.equal(before.get(a).image, oldImage)
  live.outline[0].points = [b, a]
  const reordered = show()
  assert.equal(reordered.get(a).id, before.get(a).id)
  assert.equal(reordered.get(b).id, before.get(b).id)
  assert.equal(reordered.get(a).image, oldImage)
  assert.equal(reordered.get(b).image, undefined)
  assert.equal(reordered.get(second).cue, 7)
  const source = publisher()
  let time = 0
  const receiver = subscriber('audience-1', () => time)
  source.connect('audience-1')
  const publish = () => source.issue({ type: 'show', data: { infinite: { graph: previous.graph } } })
  assert.ok(receiver.accept(publish()))
  const stale = publish()
  records[0] = { ...records[0], text: a + '。' + c + '。' }
  live.outline[0].points = [c, a]
  const corrected = show()
  assert.equal(corrected.get(c).id, before.get(b).id)
  assert.equal(corrected.get(a).id, before.get(a).id)
  assert.ok(!corrected.has(b))
  assert.equal(corrected.get(c).image, undefined)
  time += leaseMs + 1
  assert.ok(receiver.expired())
  records[0] = { ...records[0], withdrawn: true }
  const removed = show()
  assert.ok(!removed.has(a) && !removed.has(c))
  assert.equal(removed.get(second).id, before.get(second).id)
  receiver.renew('audience-2')
  source.connect('audience-2')
  const current = publish()
  assert.ok(receiver.accept(current))
  assert.equal(receiver.accept(stale), false)
  const exported = JSON.stringify(current)
  for (const forbidden of [a, b, c, oldImage, 'sourceId', 'pointSources']) assert.ok(!exported.includes(forbidden))
})

test('已有标题与自己名下的正文是一个目的地，跨主题同名须等待，不能从后来才有的证据回填转场', () => {
  const title = '预算方案'
  const first = { text: title + '由团队起草。', sourceId: 'a', revision: 1 }
  const later = { text: title + '另行交接。', sourceId: 'b', revision: 1 }
  const signal = { text: '回到预算方案。', sourceId: 'c', revision: 1 }
  const topic = { id: 'h', role: 'topic', label: title }
  const lookup = (list, ref) => returnTarget(signal, evidenceIndex(list), [topic], new Map([['h', { refs: [refFor(ref)] }]]))
  assert.equal(lookup([first, signal, later], first), topic)
  assert.equal(lookup([first, signal, later], later), undefined)
  assert.equal(returnCue(signal.text).subject, title)
  const heading = { id: 'h', kind: 'core', label: title }
  const nodes = [heading, { id: 'n', kind: 'note', label: first.text, owner: 'h' }]
  assert.deepEqual(returnCandidates({ nodes }, event(signal.text), 0), ['h'])
  assert.deepEqual(returnCandidates({ nodes: [...nodes, { ...heading, id: 'other' }] }, event(signal.text), 0), ['h', 'other'])
  for (const text of [
    '当时我还在看预算方案。', '不要回到预算方案。', '你说回到预算方案？', '假如我们回到预算方案。',
    '他说预算方案讲完了，我们回到预算方案。', '有人建议我们转到预算方案。', '不是要讲预算方案。',
    '接下来讨论预算方案，刚才说错了。', '不要再讲预算方案。', '回到那个项目。', '回到刚才。',
  ]) assert.deepEqual(returnCandidates({ nodes }, event(text), 0), [], text)
})

test('纯转场命令在预览和正式投影保持相同的目标，未定稿或人工接管不能改变镜头', () => {
  const labels = ['公园照明', '地面维护']
  const rows = labels.map((label, i) => ({ text: label + '已经开始。', sourceId: 's' + i, revision: 1 }))
  const topics = labels.map((label, i) => ({
    id: 't' + i, label, refs: ['s' + i],
    points: [{ id: 'p' + i, text: rows[i].text, refs: ['s' + i] }],
  }))
  const input = { rows, topics, activeId: 't1', base: { title: '议程' } }
  const first = projectKnowledge(input)
  const stable = planField(first.graph)
  const world = layoutField(stabilizeField(stable.graph))
  const expected = first.publicIds.get('t0')
  for (const text of ['回到公园照明。', '接下来讨论公园照明。', '先放下地面维护，下面讲公园照明。', '地面维护先讲到这里。我们转到公园照明。']) {
    assert.deepEqual(returnCandidates(world, { ...event(text), final: false }, 0), [])
    assert.deepEqual(returnCandidates(world, event(text), 0), [expected])
    const now = projectKnowledge({ ...input, rows: [...rows, { text, sourceId: 's2', revision: 1 }] }, first)
    const free = planField(now.graph, stable, null, {}, 100)
    assert.equal(free.targetId, expected, text)
    for (const flag of ['held', 'manual', 'paused', 'blackout']) {
      const locked = planField(now.graph, stable, null, { [flag]: true }, 100)
      assert.equal(locked.targetId, stable.targetId)
      assert.equal(locked.nextAt, null)
      assert.equal(planField(now.graph, locked, null, {}, 150).targetId, expected)
    }
  }
})

test('连续摘录中出现命名话题，跨行增量仍就近落位，既有位置与 4K 相对字级保持', () => {
  const branches = []
  let graph, previous, cam, large, jumps = 0
  for (let i = 0; i < 60; i++) {
    const count = i === 6 ? 5 : 1 + i % 3
    const items = Array.from({ length: count }, (_, j) => ({
      id: 'item-' + i + '-' + j, text: '设备运行状况记录与后续补充'.repeat(1 + (i + j) % 2),
    }))
    branches.push({ id: 'b' + i, label: i === 6 ? '排水线路' : '片段 ' + (i + 1), groups: [{ id: 'g' + i, items }] })
    graph = stabilizeField({ engineVersion: 2, revision: i, branches: [...branches], activeId: items.at(-1).id }, graph)
    const world = layoutField(graph)
    const focus = world.byId.get(world.activeId)
    const next = resolveFieldView(world, null, 1920, 1080, cam)
    large = resolveFieldView(world, null, 3840, 2160, large)
    assert.equal(world.byId.size, world.nodes.length)
    if (cam && Math.hypot(next.x - cam.x, next.y - cam.y) * Math.min(cam.k, next.k) > 1920) jumps++
    assert.ok(insideFrame(focus, next, 1920, 1080))
    assert.ok(insideFrame(focus, large, 3840, 2160))
    assert.ok(focus.font * continuousScale(large, 3840, 2160) >= 64)
    for (const n of previous?.nodes || []) {
      const after = world.byId.get(n.id)
      assert.equal(n.x, after.x)
      assert.equal(n.y, after.y)
    }
    previous = world
    cam = next
  }
  assert.ok(jumps <= 3, '不能反复从行尾跳回整行起点')
})

test('原图旁边长出第三项，固定区域和手动选择保留同一个点的位置，简洁与完整布局不累积位移', () => {
  const graph = (count, spoken) => ({
    engineVersion: 2, title: '施工讨论', revision: count, narrated: true, sceneMode: 'auto',
    activeId: 'p', links: [],
    branches: [{ id: 'topic', label: '市政建设', groups: [{ id: 'list',
      items: ['p', 'q', 'r'].slice(0, count).map((id, index) => ({
        id, text: ['排水方案', '夜间照明安排', '车辆在外围停靠'][index],
        ...(spoken ? { role: 'claim' } : id === 'p' ? { poster: true, image: 'data:image/png;base64,AAAA' } : {}),
      })),
    }] }],
  })
  for (const simpleMotion of [true, false]) for (const spoken of [true, false]) {
    const first = stabilizeField(graph(2, spoken))
    const initial = layoutField(first, { simpleMotion })
    for (const id of ['topic', 'p', 'q']) {
      const { x, y } = initial.byId.get(id)
      for (const mode of [
        { focusId: id }, { x, y, k: 1 }, { fit: true }, { region: { x, y, w: 100, h: 50 } },
        { anchor: { ids: [id], primaryId: id } },
      ]) {
        let world = initial, previous = first
        for (let i = 0; i < 3; i++) {
          const locks = layoutLocks(mode, { world, backFocus: id })
          previous = stabilizeField({ ...graph(3, spoken), revision: i + 3 }, previous, locks)
          world = layoutField(previous, { simpleMotion })
          assert.deepEqual([world.byId.get(id).x, world.byId.get(id).y], [x, y])
          assert.equal('fixedPoint' in previous, false)
          assert.equal('lockedIds' in previous, false)
          if (mode.region) assert.equal(validateFieldView(world, mode), mode)
        }
        const remote = layoutField(JSON.parse(JSON.stringify(previous)), { simpleMotion })
        assert.deepEqual([remote.byId.get(id).x, remote.byId.get(id).y], [x, y])
      }
    }
  }
})

test('讲者暂停、黑屏或锁定时定稿回指不能抢镜，迟到出现同名项时现有回指立即失效', (t) => {
  const topic = { id: 'old', label: '展馆照明', kind: 'core' }
  const more = { id: 'new', label: '展馆照明', kind: 'core' }
  const frame = (nodes, revision = 1) => ({
    nodes, revision, activeId: 'live', byId: new Map(nodes.map((n) => [n.id, n])),
  })
  const host = captionChannel()
  const seen = []
  const listener = followSpokenReturns(host, (cue) => seen.push(cue?.id), { confirmedOnly: true })
  t.after(() => listener.destroy())
  const first = frame([topic])
  const change = (s) => listener.update(fieldPaused(s) ? null : first)
  host.configure('session', true)
  for (const flag of ['held', 'blackout', 'paused']) {
    change({ [flag]: true })
    host.text('回到展馆照明。', true, {})
    change({})
    assert.deepEqual(seen, [])
  }
  host.text('回到展馆照明。', true, {})
  assert.deepEqual(seen, ['old'])
  listener.update(frame([topic, more], 2))
  assert.deepEqual(seen, ['old', undefined])
  listener.update(frame([topic], 3))
  assert.deepEqual(seen, ['old', undefined])
  const rows = [
    { sourceId: 'one', revision: 1, text: '展馆照明已安排。' },
    { sourceId: 'two', revision: 1, text: '回到展馆照明。' },
  ]
  assert.equal(returnTarget(rows[1], evidenceIndex(rows),
    [topic, more].map((n) => ({ ...n, role: 'topic' })),
    new Map([['old', { refs: [refFor(rows[0])] }]])), undefined)
})

test('转场后半句立即撤回、纠正或明说暂缓，正式轨也必须留在原处', () => {
  const topics = [{ id: 'old', label: '展馆照明' }]
  for (const text of [
    '回到展馆照明，不对，还是谈后勤。', '我们回到展馆照明，我说错了。',
    '回到展馆照明，先别切换。', '现在回到展馆照明，刚才这句作废。',
  ]) {
    const row = { sourceId: 's', revision: 1, text, topics }
    assert.notEqual(interpret(row, [], null).decision.action, 'resume', text)
  }
})

test('跨同一主题的两个分支先露出共同父级。不同主题之间的语义边不构成共同父级', () => {
  const graph = {
    engineVersion: 2, revision: 1, activeId: 'end', links: [],
    branches: [
      { id: 'work', label: '排水改造', groups: [
        { id: 'old', label: '原始方案', items: [{ id: 'start', text: '沿用原有道路' }] },
        { id: 'new', label: '新方案', items: [{ id: 'end', text: '另设检修通道' }] },
      ] },
      { id: 'other', label: '排水改造', groups: [
        { items: [{ id: 'outside', text: '另设检修通道' }] },
      ] },
    ],
  }
  const world = layoutField(stabilizeField(graph))
  for (const [w, h] of [[1920,1080], [1280,720], [1024,768], [3840,2160]]) {
    const mid = sharedBranchView(world, 'start', w, h)
    assert.ok(mid && insideFrame(world.byId.get('work'), mid, w, h))
    assert.equal(sharedBranchView(world, 'outside', w, h), null)
    assert.equal(sharedBranchView(world, 'withdrawn', w, h), null)
  }
})
