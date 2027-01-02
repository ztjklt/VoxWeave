import assert from 'node:assert/strict'
import test from 'node:test'
import { EventEmitter } from 'node:events'
import { setImmediate as step } from 'node:timers/promises'
import { connectSpeech } from '../server/speech.js'
import { captureReview, gapNotice, retainReview } from '../src/captureReview.js'
import { localFrameReceipts } from '../src/captionTiming.js'
import { microphoneLink } from '../src/recording.js'
import { transcriptText } from '../src/listen.js'
import { canvasData } from '../src/sessions.js'

const line = '离开大厅以前我们会先集合清点人数'
const body = '上午沿着山坡上的平缓小道走到湖边先休息片刻'
const prior = body + line
const latest = '如果天气晴朗就从这里出发' + prior
const group = '大家先听完这个安排。' + prior

function presenter({ speech = 'whisper', review = true, file = false } = {}) {
  const session = {
    id: 'local-example',
    title: '行程安排',
    speech,
    review,
    records: [],
    reviews: [],
    outline: [],
    desk: {},
    elapsed: 2.9,
  }
  const input = captureReview(session, !file)
  let epoch = 1
  function receive(item, extras = {}, bind = true) {
    input.observe(item, epoch)
    if (retainReview(item)) {
      const row = { text: item.review, at: '00:03', to: '00:10', ...extras }
      input.bind(item, row)
      session.reviews.push(row)
    }
    if (item.final) {
      const row = { recorded: true, text: item.final, at: '00:03', ...extras }
      session.records.push(row)
      if (bind) input.bindRecord?.(item, row, epoch)
    }
  }
  function partial(text, at, attrs = {}) {
    receive({ id: 'local-0', partial: text, at, replace: true, ...attrs })
  }
  function endTurn(attrs = {}, extras = {}, { bind = true, receipt = true } = {}) {
    const item = {
      id: 'local-0',
      at: 0.3,
      ack: 63,
      ...(speech === 'whisper-speakers' && { to: 6.3 }),
      final: line,
      ...attrs,
    }
    if (receipt && speech === 'whisper') localFrameReceipts.set(item, item.ack * 100)
    receive(item, extras, bind)
  }
  function drafts() {
    partial(prior, 4.1)
    partial(latest, 5.9)
  }
  function reading(attrs = {}, extras = {}) {
    receive({ review: group, at: 0, to: 7, ...attrs }, extras)
  }
  function stop(error) {
    input.finish(error, session, epoch)
  }
  return {
    input,
    session,
    receive,
    partial,
    endTurn,
    drafts,
    reading,
    stop,
    advance() {
      epoch++
    },
    find: (ticket) => input.find(session.reviews, ticket, session, epoch),
  }
}

for (const speech of ['whisper', 'whisper-speakers'])
  for (const exact of [false, true]) {
    test(
      speech + ' stops on an unusually short completed line, ' + (exact ? 'same span' : 'covering group'),
      () => {
        const p = presenter({ speech })
        p.partial(prior, 4.1)
        p.partial('中间短过一次', 5.1)
        p.partial(latest, 5.9)
        p.endTurn()
        p.reading(exact ? { at: 0.3, to: 6.3 } : {})
        assert.equal(p.find(), null)
        const before = JSON.stringify([p.session, canvasData(p.session), transcriptText(p.session.records)])
        p.stop()
        const note = p.find()
        assert.equal(note?.shortened, true)
        assert.equal(note.recordIndex, 0)
        assert.equal(note.index, 0)
        assert.equal(note.time, '00:03.2–00:09.2')
        assert.equal(note.status, exact ? 'exact' : 'group')
        assert.match(gapNotice(note), /定稿.*短.*核对/)
        assert.doesNotMatch(gapNotice(note), /无声|未识别|未上屏|没有形成|漏掉/)
        assert.ok(!note.hadDraft && !note.conflict && !note.short)
        assert.ok(!JSON.stringify(note).includes(line))
        assert.equal(
          JSON.stringify([p.session, canvasData(p.session), transcriptText(p.session.records)]),
          before,
        )
        assert.equal(p.input.find(p.session.reviews, note.ticket), null)
        assert.equal(captureReview(p.session).find(p.session.reviews, note.ticket, p.session, 1), null)
      },
    )
  }

for (const [name, setup] of [
  ['single peak', (p) => p.partial(prior, 4)],
  [
    'one adequate peak',
    (p) => {
      p.partial(line, 4)
      p.partial(prior, 5)
    },
  ],
  [
    'repeated frame',
    (p) => {
      p.partial(prior, 4)
      p.partial(latest, 4)
    },
  ],
  [
    'reversed frame',
    (p) => {
      p.partial(prior, 5)
      p.partial(latest, 4)
    },
  ],
  [
    'receded before end',
    (p) => {
      p.drafts()
      p.partial(line, 6)
    },
  ],
  [
    'underlying number changed',
    (p) => {
      p.partial(prior, 4)
      p.partial(latest, 5, { id: 'local-1' })
    },
  ],
  [
    'retired draft',
    (p) => {
      p.partial(prior, 4)
      p.partial(latest, 5, { private: true })
    },
  ],
  [
    'on-screen command',
    (p) => {
      p.partial(prior, 4)
      p.partial('这句不要展示。' + latest, 5)
    },
  ],
  [
    'retracted reading',
    (p) => {
      p.partial('上一句我撤回。' + prior, 4)
      p.partial(latest, 5)
    },
  ],
  [
    'wrong input type',
    (p) => {
      p.partial(prior, 4)
      p.partial(latest, 5, { replace: false })
    },
  ],
  [
    'outside interval',
    (p) => {
      p.partial(prior, 0.2)
      p.partial(latest, 5)
    },
  ],
  [
    'before interval only',
    (p) => {
      p.partial(prior, 4)
      p.partial(latest, 6.4)
    },
  ],
  [
    'punctuation is not speech',
    (p) => {
      p.partial(line + '。'.repeat(40), 4)
      p.partial(latest, 5)
    },
  ],
  [
    'missing timestamp',
    (p) => {
      p.partial(prior, 4)
      p.partial(latest, undefined)
    },
  ],
  [
    'partial attachment invalid',
    (p) => {
      p.partial(prior, 4)
      p.partial(latest, 5, { checking: true })
    },
  ],
  [
    'input generation changed',
    (p) => {
      p.partial(prior, 4)
      p.advance()
      p.partial(latest, 5)
    },
  ],
  [
    'vocabulary reset',
    (p) => {
      p.drafts()
      p.receive({ vocabularyBoundary: true })
    },
  ],
  [
    'reconnect',
    (p) => {
      p.drafts()
      p.receive({ restart: true })
    },
  ],
]) {
  test(name + ' never creates a shortened notice', () => {
    const p = presenter()
    setup(p)
    p.endTurn()
    p.reading()
    p.stop()
    assert.equal(p.find(), null)
  })
}

for (const [name, final, extras = {}, control = {}] of [
  ['under six seconds', { ack: 62 }],
  ['end frame and explicit end disagree', { to: 6.4 }],
  ['bad starting frame', { at: 0.31 }],
  ['recorded without a valid client receipt', {}, {}, { receipt: false }],
  ['unbound row', {}, {}, { bind: false }],
  ['different speaker', {}, { speakerReview: 'pending' }],
  ['withheld row', {}, { private: true }],
  ['wording changed before bind', {}, { text: line + '了' }],
  ['corrected', { heard: latest }],
  ['foreign turn', { id: 'external' }],
  ['short final', { final: '很短' }],
  ['uncertain', { speakerReview: true }],
  ['pending screen', { screenPending: true }],
  ['recovered', { gapRestored: true }],
  ['withheld', { private: true }],
  ['paused', { repair: 'pause' }],
  ['no longer approved', { withdrawn: true }],
  ['prepared for the next screen', { screenNext: true }],
  ['cancelled', { cancelled: true }],
  ['import', { imported: true }],
  ['replayed', { replayed: true }],
  ['redaction', { final: '请先不要记录这段内容因为还在讨论' }],
  ['sensitive', { final: '这是仅供内部使用的口令是123456' }],
])
  test('skip ' + name, () => {
    const p = presenter()
    p.drafts()
    p.endTurn(final, extras, control)
    p.reading()
    p.stop()
    assert.equal(p.find(), null)
  })

for (const [tag, n, limit, expected] of [
  ['below ratio', 25, 40, true],
  ['exact ratio', 26, 40, false],
  ['over ratio', 27, 40, false],
  ['missing fourteen', 20, 34, true],
  ['missing thirteen', 20, 33, false],
  ['at final floor', 12, 30, true],
  ['under final floor', 11, 30, false],
])
  test(tag, () => {
    const p = presenter()
    p.partial(latest.slice(0, limit), 4)
    p.partial(latest.slice(1, limit + 1), 5)
    p.endTurn({ final: latest.slice(-n) })
    p.reading()
    p.stop()
    assert.equal(!!p.find()?.shortened, expected)
  })

for (const [tag, options, late, error] of [
  ['unreviewed', { review: false }],
  ['file', { file: true }],
  ['other service', { speech: 'aliyun' }],
  ['capture failed', {}, null, 'interrupted'],
  [
    'removed by the speaker',
    {},
    (p) => p.receive({ id: 'local-1', final: '上一句请撤回。', at: 6.3, ack: 71 }),
  ],
  ['projection stop', {}, (p) => p.receive({ checkProjection: true })],
  [
    'revised statement',
    {},
    (p) => p.receive({ id: 'local-1', final: '我刚才说错了，应该改为傍晚。', at: 6.3, ack: 71 }),
  ],
  ['changed epoch', {}, (p) => p.advance()],
  [
    'invalid consent',
    {},
    (p) => {
      p.session.accountPause = true
    },
  ],
  ['ambiguous group', {}, (p) => p.reading({ at: 0.1 })],
  [
    'different time',
    {},
    (p) => {
      p.session.reviews = []
      p.reading({ at: 0.4 })
    },
  ],
  [
    'different object',
    {},
    (p) => {
      p.session.reviews[0] = { ...p.session.reviews[0] }
    },
  ],
  [
    'missing group',
    {},
    (p) => {
      p.session.reviews = []
    },
  ],
  [
    'changed row',
    {},
    (p) => {
      p.session.records[0] = { ...p.session.records[0] }
    },
  ],
  [
    'revoked review',
    {},
    (p) => {
      p.session.reviews[0].withdrawn = true
    },
  ],
  [
    'no comparison with a disputed reading',
    {},
    (p) => {
      p.session.reviews = []
      p.reading({ gapReview: true })
    },
  ],
  [
    'no comparison with a limited reading',
    {},
    (p) => {
      p.session.reviews = []
      p.reading({ review: '这一段别上屏。' })
    },
  ],
])
  test('no new prompt after ' + tag, () => {
    const p = presenter(options)
    p.drafts()
    p.endTurn()
    p.reading()
    late?.(p)
    p.stop(error)
    assert.equal(p.find()?.shortened, undefined)
  })

for (const [tag, change] of [
  [
    'source identity',
    (p) => {
      p.session.records[0] = { ...p.session.records[0] }
    },
  ],
  [
    'review identity',
    (p) => {
      p.session.reviews[0] = { ...p.session.reviews[0] }
    },
  ],
  [
    'speaker restriction',
    (p) => {
      p.session.records[0].speakerReview = true
    },
  ],
  [
    'review restriction',
    (p) => {
      p.session.reviews[0].private = true
    },
  ],
  [
    'account',
    (p) => {
      p.session.accountPause = true
    },
  ],
  [
    'provider',
    (p) => {
      p.session.speech = 'gemini'
    },
  ],
  ['epoch', (p) => p.advance()],
  [
    'session',
    (p) => {
      p.session.id = 'new'
    },
  ],
  [
    'review disabled',
    (p) => {
      p.session.review = false
    },
  ],
  [
    'record list',
    (p) => {
      p.session.records = p.session.records.slice()
    },
  ],
])
  test('stop then change ' + tag, () => {
    const p = presenter()
    p.drafts()
    p.endTurn()
    p.reading()
    p.stop()
    const old = p.find()
    assert.equal(old?.shortened, true)
    change(p)
    assert.equal(p.find(old.ticket), null)
  })

test('two interleaved turns with identical wording keep their current line numbers and a previous gap stays first', () => {
  const p = presenter()
  p.drafts()
  p.partial(prior, 10, { id: 'local-1' })
  p.endTurn()
  p.partial(latest, 12, { id: 'local-1' })
  p.endTurn({ id: 'local-1', at: 6.3, ack: 123 })
  p.reading({ to: 12.3 })
  p.receive({ at: 12.3, to: 13.1, emptyFinal: true, hadDraft: true })
  p.stop()
  const gap = p.find()
  assert.ok(gap.hadDraft)
  assert.equal(gap.count, 3)
  const second = p.find(gap.previous)
  assert.equal(second.recordIndex, 1)
  const first = p.find(second.previous)
  assert.equal(first.recordIndex, 0)
  assert.equal(first.index, second.index)
  assert.equal(first.next, second.ticket)
})

test('a contested passage on the same range wins, regardless of later quiet', () => {
  const p = presenter()
  p.drafts()
  p.endTurn()
  p.reading()
  p.receive({ at: 0.3, to: 6.3, review: '听到的句子\n另一个句子', gapReview: true, reviewReason: 'conflict' })
  p.receive({ at: 6.3, to: 7.1, emptyFinal: true })
  p.stop()
  assert.equal(p.find().conflict, true)
  assert.equal(p.find().count, 2)
})

for (const speech of ['whisper', 'whisper-speakers']) {
  test('real in-memory ' + speech + ' segment, receipt and stop', async (t) => {
    const p = presenter({ speech })
    const ended = Promise.withResolvers()
    let workerCalls = 0
    const link = microphoneLink({
      service: speech,
      review: true,
      rehearsal: true,
      start() {},
      connect() {
        const wire = new EventEmitter()
        wire.readyState = 1
        wire.close = () => {
          if (wire.readyState === 1) {
            wire.readyState = 3
            wire.emit('close')
          }
        }
        const ws = {
          readyState: 1,
          close: wire.close,
          send: (data) => wire.emit('message', data, typeof data !== 'string'),
        }
        wire.send = (data) => queueMicrotask(() => ws.onmessage({ data }))
        connectSpeech(wire, {}, speech, '', undefined, {
          preview: true,
          review: true,
          rehearsal: true,
          worker(_, __, ready) {
            ready()
            return {
              stop() {},
              async run(pcm, kind) {
                if (kind === 'draft')
                  return {
                    text: latest.slice(0, Math.min(latest.length, Math.floor((pcm.length / 4800) * 0.6))),
                  }
                if (kind === 'review') return { text: group }
                workerCalls++
                return { text: line, speaker: 1 }
              },
            }
          },
          reviewWorker: () => ({
            stop() {},
            async run() {
              return { text: group }
            },
          }),
        })
        return ws
      },
      report: p.receive,
      finish: (error) => {
        p.stop(error)
        ended.resolve(error)
      },
    })
    t.after(() => link.cancel())
    await step()
    const block = Buffer.alloc(4800, 7)
    for (let i = 0; i < 90; i++) {
      link.frame(block)
      if (i % 5 === 4) await step()
    }
    await step()
    link.stop()
    assert.equal(await ended.promise, undefined)
    assert.equal(workerCalls, 1)
    assert.equal(p.session.records.length, 1)
    assert.equal(p.session.reviews.length, 1)
    const note = p.find()
    assert.equal(note?.shortened, true)
    assert.equal(note.recordIndex, 0)
    assert.equal(note.index, 0)
    assert.equal(p.session.records[0].text, line)
  })
}

for (const flag of [
  'lowConfidence',
  'hidden',
  'withheld',
  'held',
  'uncertainText',
  'screenDrained',
  'partial',
  'review',
  'omittedReview',
]) {
  test('a flagged final cannot prompt recovery: ' + flag, () => {
    const p = presenter()
    p.drafts()
    p.endTurn({ [flag]: true })
    p.reading()
    p.stop()
    assert.equal(p.find(), null)
  })
}

for (const line of ['我刚才说错了，时间改为明天。', '这件事只在这里说。']) {
  test('a new turn and a fresh group after a restriction can be compared', () => {
    const p = presenter()
    p.drafts()
    p.endTurn()
    p.reading()
    p.endTurn({ id: 'local-1', at: 6.3, ack: 80, final: line, private: line.includes('只') })
    p.partial(prior, 12, { id: 'local-2' })
    p.partial(latest, 13, { id: 'local-2' })
    p.endTurn({ id: 'local-2', at: 8, ack: 140 })
    p.reading({ at: 8, to: 14 })
    p.stop()
    assert.equal(p.find()?.recordIndex, 2)
    assert.equal(p.find().count, 1)
  })
}

test('a review also covering the withdrawn span cannot seed a later comparison', () => {
  const p = presenter()
  p.endTurn({ at: 0, ack: 8, private: true })
  p.partial(prior, 4, { id: 'local-1' })
  p.partial(latest, 6, { id: 'local-1' })
  p.endTurn({ id: 'local-1', at: 0.8, ack: 68 })
  p.reading({ at: 0, to: 7 })
  p.stop()
  assert.equal(p.find(), null)
})

test('an unrelated pending speaker at the end cannot surrender an earlier line', () => {
  const p = presenter()
  p.drafts()
  p.endTurn()
  p.reading()
  p.endTurn({ id: 'local-1', at: 7, ack: 83, final: '同行的伙伴也会到场。', speakerReview: 'short' })
  p.stop()
  assert.equal(p.find()?.recordIndex, 0)
})

test('the previous short exact phrase takes precedence, followed by the completed line, then quiet', () => {
  const p = presenter()
  p.receive({ emptyFinal: true, at: 0, to: 0.3 })
  p.reading({ gapReview: true, review: '短句复听。', at: 0, to: 0.3 }, { gapReview: true })
  p.drafts()
  p.endTurn()
  p.reading()
  p.receive({ emptyFinal: true, at: 7, to: 7.6 })
  p.stop()
  const first = p.find()
  assert.ok(first.short)
  const compare = p.find(first.next)
  assert.equal(compare.shortened, true)
  assert.equal(compare.index, 1)
  assert.ok(!p.find(compare.next).shortened)
})

test('quiet at the end does not hide a comparison', () => {
  const p = presenter()
  p.drafts()
  p.endTurn()
  p.reading()
  p.receive({ emptyFinal: true, at: 7, to: 7.6 })
  p.stop()
  assert.equal(p.find()?.shortened, true)
})

for (const [name, change] of [
  ['records appended', (p) => p.session.records.push({ recorded: true, text: line })],
  ['review appended', (p) => p.session.reviews.push({ text: group })],
  [
    'text now withheld',
    (p) => {
      p.session.records[0].text = '上句话不要记录。'
    },
  ],
  [
    'no longer recorded',
    (p) => {
      p.session.records[0].recorded = false
    },
  ],
  [
    'row replaced by equal text',
    (p) => {
      p.session.records[0] = { ...p.session.records[0] }
    },
  ],
  [
    'byline now unknown',
    (p) => {
      p.session.records[0].speakerReview = 'unknown'
    },
  ],
  [
    'review became conflicted',
    (p) => {
      p.session.reviews[0].gapReview = true
    },
  ],
  [
    'review may be a password',
    (p) => {
      p.session.reviews[0].text = '口 令 是 甲 乙 丙'
    },
  ],
])
  test('a visible comparison is unavailable if ' + name, () => {
    const p = presenter()
    p.drafts()
    p.endTurn()
    p.reading()
    p.stop()
    const old = p.find()
    assert.ok(old?.shortened)
    change(p)
    assert.equal(p.find(old.ticket), null)
  })

for (const field of ['records', 'reviews', 'review', 'accountPause', 'speech']) {
  test('restoring old ' + field + ' does not reopen a retired comparison', () => {
    const p = presenter()
    p.drafts()
    p.endTurn()
    p.reading()
    p.stop()
    const selected = p.find().ticket
    const previous = p.session[field]
    p.session[field] =
      field === 'review'
        ? false
        : field === 'accountPause'
          ? true
          : field === 'speech'
            ? 'other'
            : [...previous]
    p.input.checkRecords?.(p.session, 1)
    p.session[field] = previous
    assert.equal(p.find(selected), null)
  })
}

test('a normal render with the same identities does not change the selected ticket', () => {
  const p = presenter()
  p.drafts()
  p.endTurn()
  p.reading()
  p.stop()
  const selected = p.find().ticket
  p.input.checkRecords?.({ ...p.session, title: '新标题' }, 1)
  assert.equal(p.find(selected)?.ticket, selected)
})

test('duplicate identity in two positions cannot select a transcript line', () => {
  const p = presenter()
  p.drafts()
  p.endTurn()
  p.session.records.push(p.session.records[0])
  p.reading()
  p.stop()
  assert.equal(p.find(), null)
})

test('review spans must belong to the same whole-frame clock', () => {
  const p = presenter()
  p.drafts()
  p.endTurn()
  p.reading({ at: 0.21 })
  p.stop()
  assert.equal(p.find(), null)
})

test('a review delivered before its final can be compared after stop', () => {
  const p = presenter()
  p.drafts()
  p.reading()
  p.endTurn()
  p.stop()
  assert.equal(p.find()?.recordIndex, 0)
})
