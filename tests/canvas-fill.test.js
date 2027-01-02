import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { createFillQueue, fillPlan, fillAccess, decidePhoto, photoOptions } from '../src/engine/canvasFill.js'
import { rememberComparison, reviewCue } from '../src/photoComparison.js'
import { stageView } from '../src/editorial.js'
import { canvasData } from '../src/sessions.js'
import { planField } from '../src/engine/plan.js'
import { missingImageCredit } from '../src/publicMap.js'

const data = 'data:image/jpeg;base64,AA=='
const event = '我们在书店举办读书会'
const bridge = '现在请看旧金山金门大桥'
const grant = { provider: 'gemini', status: { gemini: true, deepseek: true } }
const access = fillAccess({ grant, limit: 2, photos: true })
const real = {
  src: data,
  credit: 'Commons · Example',
  license: 'Public domain',
  source: 'https://commons.wikimedia.org/wiki/File:Bridge.jpg',
}
function harness(lines, extra = {}, opts = {}) {
  let cooling = false
  let session = {
    id: 'talk',
    title: '主题',
    writer: 'excerpt',
    autoArt: false,
    photos: {},
    theme: 'ink',
    ...access,
    ...extra,
  }
  const adapter = createShadow('talk')
  let projection,
    plan,
    hidden = false,
    paused = false
  const calls = [],
    pending = []
  const request = (input) =>
    new Promise((resolve) => {
      calls.push(input)
      pending.push(resolve)
    })
  const queue = createFillQueue({
    read: () => ({ items: plan.queue, session, paused, theme: session.theme, update, fresh: () => true }),
    draw: (p, s) => request(p),
    search: ({ term }) => request({ term }),
    settle: 1,
    timeout: 5000,
    ...opts,
  })
  function update(changes) {
    session = { ...session, ...changes }
    adapter.sync(session.records)
    projection = projectStage(stageView(session), adapter, { theme: session.theme }, projection)
    plan = fillPlan({
      graph: projection.graph,
      session,
      projection,
      rows: adapter.rows,
      theme: session.theme,
      hidden,
      allowDraw: true,
      allowPhoto: !cooling,
      canReview: true,
    })
  }
  function write(lines) {
    const records = lines.map((text, i) =>
      typeof text === 'object' ? text : session.records?.[i]?.text === text ? session.records[i] : { text },
    )
    const outline = records.map((r, i) => ({ topicId: 't' + i, label: '章节' + i, points: [r.text] }))
    update({ records, outline, sources: Object.fromEntries(outline.map((b, i) => [b.label, [i]])) })
  }
  write(lines)
  return {
    queue,
    calls,
    pending,
    write,
    update,
    plan: () => plan,
    session: () => session,
    rows: () => plan.graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items)),
    cool() {
      cooling = true
      update({})
    },
    hide() {
      hidden = true
      update({})
    },
    pause() {
      paused = true
      update({})
    },
  }
}

// Studio updates its live session before the next layout effect publishes
// a matching plan. Both service timers can expire inside that gap.
function stagedFill(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let committed
  const lines = ['现在请看青苔灯塔', '温室里的幼苗已经发芽', '我们打开温室的窗户']
    .map(text => ({ text, recorded: true }))
  const h = harness(
    lines,
    fillAccess({ grant, limit: 1, photos: true, photoLimit: 1, photoMode: 'auto' }),
    { settle: 1800, read: () => committed },
  )
  t.after(() => h.queue.close())
  function commit(paused = false) {
    const session = h.session()
    committed = {
      session, theme: session.theme, items: h.plan().queue, paused,
      fresh: () => session === h.session(), update: h.update,
    }
    h.queue.sync()
  }
  commit()
  return { ...h, lines, commit, tick: ms => t.mock.timers.tick(ms) }
}

test('原位补图 · 同时到期时一路扣次不让另一路重新等待', t => {
  const h = stagedFill(t)
  h.tick(1799)
  assert.equal(h.calls.length, 0)
  h.tick(1)
  assert.deepEqual(h.calls, [{ term: '青苔灯塔' }])
  assert.equal(h.session().artJobs, undefined)
  h.commit()
  h.commit()
  assert.equal(h.calls.length, 1)
  h.tick(1)
  assert.equal(h.calls[1]?.title, '温室')
  h.commit()
  h.tick(2000)
  assert.equal(h.calls.length, 2)
  assert.deepEqual([h.session().photoJobs.length, h.session().artJobs.length], [1, 1])
})

test('原位补图 · 新发言抢先更新时等提交再核对原图', t => {
  const h = stagedFill(t)
  h.tick(1799)
  h.write([...h.lines, { text: '接下来清点工具', recorded: true }])
  h.tick(1)
  assert.equal(h.calls.length, 0)
  h.update({ photos: { 章节0: { src: data } } })
  h.commit()
  h.tick(1)
  assert.deepEqual(h.calls.map(p => p.title), ['温室'])
  assert.equal(h.rows()[0].image, data)
  h.commit()
  h.tick(2000)
  assert.equal(h.calls.length, 1)
  assert.equal(h.session().photoJobs, undefined)
})

test('原位补图 · 暂停取消已等满的请求，恢复后撤权仍拦住待发请求', t => {
  const h = stagedFill(t)
  h.tick(1799)
  h.update({ elapsed: 2 })
  h.tick(1)
  h.commit(true)
  h.commit()
  h.tick(1799)
  assert.equal(h.calls.length, 0)
  h.update({ elapsed: 4 })
  h.tick(1)
  h.commit()
  h.update(fillAccess(null))
  h.commit()
  h.tick(2000)
  assert.equal(h.calls.length, 0)
})

test('原位补图 · 已翻页仍回原节点，两条通道独立，只有短句出站', async (t) => {
  const h = harness([event, bridge])
  t.after(() => h.queue.close())
  const first = h.rows().map((p) => p.id)
  assert.deepEqual(
    h.rows().map((p) => p.artSlot?.state),
    ['pending', 'pending'],
  )
  h.queue.sync()
  await wait(20)
  assert.deepEqual(h.calls, [
    { provider: 'gemini', automatic: true, theme: 'ink', placement: 'point', title: event },
    { term: '旧金山金门大桥' },
  ])
  assert.equal(h.session().photoJobs.length, 1)
  assert.equal(h.session().artJobs.length, 1)
  h.write([event, bridge, '讨论交通安排'])
  h.queue.sync()
  const previous = planField(h.plan().graph)
  h.pending[1](real)
  await wait(1)
  h.queue.sync()
  h.pending[0](data)
  await wait(1)
  h.queue.sync()
  const final = planField(h.plan().graph, previous)
  assert.equal(final.targetId, previous.targetId)
  assert.equal(final.action, 'hold')
  for (const id of first) {
    const p = h.rows().find((p) => p.id === id)
    assert.equal(p.artSlot.state, 'ready')
    assert.equal(p.image, data)
  }
  assert.equal(h.rows().find((p) => p.id === first[1]).artSlot.credit, real.credit)
  assert.equal(h.rows().find((p) => p.id === first[0]).generatedBy, 'gemini')
  assert.equal(h.calls.length, 2)
  assert.doesNotMatch(
    JSON.stringify(final.graph),
    /artGrant|canvasFill|photoJobs|sourceId|File:Bridge|artLimit/,
  )
  const restored = canvasData(h.session())
  assert.equal(restored.canvasFill, undefined)
  assert.equal(restored.artGrant, undefined)
  assert.equal(restored.artLimit, undefined)
  assert.equal(restored.photoJobs[0]?.src, data)
  h.update({ ...fillAccess(null), ...restored })
  assert.equal(h.rows().filter((p) => p.image).length, 2)
  h.write([event, bridge, '讨论交通安排', '火山覆盖冰川'])
  h.queue.sync()
  assert.equal(h.plan().queue.length, 0)
})
test('原位补图 · 来源变更、停用、换图、锁定权限和撤回均拒绝旧结果', async (t) => {
  for (const mutate of [
    (h) => h.write(['我们改在公园集合']),
    (h) => h.write([{ text: event, private: true }]),
    (h) => h.write([{ text: event, withdrawn: true }]),
    (h) => h.write([{ text: event, allowUpload: false }]),
    (h) => h.update({ photos: { 章节0: null } }),
    (h) => h.update({ photos: { 章节0: { src: 'data:image/jpeg;base64,AQ==' } } }),
    (h) => h.update({ allowArt: false }),
    (h) => h.update(fillAccess(null)),
    (h) => h.update({ needsReview: true }),
    (h) => h.write([event, '请不要再补图']),
    (h) => h.hide(),
  ]) {
    const h = harness([event])
    t.after(() => h.queue.close())
    h.queue.sync()
    await wait(10)
    mutate(h)
    h.queue.sync()
    h.pending[0](data)
    await wait(1)
    assert.equal(
      h.rows().some((p) => p.image === data),
      false,
      mutate.toString(),
    )
    assert.ok(!h.session().artJobs[0].src)
  }
})
test('原位补图 · 无权限、问题、隐私、拒绝配图和不可靠材料不占位', () => {
  for (const line of [
    '我们下次去书店吗？',
    '不要在书店开会',
    '书店的原始截图',
    '这是内部的会议室',
    '不知道去哪个教室',
    '金门大桥的现场实测数据',
    { text: event, private: true },
    { text: event, recorded: true },
  ]) {
    const h = harness([line])
    assert.equal(h.plan().queue.length, 0, JSON.stringify(line))
  }
  assert.equal(harness([event, bridge], fillAccess(null)).plan().queue.length, 0)
  assert.deepEqual(
    harness([event, bridge], fillAccess({ photos: true }))
      .plan()
      .queue.map((x) => x.kind),
    ['photo'],
  )
  assert.deepEqual(
    harness([event, bridge], fillAccess({ grant, limit: 1 }))
      .plan()
      .queue.map((x) => x.kind),
    ['illustration'],
  )
  assert.equal(
    harness([
      { text: '读书会就在书店', recorded: true },
      { text: event, recorded: true },
    ]).plan().queue[0].brief,
    '书店',
  )
})
test('原位补图 · 一次失败仍计数，下一张继续，重开不自动付费', async (t) => {
  const h = harness([event, '风机沿海岸排开', '白鹭飞过湿地'], {}, { timeout: 25 })
  t.after(() => h.queue.close())
  assert.equal(h.plan().queue.length, 2)
  h.queue.sync()
  await wait(45)
  assert.equal(h.rows()[0].artSlot.state, 'empty')
  h.queue.sync()
  await wait(10)
  assert.equal(h.calls.length, 2)
  const saved = canvasData(h.session())
  assert.equal(
    saved.artJobs.some((j) => j.pending),
    false,
  )
  h.pending[1](data)
  await wait(1)
  h.pending[0](data)
  await wait(1)
  h.queue.sync()
  assert.equal(h.rows()[0].image, undefined)
  assert.equal(h.rows()[1].artSlot.state, 'ready')
  assert.equal(h.plan().queue.length, 0)
})

const proposal = { ...real, candidate: true, title: 'Bridge.jpg', author: 'Example', visuallyChecked: true }

async function proposed(t, lines = [bridge], result = proposal) {
  const h = harness(lines)
  t.after(() => h.queue.close())
  h.queue.sync()
  await wait(10)
  const index = h.calls.findIndex(c => c.term)
  assert.ok(index >= 0)
  h.pending[index](result)
  await wait(1)
  const candidates = h.plan().candidates
  assert.equal(candidates.length, 1)
  assert.equal(candidates[0].term, '旧金山金门大桥')
  assert.equal(candidates[0].job.src, proposal.src)
  assert.equal(candidates[0].visuallyChecked, true)
  assert.ok(!('visuallyChecked' in candidates[0].job))
  return h
}

test('实景 · 候选仅留在讲者端，限流不丢已取回的图，确认后回原位并可重开', async t => {
  const h = await proposed(t)
  const before = h.rows()[0]
  const job = h.plan().candidates[0].job
  const stored = canvasData(h.session())
  assert.equal(stored.photoJobs.length, 1)
  assert.equal(before.image, undefined)
  assert.equal(h.plan().inserts.length, 0)
  for (const snapshot of [h.plan().graph, stored, planField(h.plan().graph).graph]) {
    assert.doesNotMatch(JSON.stringify(snapshot), /base64|File:Bridge|Bridge.jpg|Commons|photoScope|candidate|Example/u)
  }
  h.cool()
  h.queue.sync()
  assert.equal(h.plan().candidates[0].job, job)
  h.update(decidePhoto(h.session(), h.plan(), job, true))
  assert.equal(h.plan().candidates.length, 0)
  assert.equal(h.rows()[0].id, before.id)
  assert.equal(h.rows()[0].image, data)
  assert.equal(h.rows()[0].artSlot.credit, real.credit)
  assert.equal(h.plan().inserts[0].source, real.source)
  assert.equal(decidePhoto(h.session(), h.plan(), job, true), null)
  const restore = canvasData(h.session())
  assert.equal(restore.photoJobs[0].source, real.source)
  assert.equal(restore.photoJobs[0].src, real.src)
  assert.ok(!('photoScope' in restore.photoJobs[0]))
  assert.ok(!('candidate' in restore.photoJobs[0]))
  h.update({ ...fillAccess(null), ...restore })
  assert.equal(h.rows()[0].image, data)
  assert.equal(h.calls.length, 1)
})

test('实景 · 已采用的旧图重新核对署名，不能用泛称替代授权出处', async t => {
  const h = await proposed(t)
  const job = h.plan().candidates[0].job
  h.update(decidePhoto(h.session(), h.plan(), job, true))
  const saved = canvasData(h.session())
  const prior = saved.photoJobs[0]
  assert.equal(missingImageCredit(saved), false)
  for (const patch of [
    { source: undefined }, { source: prior.source + '?temporary=private' },
    { license: '' }, { credit: '家庭内部资料' }, { author: '私密材料' },
  ]) {
    h.update({ ...fillAccess(null), photoJobs: [{ ...prior, ...patch }] })
    assert.equal(missingImageCredit(h.session()), true)
    assert.equal(h.rows()[0].image, undefined)
    assert.equal(h.plan().inserts.length, 0)
    assert.equal(h.plan().queue.length, 0)
    assert.doesNotMatch(JSON.stringify(h.plan().graph), /base64|private|Example/u)
  }
  h.update({ photoJobs: [prior] })
  assert.equal(h.rows()[0].artSlot.credit, real.credit)
  assert.equal(h.rows()[0].image, real.src)
})

test('实景 · 忽略或重开未决定的候选只保留次数，示意图仍独立工作', async t => {
  for (const ignore of [false, true]) {
    const h = await proposed(t, [event, bridge])
    const job = h.plan().candidates[0].job
    if (ignore) h.update(decidePhoto(h.session(), h.plan(), job, false))
    else h.update({ photoJobs: canvasData(h.session()).photoJobs })
    h.pending[0](data)
    await wait(2)
    h.queue.sync()
    await wait(10)
    assert.equal(h.plan().candidates.length, 0)
    assert.equal(h.session().photoJobs.length, 1)
    assert.doesNotMatch(JSON.stringify(h.session().photoJobs), /base64|Commons|candidate|Example/u)
    assert.equal(h.rows()[0].image, data)
    assert.equal(h.rows()[1].image, undefined)
    assert.equal(h.calls.length, 2)
  }
})

test('载入其他资料后，重新授权同一服务也不能接收原场实景和生图的迟到结果', async t => {
  for (const refreshBeforeQueue of [true, false]) {
    const h = harness([event, bridge])
    t.after(() => h.queue.close())
    h.queue.sync()
    await wait(10)
    assert.equal(h.calls.length, 2)
    const before = h.session()
    h.update(fillAccess(null))
    if (!refreshBeforeQueue) h.queue.sync()
    h.update(fillAccess({ photos: true, grant, limit: 2 }))
    assert.notEqual(h.session().canvasFill, before.canvasFill)
    h.queue.sync()
    h.calls.forEach((request, i) => h.pending[i](request.term ? proposal : data))
    await wait(3)
    h.queue.sync()
    await wait(10)
    assert.equal(h.calls.length, 2)
    assert.equal(h.plan().candidates.length, 0)
    assert.ok(h.rows().every(row => !row.image))
    for (const lane of ['artJobs', 'photoJobs']) {
      const jobs = h.session()[lane]
      assert.equal(jobs.length, 1)
      assert.equal(jobs[0].pending, false)
      assert.equal(jobs[0].key, before[lane][0].key)
      assert.equal(jobs[0].src, undefined)
    }
  }
})

test('实景 · 旧预览不能覆盖撤回、换原件、同名新场、纠正、换授权和暂停展示', async t => {
  for (const change of [
    h => h.update(fillAccess(null)),
    h => h.update(fillAccess({ photos: true })),
    h => h.update({ id: 'other' }),
    h => h.update({ photos: { 章节0: null } }),
    h => h.update({ photos: { 章节0: { src: 'data:image/jpeg;base64,AQ==' } } }),
    h => h.update({ needsReview: true }),
    h => h.write([{ text: bridge, private: true }]),
    h => h.write([{ text: bridge, withdrawn: true }]),
    h => h.write([bridge, '说错了，先别展示']),
    h => h.write(['我们到书店集合']),
    h => h.hide(),
  ]) {
    const h = await proposed(t)
    const job = h.plan().candidates[0].job
    const oldPlan = h.plan()
    change(h)
    assert.equal(h.plan().candidates.length, 0, change.toString())
    assert.equal(decidePhoto(h.session(), h.plan(), job, true), null, change.toString())
    assert.equal(decidePhoto(h.session(), oldPlan, job, true), null, change.toString())
    assert.ok(h.rows().every(row => row.image !== proposal.src))
  }
})

test('实景 · 超时回复和被取消的旧请求永不回填，不重试同一对象', async t => {
  for (const cancel of [false, true]) {
    const h = harness([bridge], {}, { timeout: 28 })
    t.after(() => h.queue.close())
    h.queue.sync()
    await wait(10)
    if (cancel) {
      h.update(fillAccess(null))
      h.queue.sync()
      h.update(fillAccess({ photos: true }))
    }
    await wait(36)
    h.pending[0](proposal)
    await wait(2)
    h.queue.sync()
    await wait(12)
    assert.equal(h.calls.length, 1)
    assert.equal(h.session().photoJobs.length, 1)
    assert.equal(h.session().photoJobs[0].pending, false)
    assert.equal(h.plan().candidates.length, 0)
    assert.equal(h.rows()[0].image, undefined)
  }
})

test('实景检索只依据原话的公开主语，摘要截短不能抹去原句的不同含义', t => {
  const term = '晨光海港大桥'
  const inspect = text => {
    const h = harness([text])
    t.after(() => h.queue.close())
    h.update({ outline: [{ ...h.session().outline[0], points: [term] }] })
    return h.plan().queue.map(x => x.brief)
  }
  for (const text of [
    '他说请看晨光海港大桥', '下次看晨光海港大桥', '晨光海港大桥的入口标牌',
    '这是同名的晨光海港大桥', '晨光海港大桥的建筑模型', '只看晨光海港大桥的旧版资料',
    '倘若能看到晨光海港大桥', '据称是晨光海港大桥', '暂缓公布晨光海港大桥',
    '假使天气好，晨光海港大桥', '仅当许可齐备才可以展示晨光海港大桥',
    '晨光海港大桥位于尚未确认的区域',
  ]) assert.deepEqual(inspect(text), [], text)
  for (const text of [term, '现在请看晨光海港大桥', '晨光海港大桥横跨蓝色海湾'])
    assert.deepEqual(inspect(text), [term], text)
})

test('默认不限次 · 同场越过第 3 次生图和第 6 次搜图，存档保留全部已确认图', async t => {
  const { unlimited } = await import('../src/imageLimits.js')
  const scenes = [event, '风机沿海岸排开', '白鹭飞过湿地', '列车穿过隧道', '热气球缓缓升空', '樱花在春天绽放']
  const places = ['金门大桥', '埃菲尔铁塔', '伦敦塔桥', '帝国大厦', '巴黎圣母大教堂', '哈勃空间望远镜', '黄石国家公园', '悉尼歌剧院']
  const requests = []
  const h = harness([...scenes, ...places], fillAccess({ photos: true, grant, limit: unlimited }), {
    draw: async ({ title }) => { requests.push(title); return data },
    search: async ({ term, photoLimit }) => { requests.push([term, photoLimit]); return proposal },
  })
  t.after(() => h.queue.close())
  for (let i = 0; i < 15 && h.plan().queue.length; i++) {
    h.queue.sync()
    await wait(10)
  }
  assert.deepEqual(requests.filter(Array.isArray), places.map(term => [term, unlimited]))
  assert.deepEqual(requests.filter(item => typeof item === 'string'), scenes)
  assert.equal(h.plan().candidates.length, places.length)
  assert.equal(h.rows().filter(p => p.image).length, scenes.length)
  for (const { job } of [...h.plan().candidates]) h.update(decidePhoto(h.session(), h.plan(), job, true))
  const saved = canvasData(h.session())
  assert.equal(saved.photoJobs.filter(j => j.src).length, places.length)
  assert.equal(saved.artJobs.filter(j => j.src).length, scenes.length)
  assert.equal(saved.canvasFill, undefined)
  assert.equal(saved.artLimit, undefined)
  h.update({ ...saved, ...fillAccess(null) })
  assert.equal(h.rows().filter(p => p.image).length, places.length + scenes.length)
  assert.equal(h.plan().queue.length, 0)
})

test('自定次数 · 两项单独到限，含手动请求和失败，上调后只补新对象', async t => {
  const { manualImageAttempt } = await import('../src/engine/canvasFill.js')
  const { unlimited } = await import('../src/imageLimits.js')
  const attempts = []
  const h = harness([event, '列车穿过隧道', bridge, '埃菲尔铁塔'], fillAccess({
    photos: true, photoLimit: 1, grant, limit: 2,
  }), {
    draw: async ({ title }) => { attempts.push(title); throw Error('offline') },
    search: async ({ term, photoLimit }) => { attempts.push([term, photoLimit]); return null },
  })
  t.after(() => h.queue.close())
  h.update(manualImageAttempt(h.session(), 'gemini', 'ink').patch)
  h.queue.sync()
  await wait(15)
  assert.deepEqual(attempts, [event, ['旧金山金门大桥', 1]])
  assert.equal(h.plan().queue.length, 0)
  for (const kind of ['photo', 'gemini']) assert.throws(() => manualImageAttempt(h.session(), kind, 'ink'), /上限/)
  h.update(fillAccess({ photos: true, photoLimit: 17, grant, limit: 1 }))
  h.queue.sync()
  await wait(15)
  assert.deepEqual(attempts.at(-1), ['埃菲尔铁塔', 17])
  h.update(fillAccess({ photos: true, photoLimit: 1, grant, limit: unlimited }))
  h.queue.sync()
  await wait(15)
  assert.equal(attempts.at(-1), '列车穿过隧道')
  assert.equal(attempts.length, 4)
})

test('同一话题的示意图不会阻止查找另一处实景，相同物件不会重复请求', () => {
  const lines = ['风机沿海岸排开', '列车穿过隧道', bridge, '风机缓缓转动']
  const h = harness(lines, { autoArt: true })
  h.update({ outline: [{ topicId: 't0', label: '交通', points: lines }], sources: { 交通: [0, 1, 2, 3] } })
  const items = h.plan().queue
  assert.equal(items.filter(i => i.brief.includes('风机')).length, 1)
  assert.ok(items.some(i => i.kind === 'photo' && i.brief === '旧金山金门大桥'))
})

function comparison(overrides = {}, scores = [{ photo: 35, other: 20 }, { photo: 32, other: 24 }]) {
  const item = {
    title: 'Bridge-View.jpg', license: 'CC0', author: 'Second',
    source: real.source.replace('Bridge.', 'Bridge-View.'), description: 'View from the opposite shore',
  }
  return rememberComparison({ ...proposal }, [
    { src: data, item: { ...proposal, description: 'Detail of the bridge' } },
    { src: 'data:image/jpeg;base64,AQ==', item, ...overrides },
  ], scores, { index: 0, clear: true })
}

test('比较同一物件的候选时，未选图不入图、不落盘，署名随最终选择', async t => {
  const result = comparison()
  assert.doesNotMatch(JSON.stringify(result), /Bridge-View|Second/u)
  const h = await proposed(t, [bridge], result)
  const card = h.plan().candidates[0]
  const { other, otherCue, cue } = photoOptions(card)
  assert.equal(cue, 'detail')
  assert.equal(otherCue, 'nearby')
  assert.ok(Object.isFrozen(other))
  assert.equal(photoOptions({ ...card }), undefined)
  for (const obj of [h.session(), h.plan(), canvasData(h.session())])
    assert.doesNotMatch(JSON.stringify(obj), /Bridge-View|Second|AQ==/u)
  for (const forged of [null, { ...other }, { ...card.job }, { src: other.src }, 1])
    assert.equal(decidePhoto(h.session(), h.plan(), card.job, true, forged), null)
  h.cool()
  assert.equal(photoOptions(h.plan().candidates[0]).other, other)
  const before = h.rows()[0].id
  h.update(decidePhoto(h.session(), h.plan(), card.job, true, other))
  assert.equal(h.rows()[0].id, before)
  assert.equal(h.rows()[0].image, other.src)
  assert.equal(h.rows()[0].artSlot.credit, other.credit)
  const saved = canvasData(h.session())
  assert.equal(saved.photoJobs[0].source, other.source)
  assert.equal(saved.photoJobs[0].license, 'CC0')
  assert.doesNotMatch(JSON.stringify(saved), /AA==|Bridge\.jpg|Example/u)
  h.update({ ...fillAccess(null), ...saved })
  assert.equal(h.rows()[0].image, other.src)
  assert.equal(h.calls.length, 1)
})

test('实景对照不能在同文切场、隐藏或撤回后使用，忽略时只保留一次扣量', async t => {
  const h = await proposed(t, [bridge], comparison())
  const card = h.plan().candidates[0]
  const { other } = photoOptions(card)
  const second = await proposed(t, [bridge], comparison())
  const alt = second.plan().candidates[0]
  assert.equal(decidePhoto(second.session(), second.plan(), alt.job, true, other), null)
  second.update(decidePhoto(second.session(), second.plan(), alt.job, false))
  assert.equal(second.session().photoJobs.length, 1)
  assert.doesNotMatch(JSON.stringify(second.session()), /base64|Bridge-View|Second/u)
  const plan = h.plan()
  h.hide()
  assert.equal(decidePhoto(h.session(), h.plan(), card.job, true, other), null)
  h.update({ ...fillAccess(null) })
  assert.equal(decidePhoto(h.session(), plan, card.job, true, other), null)
  assert.equal(h.plan().candidates.length, 0)
  const modified = await proposed(t, [bridge], comparison())
  const current = modified.plan().candidates[0]
  current.job.author = 'Changed'
  assert.equal(decidePhoto(modified.session(), modified.plan(), current.job, true, photoOptions(current).other), null)
})

test('不提供同图、超额、证据不全、低分或许可不明的备选，不将说明提示作为放图依据', async t => {
  for (const [patch, scores] of [
    [{ src: data }], [{ src: 'blob:temporary' }], [{ src: 'data:image/jpeg;base64,' + 'A'.repeat(2 ** 21) }],
    [{ item: proposal }], [{ item: { ...proposal, source: real.source + '?wrong' } }],
    [{ item: { ...proposal, license: 'unknown', source: real.source.replace('Bridge.', 'B.') } }],
    [{}, null], [{}, []], [{}, [{ photo: 32, other: 26 }, { photo: NaN, other: 1 }]],
    [{}, [{ photo: 32, other: 26 }, { photo: 21, other: 18 }]],
  ]) {
    const h = await proposed(t, [bridge], comparison(patch, scores))
    const card = h.plan().candidates[0]
    assert.equal(photoOptions(card).other, undefined)
    assert.equal(decidePhoto(h.session(), h.plan(), card.job, true, null), null)
  }
  assert.equal(reviewCue({ title: '远处的风景' }), 'distance')
  assert.equal(reviewCue({ title: '公园' }), '')
})

test('同题备选只供人工核对，正分较高但分差很小仍不升级为已初筛', async t => {
  for (const [margin, visible] of [[-0.2, false], [0, false], [0.05, true], [1, true]]) {
    const result = comparison({}, [{ photo: 35, other: 28 }, { photo: 29, other: 29 - margin }])
    const h = await proposed(t, [bridge], result)
    const options = photoOptions(h.plan().candidates[0])
    assert.equal(!!options.other, visible)
    if (visible) assert.equal(options.otherChecked, margin >= 1)
    assert.equal(h.rows()[0].image, undefined)
    assert.equal(h.plan().inserts.length, 0)
  }
})

test('自动贴图仍为实名实景和示意预留位置，指定的原图、权限和撤销决定优先', async (t) => {
  const lines = ['现在请看哈勃空间望远镜', '我们在书店举办读书会']
  const config = { autoArt: true, speech: 'whisper', motionSession: true }
  const original = harness(lines, { ...config, canvasFill: null })
  t.after(() => original.queue.close())
  const stock = original.rows()
  assert.ok(stock[0].autoPhoto && stock[0].image)
  const h = harness(lines, config)
  t.after(() => h.queue.close())
  assert.deepEqual(h.rows().map(p => p.artSlot?.kind), ['photo', 'illustration'])
  assert.ok(h.rows().every(p => !p.image && !p.autoPhoto))
  assert.deepEqual(h.rows().map(p => p.id), stock.map(p => p.id))
  h.queue.sync()
  await wait(30)
  assert.equal(h.calls[0].term, '哈勃空间望远镜')
  assert.equal(h.calls[1].provider, 'gemini')
  h.update({ photos: { 章节0: { src: stock[0].image } }, ...fillAccess(null) })
  h.queue.sync()
  h.pending[0](real)
  h.pending[1](data)
  await wait(40)
  assert.equal(h.rows()[0].image, stock[0].image)
  assert.ok(!h.rows().some(p => p.artSlot || p.image === data))
  const held = harness(lines, { ...config, photos: { 章节0: { src: stock[0].image }, 章节1: { src: data } } })
  t.after(() => held.queue.close())
  assert.deepEqual(held.rows().map(p => p.image), [stock[0].image, data])
  assert.equal(held.plan().queue.length, 0)
})

test('实景无结果时保留原有本机贴图和节点，不冒充实景，也不再发请求', async (t) => {
  const h = harness(['现在请看哈勃空间望远镜'], { autoArt: true, speech: 'whisper', motionSession: true })
  t.after(() => h.queue.close())
  const id = h.rows()[0].id
  assert.equal(h.rows()[0].artSlot.state, 'pending')
  h.queue.sync()
  await wait(20)
  h.pending[0](null)
  await wait(5)
  h.queue.sync()
  const p = h.rows()[0]
  assert.equal(p.id, id)
  assert.match(p.image, /^\/art\//)
  assert.equal(p.artSlot.state, 'fallback')
  assert.equal(p.artSlot.credit, '本机贴图')
  assert.equal(h.plan().inserts.length, 0)
  assert.equal(h.plan().queue.length, 0)
  assert.equal(h.calls.length, 1)
  h.update({ photos: { 章节0: null } })
  assert.ok(!h.rows()[0].image && !h.rows()[0].artSlot)
})

test('自动贴图预留时未确认候选不占画布，确认后原位上图，选择只留文字后不恢复贴图', async (t) => {
  for (const keep of [true, false]) {
    const h = harness(['现在请看哈勃空间望远镜'], { autoArt: true, speech: 'whisper', motionSession: true })
    t.after(() => h.queue.close())
    const first = h.rows()[0]
    assert.equal(first.artSlot.wrapAt, 4)
    h.queue.sync()
    await wait(20)
    h.pending[0](proposal)
    await wait(5)
    const job = h.plan().candidates[0].job
    assert.equal(h.rows()[0].image, undefined)
    assert.equal(h.plan().inserts.length, 0)
    assert.doesNotMatch(JSON.stringify(h.plan().graph), /base64|File:Bridge|Bridge.jpg|Commons|candidate|Example/u)
    h.update(decidePhoto(h.session(), h.plan(), job, keep))
    assert.equal(h.rows()[0].id, first.id)
    assert.equal(h.rows()[0].artSlot?.state, keep ? 'ready' : undefined)
    assert.equal(h.rows()[0].artSlot?.credit, keep ? real.credit : undefined)
    assert.equal(h.rows()[0].image, keep ? data : undefined)
    assert.equal(h.plan().inserts.length, Number(keep))
    if (!keep) {
      h.update({ ...fillAccess(null), photoJobs: canvasData(h.session()).photoJobs })
      assert.ok(!h.rows()[0].image && !h.rows()[0].artSlot)
      h.update({ photos: { 章节0: { src: data } } })
      assert.equal(h.rows()[0].image, data)
    }
  }
})
