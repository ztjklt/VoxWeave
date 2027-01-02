import test from 'node:test'
import assert from 'node:assert/strict'
import { confirmPosterBan, finalPosterRemoval } from '../src/engine/posterRemoval.js'
import { measuredPosterFinal, posterReading, reportLivePacket } from '../src/engine/posterTiming.js'
import { withdrawLastPoster } from '../src/posterVeto.js'
import { withholdScreen } from '../src/withdrawal.js'

const show = '请看泵房管路图。'
const lead = '右边驱动轴上负责排水的两只叶轮已经装好了。进水口附近的压力已经升至三十千帕。第二排管线末端的所有接头已经拧紧固定好了。'
const stop = '别展示这张图。'
const ban = lead + stop
const first = () => ({ id: 'intake', final: show, at: 0, to: 1 })
const last = () => ({ id: 'outlet', final: ban, private: true, at: 1.2, to: 14 })

test('逐句检查铺垫和明确近指，完整禁显仍只是一条私密定稿', () => {
  assert.ok(ban.length > 64)
  for (const line of [ban, lead + '请先不要再显示这一幅原图！', '横梁已经拼好了。别展示这张照片。']) {
    assert.equal(withholdScreen(line), true, line)
    assert.equal(confirmPosterBan(line), true, line)
    assert.equal(withdrawLastPoster(line), false)
    assert.equal(finalPosterRemoval(line), false)
  }
  for (const line of [
    stop, lead, lead + '别展示。', '这张图。', lead + '别展示。这张图。', lead + '别展示它。',
    lead + '别展示那张图。', lead + '别展示这张图吗？', lead + '别展示这张图的尺寸。',
    lead + '别展示这张图。还是保留吧。', lead + '别展示下一张图。', lead + '别展示这页。',
    '模仿动作已经练好了。' + stop, '台本已经备好了。' + stop, '录音已经剪好了。' + stop,
    '我在转述。轴承已经装好了。' + stop, '旁人说轴承已经装好了。' + stop,
    '假如轴承已经装好了。' + stop, '请看其他图。轴承已经装好了。' + stop,
    '这里是示范。' + stop, '一段无关的讨论。' + stop, '叶轮已经装好了。'.repeat(4) + stop,
    '漫长的铺垫'.repeat(8) + '叶轮已经装好了。' + stop, lead.repeat(3) + stop,
  ]) assert.equal(confirmPosterBan(line), false, line)
})

test('单讲选择必须在原图发言时已生效，原图和禁显原始回执要在同一连接上前进', () => {
  const permit = Object.freeze({}), link = { originMs: 0 }
  const source = first()
  let prior
  reportLivePacket(source, link, 1000, false, packet => {
    assert.equal(posterReading(packet), undefined)
    prior = posterReading(packet, permit)
  })
  const a = { beginMs: 6500, endMs: 7500 }, b = { beginMs: 7700, endMs: 20500 }
  const cue = last()
  const check = (connection, through, history = prior) => {
    let ok
    reportLivePacket(cue, connection, through, false, packet => {
      ok = measuredPosterFinal(packet, a, b, history)
      assert.equal(measuredPosterFinal({ ...packet }, a, b, history), false)
    })
    return ok
  }
  assert.equal(check(link, 14100), true)
  assert.equal(check({ ...link }, 14100), false)
  assert.equal(check(link, 13900), false)
  assert.equal(check(link, 17501), false)
  assert.equal(check(link, 14100, { ...prior, from: 1 }), false)
  assert.equal(check(link, 14100, { ...prior, through: 14100 }), false)
  assert.equal(measuredPosterFinal(cue, a, b, prior), false)
})

test('真实投影仅允许讲者当场手点一次，默认、断句、跨人和待核都不能借用', async () => {
  const { createShadow } = await import('../src/engine/adapters.js')
  const { appendExcerpt } = await import('../src/corrections.js')
  const { stageView } = await import('../src/editorial.js')
  const { projectStage } = await import('../src/engine/project.js')
  const { captureVeto, posterFragments, posterStopOffer, stopPresentedPoster, stopSpokenPoster } =
    await import('../src/engine/captureVeto.js')
  function render(options = {}) {
    const cards = [{ id: 'pump', title: '泵房管路图', src: 'data:image/png;base64,UQ==', visibility: 'auto' }]
    const row = { text: show, recorded: true, speaker: '' }
    const session = { ...appendExcerpt([], {}, row, 0), records: [row], id: 'pump', speech: 'aliyun',
      sceneMode: 'talk', writer: 'excerpt', autoArt: true, theme: 'ink',
      sessionMeta: { speakerMode: 'not-separated', speakers: [] } }
    const shadow = createShadow(session.id), observe = posterFragments()
    const project = (s, before) => projectStage(stageView(s), shadow, { presentationCards: cards }, before)
    const link = { originMs: 0 }, permit = options.off ? undefined : Object.freeze({})
    reportLivePacket(first(), link, 1000, false, item => observe(item, undefined, permit))
    shadow.sync(session.records, [], { begin: 0, end: 1 })
    const before = project(session)
    assert.deepEqual(before.posterSources, [cards[0].src])
    Object.assign(session, options.session)
    if (options.draft) reportLivePacket({ id: 'outlet', partial: options.draft, replace: true,
      audioSpan: { startMs: 1200, endMs: 2000 } }, link, 2100, false, item => observe(item, before, permit))
    if (options.boundary) observe({ vocabularyBoundary: true }, before, permit)
    const item = { ...last(), ...options.packet }
    const records = [row, { text: item.final, recorded: true, speaker: '', private: true, ...options.cue }]
    shadow.sync(records, [], { begin: item.at, end: item.to })
    const args = [session, records, shadow, before, cards, item, options.start || 0]
    let ticket
    reportLivePacket(item, options.reopen ? { ...link } : link, 14100, false, packet => {
      observe(packet, before, options.rearm ? {} : permit)
      assert.equal(captureVeto(...args), undefined)
      ticket = posterStopOffer(...args, { projection: before, graph: before.graph })
    })
    if (!ticket) return
    const current = { ...session, records }, after = project(current, before)
    assert.deepEqual(after.posterSources, [cards[0].src])
    assert.ok(!JSON.stringify(after.graph).includes(item.final))
    const status = [ticket, current, shadow, after, cards, after.graph]
    assert.equal(stopSpokenPoster(permit, ...status), undefined)
    assert.equal(stopPresentedPoster(ticket, { ...current, accountPause: true }, ...status.slice(2)), undefined)
    const posterHolds = stopPresentedPoster(...status)
    assert.equal(stopPresentedPoster(...status), undefined)
    assert.deepEqual(project({ ...current, posterHolds }, after).posterSources, [])
    return posterHolds
  }
  assert.deepEqual(render(), [['pump', 1]])
  assert.deepEqual(render({ draft: '右边驱动轴上' }), [['pump', 1]])
  for (const options of [
    { off: true }, { rearm: true }, { reopen: true }, { boundary: true }, { start: 1 },
    { draft: '有人提到' }, { draft: lead.split('。')[0] + '。' }, { packet: { at: 4.501 } },
    { cue: { speaker: '乙' } }, { cue: { speakerReview: true } },
    { packet: { replayed: true } }, { packet: { heard: stop } }, { packet: { final: lead + '别展示。' } },
    { packet: { final: '彩排已经准备好了。请撤下这张图。', posterVeto: true } },
    { session: { review: true } }, { session: { needsReview: true } }, { session: { speakerHighWater: 1 } },
  ]) assert.equal(render(options), undefined, JSON.stringify(options))
})
