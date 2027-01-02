import assert from 'node:assert/strict'
import test from 'node:test'
import { measuredPosterFinal, posterReading, reportLivePacket, soloPosterSession } from '../src/engine/posterTiming.js'
import {
  pendingPosterBan, posterAside, posterCaptionPrefix, posterContext, protectedPosterRequest, withdrawLastPoster,
} from '../src/posterVeto.js'
import { noRecord, withholdNextScreen, withholdScreen } from '../src/withdrawal.js'
import { restrictedReading } from '../server/speechPrivacy.js'

const show = '请看星云分布图。'
const opening = '麻烦先不要再展示'
const command = opening + '这一张照片！'

// These are synchronous handoffs only. No audio, sockets or account state.
function readings() {
  const permit = Object.freeze({})
  const link = { originMs: 4000 }
  function read(packet, through, limited, prior, scope = permit, connection = link) {
    let reading
    reportLivePacket(packet, connection, through, limited, item => {
      reading = posterReading(item, scope, prior)
    })
    return reading
  }
  const source = read({ id: 'source', at: 4, to: 5, final: show }, 5000, false)
  const draft = (prior, text, through, end, change = {}, scope, connection) =>
    read({ id: 'turn', partial: text, replace: true, ...(restrictedReading(text) && { private: true }),
      ...(end !== undefined && { audioSpan: { startMs: 1200, endMs: end } }), ...change },
    through, false, prior, scope, connection)
  const finish = (prior, change = {}, limited = true, through = 6800) =>
    read({ id: 'turn', final: command, private: true, at: 5.2, to: 6.8, ...change }, through, limited, prior)
  return { permit, link, source, draft, finish }
}

test('仅有保护性前缀时保持本句私密，不推断撤图对象', () => {
  for (const stem of ['别再展示', '请先不要展示', opening]) {
    for (const tail of ['', '这', '这一', '这一张']) {
      const partial = stem + tail
      assert.equal(withholdScreen(partial), true, partial)
      assert.equal(restrictedReading(partial), true, partial)
      assert.equal(withdrawLastPoster(partial), false, partial)
      assert.equal(pendingPosterBan({ id: 'turn', partial, private: true, replace: true }), true, partial)
    }
  }
  assert.ok(withholdScreen('请先不要显示'))
  assert.ok(withholdNextScreen('下一句不要外传。'))
  assert.ok(noRecord.test('这段先不要记录。'))
  assert.ok(restrictedReading(command))
  assert.ok(withdrawLastPoster(command))
})

test('只见单个长前缀或从头连续收音，都要同时有授权、私密测时与受限回执', () => {
  for (const tail of ['', '这', '这一张']) {
    const { source, draft, finish, permit } = readings()
    const partial = opening + tail
    const measured = draft(source, partial, 6300, 2300)
    assert.equal(finish(measured)?.permit, permit)
    assert.equal(finish(measured, {}, false), undefined)
    assert.equal(finish(draft(source, partial, 6800, 2800)), undefined)
    assert.equal(finish(draft(source, partial, 6300, 2300, {}, null)), undefined)
    assert.equal(finish(draft(source, partial, 6300, 2300, { private: false })), undefined)
  }
  const { source, draft, finish, permit } = readings()
  let reading = source
  for (let n = 1; n < command.length; n++) {
    const end = 1300 + n * 80
    reading = draft(reading, command.slice(0, n), 4000 + end, end)
  }
  assert.equal(finish(reading)?.permit, permit)
})

test('早期替换稿无时长，之后有独立测时的私密前缀及同轮定稿才可接续', () => {
  for (const tail of ['', '这', '这一张']) {
    const { permit, source, draft, finish } = readings()
    const prefix = opening + tail
    let reading = source
    for (let n = 1; n < prefix.length; n++) {
      const text = prefix.slice(0, n)
      assert.ok(posterCaptionPrefix(text), text)
      reading = draft(reading, text, 5300 + n * 60)
    }
    const held = draft(reading, prefix, 6300, 2200)
    assert.deepEqual(finish(held), { permit, text: show, from: 4000, to: 5000, begin: 5200, end: 6800 })
  }
})

test('先取得有效回执，再等到后续无时长前缀之外的新音频，定稿才可以接续', () => {
  const { permit, source, draft, finish } = readings()
  const measured = draft(source, opening, 5900, 1900)
  const next = draft(measured, opening + '这', 6100)
  const last = draft(next, opening + '这一张', 6400)
  assert.equal(finish(last)?.permit, permit)
  assert.equal(finish(last, { to: 6.4 }), undefined)
  assert.equal(finish(last, {}, false), undefined)
  assert.equal(finish(draft(measured, opening + '这', 6900)), undefined)
  assert.equal(finish(draft(measured, opening + '这', 6100, undefined, { private: false })), undefined)
  assert.equal(finish(draft(measured, opening + '这', 6100, undefined, { audioSpan: {} })), undefined)
  assert.equal(finish(draft(measured, opening + '这', 6100, undefined, { heard: '别公开' })), undefined)
  const closed = draft(measured, command, 6400, 2400)
  assert.equal(finish(closed)?.permit, permit)
  assert.equal(finish(draft(closed, command, 6600)), undefined)
})

test('无时长的字词不补时间、不替代私密回执，也不允许跨连接或迟到结果', () => {
  const { source, draft, finish, link, permit } = readings()
  const early = draft(source, opening, 5700)
  assert.equal(finish(early), undefined)
  const confirm = (prior, ...params) => draft(prior, opening + '这', 6100, 2100, ...params)
  for (const invalid of [
    confirm(early, { id: 'other' }), confirm(early, {}, {}), confirm(early, {}, permit, { ...link }),
    confirm(early, { screenPending: true }), confirm(early, { replace: false }),
    confirm(early, { audioSpan: { startMs: 1750, endMs: 2100 } }),
    confirm(early, { audioSpan: { startMs: 1200, endMs: 1700 } }),
    draft(early, opening + '这', 5600, 1600),
  ]) assert.equal(finish(invalid), undefined)
  const held = confirm(early)
  assert.equal(finish(held, {}, false), undefined)
  assert.equal(finish(held, { id: 'other' }), undefined)
  assert.equal(finish(held, { to: 6.1 }), undefined)
  assert.equal(finish(held, { at: 5.4 }), undefined)
  const packet = { id: 'turn', final: command, at: 5.2, to: 6.8, private: true }
  reportLivePacket(packet, link, 6800, false, item => {
    assert.equal(measuredPosterFinal(item, { beginMs: 4000, endMs: 5000 },
      { beginMs: 5200, endMs: 6800 }, early), false)
  })
})

test('改口、问题、转述、闲谈和多人录制不能借用前缀执行', () => {
  const { source, draft, finish } = readings()
  const held = draft(source, opening, 6100, 2100)
  for (const final of [
    opening + '这张照片吗？', opening + '这张照片。不对，还是继续。',
    '不是让你撤下这张图。', '请不要撤下这幅图。', '朋友轻声说别再展示这张图。',
    '“别再展示这张图。”', '这张照片怎么不显示了？', '请不要再展示我的联系方式。',
    '这张照片里大家都在小声聊天。',
  ]) {
    assert.equal(withdrawLastPoster(final), false, final)
    assert.equal(finish(held, { final }), undefined, final)
  }
  assert.equal(posterContext('接下来我念一段原话。'), 'quote')
  const solo = { speech: 'aliyun', sceneMode: 'talk', records: [{ recorded: true, text: show }],
    sessionMeta: { speakerMode: 'not-separated', speakers: [] } }
  assert.ok(soloPosterSession(solo))
  assert.ok(!soloPosterSession({ ...solo, speakers: ['甲', '乙'] }))
  assert.ok(!soloPosterSession({ ...solo, records: [{ speaker: '乙' }] }))
})

test('引述、否认和发问在上一句收尾，不将接下来的原话当作独立口令', () => {
  for (const tail of ['朋友轻声问我：', '有人小声说。', '她刚才随口问道：', '我并没有说，', '不是让你，', '你是不是说？', '如果我说：']) {
    const context = posterContext(show + tail)
    assert.equal(context, 'quote', tail)
    assert.equal(posterAside(tail), false, tail)
    assert.equal(protectedPosterRequest('请看星云分布图。', context), true, tail)
    assert.equal(pendingPosterBan({ id: 'a', partial: opening, replace: true, private: true }, show + tail), false)
  }
  assert.equal(posterAside('接下来有人小声说。'), false)
  assert.equal(posterAside('下面我来读一段原文。'), true)
  for (const tail of ['刚才的引文已经读完了。', '朋友轻声说完了。', '我们先看旁边的色带。'])
    assert.equal(posterContext(show + tail), undefined, tail)
})

test('禁投语句被真正分成两条，下一句的图名继续保密且不合并操作', () => {
  for (const first of ['先别展示这', '请不要再展示这一幅', '麻烦不要显示那张照']) {
    const context = posterContext(first)
    assert.equal(context, 'withheld', first)
    assert.equal(withdrawLastPoster(first), false)
    assert.equal(withdrawLastPoster('星云分布图。'), false)
    assert.equal(protectedPosterRequest('星云分布图。', context), true)
    assert.equal(protectedPosterRequest('接下来先讨论颜色。', context), false)
    assert.equal(protectedPosterRequest('请看新的星云分布图。', context), false)
  }
  assert.equal(posterContext(command), undefined)
})
