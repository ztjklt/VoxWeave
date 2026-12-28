import test from 'node:test'
import assert from 'node:assert/strict'
import { measure } from '../scripts/motion/measure.mjs'
import { appendExcerpt } from '../src/corrections.js'
import { planField } from '../src/engine/plan.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { fieldController, insideFrame, resolveFieldView } from '../src/fieldCamera.js'

// New utterances, unrelated to the recorded talk. The camera must react to a
// public final even when the previous sentence's reading timer hasn't elapsed.
const talk = [
  '这张购物小票的金额是七十六元。',
  '我们核对一下明细。',
  '第一笔是十六元。',
  '第二笔是三十四元。',
  '第三笔二十六元。',
  '第二笔改成三十三元。',
  '这是新印的明信片。',
  '先印底色。',
  '再印线稿。',
  '翻到背面。',
  '我的观点是要减少浪费。',
  '比如采用双面印刷。',
  '但是别忽略可读性。',
  '回到刚才的明信片。',
  '回到第一张购物小票。',
]

function trace(lines, gap = 1200) {
  return {
    provider: 'whisper-speakers',
    hints: '',
    events: lines.map((line, i) => ({
      speaker: 1,
      time: gap * (i + 1),
      at: (i * gap) / 1000,
      to: ((i + 1) * gap) / 1000,
      ...(typeof line === 'string' ? { final: line } : line),
    })),
  }
}

function project(input) {
  let plan, positioned
  return measure(input).map(({ time, graph }) => {
    plan = planField(graph, plan, null, {}, time)
    positioned = stabilizeField(plan.graph, positioned)
    const world = layoutField(positioned)
    const actor = world.byId.get(world.activeId)
    return { time, graph, plan, positioned, world, shot: actor?.performance }
  })
}

const values = (shot) => shot.items.map((item) => item.value)

test('原文摘录经过实际布局后，三种主体共享同一画布，改口和回访更新原物', () => {
  const frames = project(trace(talk))
  const shots = frames.map((f) => f.shot)
  assert.deepEqual(
    shots.map((s) => s?.action),
    [
      'introduce',
      'inspect',
      'expand',
      'expand',
      'expand',
      'revise',
      'introduce',
      'expand',
      'expand',
      'inspect',
      'introduce',
      'expand',
      'compare',
      'return',
      'return',
    ],
  )
  const bill = shots[0].owner,
    card = shots[6].owner,
    idea = shots[10].owner
  assert.equal(new Set([bill, card, idea]).size, 3)
  assert.deepEqual(
    shots.map((s) => s.owner),
    [bill, bill, bill, bill, bill, bill, card, card, card, card, idea, idea, idea, card, bill],
  )
  assert.deepEqual(shots.slice(0, 6).map(values), [
    [],
    [],
    ['16'],
    ['16', '34'],
    ['16', '34', '26'],
    ['16', '33', '26'],
  ])
  assert.equal(shots[14].main, '76')
  assert.deepEqual(values(shots[14]), ['16', '33', '26'])
  assert.equal(shots[13].flip, 1)
  assert.deepEqual(values(shots[13]), ['底色', '线稿'])
  assert.deepEqual(values(shots[12]), ['采用双面印刷', '别忽略可读性'])
  for (const { shot, plan, world, graph } of frames) {
    assert.equal(plan.targetId, graph.activeId)
    assert.equal(plan.nextAt, null)
    assert.equal(world.activeId, shot.owner)
    assert.equal(world.byId.get(shot.id).label, shot.phrase)
    if (shot.id !== shot.owner) assert.equal(world.byId.get(shot.id).actorId, shot.owner)
    for (const wire of world.wires) assert.ok(world.byId.has(wire.from) && world.byId.has(wire.to))
  }
  const final = frames.at(-1).world
  assert.deepEqual(
    [bill, card, idea].map((id) => final.byId.get(id).performance.kind),
    ['receipt', 'print', 'idea'],
  )
  for (const shot of shots) assert.ok(final.byId.has(shot.id))
})

test('固定输入三次复演结果相同，变速改变到达时机，不能抢演下一句', () => {
  const tape = trace(talk)
  const reference = measure(tape)
  for (let run = 1; run < 3; run++) assert.deepEqual(measure(tape), reference)
  const quicker = project(trace(talk, 720))
  for (const [index, frame] of quicker.entries()) {
    const prefix = measure(trace(talk.slice(0, index + 1))).at(-1)
    assert.deepEqual(prefix, reference[index])
    assert.equal(frame.time, 720 * (index + 1))
    assert.equal(frame.plan.nextAt, null)
    assert.equal(frame.shot.owner, prefix.graph.activeId)
    assert.deepEqual(frame.graph.branches, prefix.graph.branches)
  }
})

test('拒绝未核实输入，撤回时立即清除已进画布的数值', () => {
  for (const restriction of [
    { partial: '第一笔是689元' },
    { private: true },
    { withdrawn: true },
    { speakerReview: 'change' },
    { draft: true },
  ]) {
    const frames = project(trace([talk[0], { final: '第一笔是689元。', ...restriction }, talk[6]]))
    for (const { graph, positioned, world } of frames)
      assert.doesNotMatch(JSON.stringify([graph, positioned, world.nodes]), /689/)
    assert.equal(frames.at(-1).shot.kind, 'print')
  }
  const [before, , visible, after, next] = project(
    trace([talk[0], talk[1], '第一笔二十七元。', '撤回上一句。', talk[6]]),
  )
  assert.deepEqual(values(before.shot), [])
  assert.deepEqual(values(visible.shot), ['27'])
  for (const { graph, positioned, world } of [after, next]) {
    assert.doesNotMatch(JSON.stringify([graph, positioned, world.nodes]), /二十七|"value":"27"/)
    assert.ok(!world.byId.has(visible.shot.id))
  }
  assert.equal(next.shot.kind, 'print')
})

test('未满三句就撤回，同一讲者的下一句另开组，后续动作跟随新主体', () => {
  for (const prior of [[talk[0]], [talk[0], '第一笔二十七元。']]) {
    for (const command of ['撤回上一句。', '我收回刚才的话。', '删掉上一句。', '请取消展示刚刚的内容！']) {
      const frames = project(trace([...prior, command, '再举个例子，比如说。', talk[6], talk[7]]))
      const previous = frames[prior.length - 1].shot
      const [removed, held, next, detail] = frames.slice(prior.length)
      for (const { graph, positioned, world } of [removed, held, next, detail]) {
        assert.doesNotMatch(
          JSON.stringify([graph, positioned, world.nodes]),
          /七十六|二十七|撤回|收回|删掉|取消展示/,
        )
        assert.ok(!world.byId.has(previous.id))
      }
      assert.equal(next.shot?.kind, 'print', command)
      assert.equal(next.shot.action, 'introduce')
      assert.equal(detail.shot.owner, next.shot.owner)
      assert.deepEqual(values(detail.shot), ['底色'])
    }
  }
})

test('只有明确的已定稿撤回指令才截断摘录，已有来源不丢失也不跨组', () => {
  const row = (text, patch = {}) => ({ text, recorded: true, speaker: '甲', ...patch })
  const { outline, sources } = appendExcerpt([], {}, row(talk[0]), 0)
  const saved = structuredClone({ outline, sources })
  for (const patch of [
    { partial: true },
    { final: false },
    { speakerReview: 'change' },
    { private: true },
    { draft: true },
    { withdrawn: true },
    { text: '撤回上一句的按钮在哪里？' },
  ]) {
    const held = appendExcerpt(outline, sources, row('撤回上一句。', patch), 1)
    const next = appendExcerpt(held.outline, held.sources, row(talk[1]), 2)
    assert.equal(next.outline.length, 1)
    assert.deepEqual(next.outline[0].pointSources, [0, 2])
  }
  const removed = appendExcerpt(outline, sources, row('撤回上一句。'), 1)
  assert.equal(removed.active, -1)
  assert.deepEqual(removed.sources, saved.sources)
  const next = appendExcerpt(removed.outline, removed.sources, row(talk[6]), 2)
  assert.deepEqual(
    next.outline.map((b) => b.pointSources),
    [[0], [2]],
  )
  assert.deepEqual(
    next.outline.map((b) => next.sources[b.label]),
    [[0], [2]],
  )
  assert.deepEqual({ outline, sources }, saved)
})

test('讲者和投影的布局一致，横竖屏聚焦、点选与全图均保留所有主体', () => {
  for (const { positioned, world } of project(trace(talk))) {
    const projection = layoutField(JSON.parse(JSON.stringify(positioned)))
    assert.deepEqual(
      projection.nodes.map(({ id, x, y, w, h }) => [id, x, y, w, h]),
      world.nodes.map(({ id, x, y, w, h }) => [id, x, y, w, h]),
    )
    const actors = projection.nodes.filter((n) => n.performance)
    for (const actor of actors) {
      assert.deepEqual(actor.performance, world.byId.get(actor.id).performance)
      assert.equal(actor.visual, 'performance')
      for (const other of projection.nodes) {
        if (other.id === actor.id) continue
        assert.ok(
          Math.abs(actor.x - other.x) >= (actor.w + other.w) / 2 ||
            Math.abs(actor.y - other.y) >= (actor.h + other.h) / 2,
          actor.id + ' overlaps ' + other.id,
        )
      }
    }
    for (const [w, h] of [
      [1920, 1080],
      [1024, 768],
      [390, 844],
      [320, 640],
    ]) {
      const camera = resolveFieldView(projection, null, w, h)
      assert.ok(insideFrame(projection.byId.get(projection.activeId), camera, w, h))
      const full = resolveFieldView(projection, { fit: true }, w, h)
      for (const actor of actors) {
        const selected = resolveFieldView(projection, { focusId: actor.id }, w, h)
        assert.ok(insideFrame(actor, selected, w, h, 1))
        assert.ok(insideFrame(actor, full, w, h, 1))
      }
    }
  }
})

// Exercise the controller's view stack and animated transitions using a
// monotonic frame clock. This checks camera state, not DOM or raster output.
test('连续 20 次全图往返，回到同一主体且动作内容保持不变', (t) => {
  let now = 0,
    serial = 0
  const pending = new Map()
  t.mock.method(performance, 'now', () => now)
  const globals = {
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    requestAnimationFrame: (fn) => {
      pending.set(++serial, fn)
      return serial
    },
    cancelAnimationFrame: (id) => pending.delete(id),
    matchMedia: () => ({ matches: false }),
  }
  for (const [key, value] of Object.entries(globals)) {
    const old = globalThis[key]
    globalThis[key] = value
    t.after(() => {
      if (old === undefined) delete globalThis[key]
      else globalThis[key] = old
    })
  }
  function settle() {
    const until = now + 2500
    while (pending.size) {
      now += 16
      assert.ok(now <= until)
      for (const [id, callback] of [...pending]) if (pending.delete(id)) callback(now)
    }
  }
  const { world } = project(trace(talk)).at(-1)
  const actors = world.nodes.filter((n) => n.performance)
  const snapshot = JSON.stringify(actors)
  for (const [w, h] of [
    [1920, 1080],
    [390, 844],
  ]) {
    const root = { clientWidth: w, clientHeight: h, style: {}, removeEventListener() {} }
    const layer = { style: { setProperty() {} }, dataset: {}, querySelectorAll: () => [] }
    const camera = fieldController(root, layer, {}, { onChange() {} })
    try {
      camera.update(world, null, true)
      for (let round = 0; round < 10; round++) {
        const actor = actors[round % actors.length]
        camera.focus(actor.id)
        settle()
        const close = { ...camera.current.view }
        camera.fit()
        assert.ok(pending.size > 0)
        settle()
        assert.equal(camera.current.reading, 'overview')
        assert.ok(camera.current.view.k < close.k)
        assert.ok(world.nodes.every((n) => insideFrame(n, camera.current.view, w, h, 1)))
        assert.ok(camera.back())
        settle()
        assert.equal(camera.current.mode.focusId, actor.id)
        assert.deepEqual(camera.current.view, close)
        assert.equal(camera.current.world.byId.get(actor.id), actor)
        assert.equal(JSON.stringify(actors), snapshot)
      }
    } finally {
      camera.destroy()
    }
  }
})
