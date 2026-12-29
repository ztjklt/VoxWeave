import test from 'node:test'
import assert from 'node:assert/strict'
import {
  speakerHold,
  speakerCheckFrom,
  sameSpeakerCheck,
  speakerNotes,
  speakerReviewLabel,
  speakerSession,
  transcriptSpeaker,
  transcriptText,
} from '../src/listen.js'

for (const reason of [...Object.keys(speakerNotes), 'other']) {
  test('unconfirmed speaker stays in the editor and out of the transcript · ' + reason, () => {
    const row = Object.freeze({
      at: '00:01',
      to: '00:06',
      speaker: '发言人3',
      speakerReview: reason,
      text: '看右侧。',
    })
    assert.equal(transcriptSpeaker(row), '发言人待核对')
    assert.equal(transcriptText([row]), '00:01 – 00:06　发言人待核对　看右侧。')
    assert.equal(row.speaker, '发言人3')
    assert.equal(transcriptText([{ ...row, speaker: '讲者甲' }]).includes('讲者甲'), false)
    assert.equal(transcriptText([{ ...row, speaker: '' }]).includes('发言人待核对'), true)
    const { speakerReview, ...confirmed } = row
    assert.equal(transcriptText([confirmed]), '00:01 – 00:06　发言人3　看右侧。')
    assert.equal(speakerReview, reason)
  })
}
test('anonymous, confirmed and pending rows retain the right text across a reconnect', () => {
  const session = speakerSession([])
  const first = session.identify(1)
  session.restart()
  const next = session.identify(1)
  assert.equal(next.review, 'restart')
  assert.notEqual(first.speaker, next.speaker)
  assert.equal(
    transcriptText([
      { text: '开始。' },
      { speaker: first.speaker, text: '第三页。' },
      { speaker: next.speaker, speakerReview: next.review, text: '继续。' },
    ]),
    '开始。\n\n发言人1　第三页。\n\n发言人待核对　继续。',
  )
})

test('future review reasons stay restricted instead of silently dropping the review', () => {
  const speakers = speakerSession([])
  for (const reason of [true, 'new-model-warning', 'toString', ['restart']]) {
    assert.equal(speakerReviewLabel(reason), '请核对这段话的发言人')
    assert.equal(speakers.identify(1, reason).review, 'uncertain')
    assert.equal(speakers.identify(null, reason).review, 'uncertain')
  }
  assert.equal(speakerReviewLabel('short'), speakerNotes.short)
  assert.equal(speakerReviewLabel(null), '')
  assert.equal(speakers.identify(2, 'change').review, 'change')
})

test('unexpected local speaker values cannot issue a label or advance the roster', () => {
  const speakers = speakerSession([])
  for (const invalid of [-1, 0, 7, 2.5, NaN, Infinity, '2', '甲', {}, true]) {
    assert.deepEqual(speakers.identify(invalid), { speaker: '', review: 'uncertain', highWater: 0 })
  }
  assert.deepEqual(speakers.identify(null), { speaker: '', review: undefined, highWater: 0 })
  assert.equal(speakers.identify(6).speaker, '发言人6')
  assert.equal(speakerSession([], Number.MAX_SAFE_INTEGER).identify(1).review, 'uncertain')
})

test('advance keeps evidence on unmodified lines and respects changed labels and access', async () => {
  const { rehearsalRows } = await import('../src/corrections.js')
  const stable = Object.freeze({ text: '下一页开始。', speaker: '发言人1', at: '01:00' })
  const first = Object.freeze({ text: '现在可以。', speaker: '发言人2', at: '01:01' })
  for (const patch of [
    { speakerReview: 'uncertain' },
    { private: true },
    { withdrawn: true },
    { draft: true },
    { partial: true },
    { final: false },
    { heard: '现在可以吗' },
    { to: '01:05' },
  ]) {
    const changed = { ...first, ...patch }
    const result = rehearsalRows([stable, first], [{ ...stable }, changed])
    assert.equal(result[0], stable)
    assert.equal(result[1], changed)
    assert.notEqual(rehearsalRows(result, [stable, first])[1], changed)
  }
})

test('a reviewed source cannot leave its old byline in the outline text', async () => {
  const { publicReport, transcriptTopics } = await import('../src/publicReport.js')
  const base = {
    title: '演示',
    records: [{ speaker: '发言人3', text: '下周试行一周。', recorded: true }],
    outline: [{ label: '发言人3·1', from: '发言人3', points: ['下周试行一周。'] }],
    sources: { '发言人3·1': [0] },
  }
  const text = (doc) => transcriptText(transcriptTopics(doc))
  assert.match(text(base), /发言人3/)
  assert.match(text(base), /下周试行一周/)
  assert.equal(publicReport(base).outline.length, 0)
  assert.doesNotMatch(text({ ...base, hideNames: true }), /发言人3/)
  assert.match(text({ ...base, hideNames: true }), /下周试行一周/)
  assert.doesNotMatch(transcriptText(transcriptTopics(base, true)), /发言人3/)
  assert.doesNotMatch(text({ ...base, records: [{ ...base.records[0], speaker: '甲' }] }), /发言人3/)
  assert.equal(text({ ...base, needsReview: true }), '')
  assert.equal(text({ ...base, records: [{ ...base.records[0], speakerReview: 'uncertain' }] }), '')
})

test('分人提示只在连续待核后出现，停止后可按原序处理，不泄露人名或原话', () => {
  const short = Object.freeze({ recorded: true, speakerReview: 'short', speaker: '同事甲', text: '看右方。' })
  const clear = { ...short, speakerReview: undefined }
  const uncertain = { ...short, speakerReview: 'uncertain' }
  assert.equal(speakerHold([], true), null)
  assert.equal(speakerHold([short], true), null)
  assert.equal(speakerHold([short, clear, uncertain], true), null)
  assert.equal(speakerHold([short, short, clear], true), null)
  assert.deepEqual(speakerHold([clear, short, short], true), { first: 1, count: 2, short: true })
  assert.deepEqual(speakerHold([clear, short, uncertain], true), { first: 1, count: 2, short: false })
  assert.deepEqual(speakerHold([short, clear, uncertain], false), { first: 0, count: 2, short: false })
  assert.deepEqual(speakerHold([clear, uncertain, clear], false), { first: 1, count: 1, short: false })
  assert.equal(speakerHold([clear, clear], false), null)
})

test('已撤回、未完成、私密和其他场次的发言不会成为新的跳转对象', () => {
  const row = { text: '这一款稍长。', speakerReview: 'short', recorded: true }
  const target = { first: 0, row, session: 'A', text: row.text, reason: row.speakerReview }
  const session = { id: 'A', records: [row] }
  assert.ok(sameSpeakerCheck(session, target))
  assert.ok(sameSpeakerCheck({ ...session, records: [row, {}] }, target))
  assert.ok(!sameSpeakerCheck({ ...session, id: 'B' }, target))
  assert.ok(!sameSpeakerCheck({ ...session, records: [{ ...row }] }, target))
  const altered = { ...row }
  const originalTarget = { ...target, row: altered }
  altered.text = '刚有变化。'
  assert.equal(sameSpeakerCheck({ ...session, records: [altered] }, originalTarget), false)
  for (const patch of [{ withdrawn: true }, { private: true }, { text: '这里保密' }, { text: ' ' },
    { partial: true }, { draft: true }, { recorded: false }, { checking: true }, { provisional: true },
    { final: false }, { captionCheck: true }, { speakerReview: null }]) {
    const changed = { ...row, ...patch }
    assert.equal(speakerHold([changed], false), null)
    assert.equal(speakerHold([row, changed], true), null)
    assert.equal(sameSpeakerCheck({ ...session, records: [changed] }, { ...target, row: changed }), false)
  }
})

test('打开下一个发言人只定位未确认原话，原句不改，其他人不会被顺带确认', () => {
  const draft = { recorded: true, text: '请留出一条通道。', speakerReview: 'short' }
  const first = Object.freeze({ ...draft })
  const last = Object.freeze({ ...draft, speakerReview: 'uncertain' })
  const records = Object.freeze([first, { ...draft, private: true }, { ...draft, withdrawn: true },
    { ...draft, provisional: true }, { ...draft, text: ' ' }, { ...draft, speakerReview: null },
    { ...draft, final: false }, { ...draft, captionCheck: true }, last])
  const session = Object.freeze({ id: 'scroll', speech: 'whisper-speakers', records })
  const pending = speakerCheckFrom(session, 1)
  assert.equal(pending.first, 8)
  assert.equal(pending.row, last)
  assert.ok(sameSpeakerCheck(session, pending))
  assert.equal(speakerCheckFrom(session, pending.first + 1), null)
  assert.equal(speakerCheckFrom(session, 0).row, first)
  const after = { ...session, records: [{ ...first, speakerReview: undefined }, ...records.slice(1)] }
  assert.ok(sameSpeakerCheck(after, pending))
  assert.equal(after.records[8].speakerReview, 'uncertain')
})

test('核对提示不跨场次、收音模式、索引或账号授权', () => {
  const row = { recorded: true, text: '先留待核对。', speakerReview: 'short' }
  const s = { id: 'one', speech: 'whisper-speakers', records: [row] }
  const target = speakerCheckFrom(s, 0)
  for (const start of [0.1, NaN, -1, 1, undefined]) assert.equal(speakerCheckFrom(s, start), null)
  for (const altered of [{ ...s, accountPause: true }, { ...s, speech: 'whisper' }, { ...s, id: '' }])
    assert.equal(speakerCheckFrom(altered, 0), null)
  assert.ok(!sameSpeakerCheck({ ...s, id: 'two' }, target))
  assert.ok(!sameSpeakerCheck({ ...s, accountPause: true }, target))
  assert.ok(!sameSpeakerCheck(s, null))
  assert.ok(!sameSpeakerCheck({ ...s, records: [{ ...row }] }, target))
  row.withdrawn = true
  assert.ok(!sameSpeakerCheck(s, target))
})
