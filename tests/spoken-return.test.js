import assert from 'node:assert/strict'
import test from 'node:test'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { planField } from '../src/engine/plan.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { fieldController, insideFrame } from '../src/fieldCamera.js'
import { captionChannel } from '../src/fieldVoice.js'
import { followSpokenReturns, spokenDestination, spokenView } from '../src/spokenReturn.js'
import { bookFair, voiceRehearsal } from '../src/voiceRehearsal.js'

function exhibition() {
  const tape = createShadow('book')
  let projection, plan, graph
  const worlds = []
  for (let step = 1; step <= 6; step++) {
    const file = { id: 'book', ...bookFair(step) }
    tape.sync(file.records)
    projection = projectStage(file, tape, {}, projection)
    plan = planField(projection.graph, plan, null, {}, 6000 * step)
    if (plan.nextAt) plan = planField(projection.graph, plan, null, {}, plan.nextAt)
    graph = stabilizeField(plan.graph, graph)
    worlds[step] = layoutField(graph)
  }
  return worlds
}

test('预焦仅匹配明确回访且唯一的公开名称，歧义、否定、普通提及、未发布内容不移动', () => {
  const worlds = exhibition()
  const world = worlds[5]
  assert.equal(world.engineVersion, 2)
  assert.equal(spokenDestination(world, '再说说甲馆').label, '甲馆总容量 300 人')
  assert.equal(spokenDestination(world, '好，接下来我们回到场馆选择。').label, '场馆选择')
  for (const phrase of [
    '甲馆总容量 300 人',
    '再说说甲',
    '再说说甲管',
    '有人说回到甲馆。',
    '不要再说说甲馆',
    '再说说甲馆和乙馆',
    '再说说甲馆附近',
    '再说说甲馆？',
    '再说说甲馆。不对，刚才说错了',
    '回到可用座位',
    '回到乙馆',
  ])
    assert.equal(spokenDestination(world, phrase), null, phrase)
  assert.equal(spokenDestination(worlds[2], '再说说甲馆'), null)
  assert.equal(spokenDestination(worlds[6], '再说说甲馆'), null)
})

function screens(t) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] })
  const worlds = exhibition()
  let world = worlds[5]
  const remote = captionChannel()
  const voice = captionChannel((event) => remote.receive(event))
  voice.configure('book', true)
  voice.connect(true)
  const views = [[], []]
  const followers = [voice, remote].map((channel, i) =>
    followSpokenReturns(channel, (cue) => {
      views[i].push(spokenView(world, cue))
    }),
  )
  t.after(() => followers.forEach((listener) => listener.destroy()))
  function update(next) {
    if (next) world = next
    followers.forEach((listener) => listener.update(next))
  }
  update(world)
  return { voice, views, worlds, update }
}

test('书展讲者与独立大屏在实时字幕阶段只回访旧卡，定稿后交还新卡，画布内容未被修改', (t) => {
  const { worlds, update, views, voice } = screens(t)
  const world = worlds[5]
  const snapshot = structuredClone(world)
  const token = {}
  let at = 33000,
    previous
  for (const event of voiceRehearsal('book').timeline.filter((e) => e.item?.id === 5)) {
    t.mock.timers.tick(event.at - at)
    at = event.at
    const text = event.item.partial || event.item.final
    voice.text(text, !!event.item.final, token, previous)
    previous = text
    if (text === '再说说甲馆。') {
      for (const [preview] of views) {
        assert.equal(preview.byId.get(preview.activeId).label, '甲馆总容量 300 人')
        assert.equal(preview.nodes, world.nodes)
        assert.equal(preview.previewFrom, world.activeId)
        assert.ok(!preview.nodes.some((n) => n.label.includes('260')))
      }
    }
  }
  assert.deepEqual(structuredClone(world), snapshot)
  assert.deepEqual(
    views.map((v) => v.length),
    [1, 1],
  )
  t.mock.timers.tick(470)
  update({ ...worlds[6], activeId: world.activeId })
  assert.deepEqual(
    views.map((v) => v.length),
    [1, 1],
  )
  update(worlds[6])
  for (const [, next] of views) {
    assert.equal(next, worlds[6])
    assert.equal(next.byId.get(next.activeId).label, '甲馆可用座位 260 个')
  }
})

test('识别改口、手动取景、清屏、关闭、超时或撤回立即退回原图，重回跟随不复活旧指令', (t) => {
  const { worlds, update, views, voice } = screens(t)
  const original = worlds[5]
  let count = 0
  for (const reason of ['修正', '手动', '清屏', '关闭', '超时', '撤回']) {
    const token = {}
    voice.text('再说说甲馆', false, token)
    t.mock.timers.tick(259)
    assert.equal(views[0].length, count)
    t.mock.timers.tick(1)
    assert.ok(views[0].at(-1).previewFocus)
    if (reason === '修正') voice.text('刚才说错了。', true, token)
    if (reason === '手动') update(null)
    if (reason === '清屏') voice.clear()
    if (reason === '关闭') voice.configure('book', false)
    if (reason === '超时') t.mock.timers.tick(4200)
    if (reason === '撤回') update(worlds[2])
    update(original)
    voice.configure('book', true)
    if (reason !== '超时') voice.text('再说说甲馆。', false, token)
    count += 2
    for (const screen of views) {
      assert.equal(screen.length, count, reason)
      assert.equal(screen.at(-1).previewFocus, undefined)
    }
  }
  voice.text('再说说甲馆。', true, {})
  const quick = {}
  voice.text('再说说甲馆', false, quick)
  voice.text('再说说甲馆。', true, quick)
  t.mock.timers.tick(300)
  assert.equal(views[0].length, count)
})

test('预焦实际改变镜头，字幕得到目标与画面，预焦不触发正式落位回调', (t) => {
  let api
  t.after(() => api?.destroy())
  const frames = new Set()
  for (const [key, value] of Object.entries({
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    requestAnimationFrame: (fn) => (frames.add(fn), fn),
    cancelAnimationFrame: (fn) => frames.delete(fn),
    matchMedia: () => ({ matches: false }),
  })) {
    const old = globalThis[key]
    globalThis[key] = value
    t.after(() => (old === undefined ? delete globalThis[key] : (globalThis[key] = old)))
  }
  const root = { clientWidth: 1280, clientHeight: 720, style: {}, removeEventListener() {} }
  const layer = { style: { setProperty() {} }, dataset: {}, querySelectorAll: () => [] }
  const painted = []
  api = fieldController(
    root,
    layer,
    {},
    {
      interactive: false,
      onCamera: (info) => painted.push(info),
      onSettled: () => assert.fail(),
    },
  )
  const world = exhibition()[5]
  const target = spokenDestination(world, '再说说甲馆。')
  api.update(world, null, false)
  const preview = spokenView(world, { ...target, from: world.activeId, revision: world.revision })
  api.update(preview, null, true)
  assert.equal(painted.at(-1).settled, false)
  for (const cb of [...frames]) {
    frames.delete(cb)
    cb(performance.now() + 2200)
  }
  const info = painted.at(-1)
  assert.equal(info.focusId, target.id)
  assert.equal(info.world.activeId, target.id)
  assert.equal(info.settled, true)
  assert.equal(info.mode, null)
  assert.notDeepEqual(info.view, painted[0].view)
  assert.ok(insideFrame(world.byId.get(target.id), info.view, info.width, info.height))
  assert.equal(frames.size, 0)
})
