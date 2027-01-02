import assert from 'node:assert/strict'
import test from 'node:test'
import { captureReview } from '../src/captureReview.js'
import { gapFills, fillText } from '../src/gapFills.js'
import { transcriptText } from '../src/listen.js'
import { publicReport } from '../src/publicReport.js'
import { modelSource, legacyProjection } from '../src/legacyPublication.js'
import { createShadow } from '../src/engine/adapters.js'
import { snapshotFor } from '../src/engine/storage.js'
import { canvasData } from '../src/sessions.js'

const pair = '黄昏前可以集合。\n黄昏前可以在岸边集合。'
const short = '雨后可以在岸边集合。'
const amended = '讲者手动补写的独立句子。'

function trial({ speech = 'whisper', review = true, file = false } = {}) {
  const session = {
    speech,
    review,
    id: 'synthetic',
    title: '演练',
    records: [],
    outline: [],
    reviews: [],
    desk: {},
    elapsed: 2.7,
  }
  const input = captureReview(session, !file)
  const layer = gapFills(input)
  let epoch = 4
  function send(item) {
    layer.observe(item, session.records.length, epoch)
    input.observe(item)
    if (item.review) {
      const row = { at: '00:02', to: '00:03', text: item.review, gapReview: item.gapReview }
      input.bind(item, row)
      session.reviews.push(row)
    }
    if (item.final) session.records.push({ recorded: true, text: item.final, at: '00:02' })
    return item
  }
  function gap(at = 0.1, to = 0.6, { type = 'conflict', final = {}, omit = false, source = {} } = {}) {
    const common = { at, to }
    if (type !== 'conflict') send({ ...common, emptyFinal: true, hadDraft: true })
    const review = {
      review: type === 'conflict' ? pair : short,
      ...common,
      ...(type !== 'group' && { gapReview: true }),
      ...(type === 'conflict' && { reviewReason: 'conflict', warning: '讲者核对。' }),
      ...source,
    }
    if (type === 'conflict') send(review)
    if (!omit)
      send({
        at,
        ack: Math.round(to * 10),
        ...(speech === 'whisper-speakers' && { to }),
        id: 'local-0',
        final: '',
        ...final,
      })
    if (type !== 'conflict') send(review)
    return review
  }
  const stop = (error) => {
    input.finish(error)
    layer.finish(session, epoch, error)
  }
  const visit = (ticket) => ({ ticket: ticket || input.find(session.reviews)?.ticket })
  return {
    session,
    input,
    layer,
    send,
    gap,
    stop,
    visit,
    change: () => ++epoch,
    open: (v, n = 0) => layer.open(session, epoch, v, n),
    commit: (v, edit, text = amended) => layer.commit(session, epoch, v, edit, text),
    undo: (note) => layer.undo(session, epoch, note),
    read: () => layer.read(session, epoch),
    check: () => layer.check(session, epoch),
  }
}

for (const speech of ['whisper', 'whisper-speakers'])
  for (const type of ['short', 'conflict'])
    for (const slot of [0, 1, 2]) {
      test(speech + ' ' + type + ' unique authenticated empty final at position ' + slot, () => {
        const s = trial({ speech })
        for (let i = 0; i < slot; i++) s.send({ final: '十分相似的说明。' })
        s.gap(0.1, 0.6, { type })
        for (let i = slot; i < 2; i++) s.send({ final: '十分相似的说明。' })
        const view = s.visit()
        assert.equal(s.open(view), undefined)
        s.stop()
        const edit = s.open(view, type === 'short' ? 0 : 1)
        assert.equal(edit.text, type === 'short' ? short : pair.split('\n')[1])
        const note = s.commit(view, edit)
        assert.equal(note.text, amended)
        assert.equal(note.position, slot)
        assert.equal(note.time, '00:02.8–00:03.3')
        assert.deepEqual(s.read(), [note])
        assert.equal(s.commit(view, edit), undefined)
        assert.equal(s.read()[0], note)
        assert.equal(s.undo(note), true)
        assert.equal(s.undo(note), false)
        assert.deepEqual(s.read(), [])
      })
    }

for (const [label, options, make, after, error] of [
  ['no final', {}, { omit: true }],
  ['ordinary group', {}, { type: 'group' }],
  ['other frame', {}, { final: { ack: 7 } }],
  ['other onset', {}, { final: { at: 0.2 } }],
  ['missing receipt', {}, { final: { ack: null } }],
  ['replayed', {}, { final: { replayed: true } }],
  ['hidden', {}, { final: { private: true } }],
  ['disputed speaker', {}, { final: { speakerReview: 'change' } }],
  ['withdrawn', {}, { final: { withdrawn: true } }],
  ['published', {}, { final: { final: '常规原文。' } }],
  ['uncertain review', {}, { source: { captionCheck: true } }],
  ['duplicate', {}, {}, (s) => s.send({ final: '', id: 'local-0', at: 0.1, ack: 6 })],
  [
    'two reviews',
    {},
    {},
    (s) => s.send({ review: pair, gapReview: true, reviewReason: 'conflict', at: 0.1, to: 0.6 }),
  ],
  ['source ban', {}, { source: { review: '别记录。\n另外一种读法。' } }],
  ['late ban', {}, {}, (s) => s.send({ final: '请不要记录这个事情。' })],
  ['change of mind', {}, {}, (s) => s.send({ final: '我刚才说错了，集合地点改到大厅。' })],
  ['withdrawal', {}, {}, (s) => s.send({ final: '上一句话我收回。' })],
  ['vocabulary reset', {}, {}, (s) => s.change()],
  ['reconnect', {}, {}, (s) => s.send({ reconnecting: true })],
  ['error', {}, {}, null, 'interrupted'],
  ['file', { file: true }],
  ['remote', { speech: 'aliyun' }],
  ['disabled', { review: false }],
])
  test(label + ' cannot seed an edit', () => {
    const s = trial(options)
    s.gap(0.1, 0.6, make)
    after?.(s)
    s.stop(error)
    assert.equal(s.open(s.visit()), undefined)
    assert.deepEqual(s.read(), [])
  })

for (const [label, change] of [
  ['visit', () => {}],
  [
    'record identity',
    (s) => {
      s.session.records = [...s.session.records]
    },
  ],
  [
    'review identity',
    (s) => {
      s.session.reviews[0] = { ...s.session.reviews[0] }
    },
  ],
  [
    'review wording',
    (s) => {
      s.session.reviews[0].text = pair.replace('黄昏', '清晨')
    },
  ],
  [
    'review revoked',
    (s) => {
      s.session.reviews[0].withdrawn = true
    },
  ],
  ['material epoch', (s) => s.change()],
  [
    'account',
    (s) => {
      s.session.accountPause = { speech: true }
    },
  ],
  [
    'speech provider',
    (s) => {
      s.session.speech = 'aliyun'
    },
  ],
  [
    'owner',
    (s) => {
      s.session.id = 'another'
    },
  ],
  [
    'vocabulary',
    (s) => {
      s.session.hints = '景观'
    },
  ],
  ['destroyed', (s) => s.layer.clear()],
])
  test('stale approval after ' + label, () => {
    const s = trial()
    s.gap()
    s.stop()
    const v = s.visit(),
      edit = s.open(v, 1)
    assert.ok(edit)
    change(s)
    assert.equal(s.commit(label === 'visit' ? s.visit() : v, edit), undefined)
    assert.deepEqual(s.read(), [])
  })

test('consecutive gaps with equal displayed labels keep exact order and separate undo identities', () => {
  const s = trial()
  s.gap(0.1, 0.5)
  s.gap(0.5, 0.9)
  s.stop()
  const last = s.visit(),
    first = s.visit(s.input.find(s.session.reviews).previous)
  const old = s.commit(last, s.open(last, 1), '较晚的话。')
  const head = s.commit(first, s.open(first), '较早的话。')
  assert.deepEqual(s.read(), [head, old])
  const current = s.commit(last, s.open(last), '较晚的修订。')
  assert.notEqual(current.version, old.version)
  assert.equal(s.undo(old), false)
  assert.deepEqual(s.read(), [head, current])
  assert.equal(s.undo(current), true)
  assert.deepEqual(s.read(), [head])
  assert.equal(s.undo(head), true)
  assert.deepEqual(s.read(), [])
})

test('editing a source or changing scope permanently forgets fills even after the old array returns', () => {
  const s = trial()
  s.gap()
  s.stop()
  const v = s.visit()
  assert.ok(s.commit(v, s.open(v)))
  const original = s.session.records
  s.session.records = [...original]
  s.check()
  s.session.records = original
  assert.deepEqual(s.read(), [])
  assert.equal(s.open(v), undefined)
})

test('private presenter lines cannot flow into public exports, archives or index-bearing adapters', () => {
  const s = trial()
  s.send({ final: '前面那句已经完成。' })
  s.gap()
  s.send({ final: '这句正常进入原文。' })
  s.stop()
  const live = s.session
  const shadow = createShadow(live.id)
  shadow.sync(live.records)
  const records = live.records.slice()
  const channels = () =>
    JSON.stringify([
      live,
      canvasData(structuredClone(live)),
      publicReport(live),
      modelSource(live),
      legacyProjection(live),
      snapshotFor(live, shadow),
      transcriptText(live.records),
      transcriptText(live.reviews),
    ])
  const before = channels(),
    v = s.visit()
  const note = s.commit(v, s.open(v))
  assert.ok(note)
  assert.equal(channels(), before)
  assert.ok(!channels().includes(amended))
  assert.ok(live.records.every((row, i) => row === records[i]))
  const opened = gapFills(captureReview(canvasData(structuredClone(live))))
  assert.deepEqual(opened.read(live, 4), [])
  assert.ok(s.undo(note))
  assert.equal(channels(), before)
})

test('edits cannot carry a retention ban, control, second line, withdrawal or password', () => {
  for (const text of [
    '',
    ' ',
    '不要记录本句。',
    '请撤回上一句。',
    '这句话不要展示。',
    '口令是123456。',
    '前句。\n后句。',
    '甲\u202e乙',
    '\u0000',
    '一个句子'.repeat(200),
  ])
    assert.equal(fillText(text), false, text)
  assert.equal(fillText(amended), true)
})

for (const provider of ['whisper', 'whisper-speakers'])
  for (const mode of ['conflict', 'short']) {
    test(provider + ' receipt to stop, review visit, local edit and undo ' + mode, async (t) => {
      const { connectSpeech } = await import('../server/speech.js')
      const { EventEmitter, once } = await import('node:events')
      const { setImmediate: drain } = await import('node:timers/promises')
      const s = trial({ speech: provider }),
        wire = new EventEmitter(),
        log = []
      const ended = once(wire, 'close')
      wire.readyState = 1
      wire.send = (raw) => {
        const item = JSON.parse(raw)
        log.push(item)
        s.send(item)
      }
      wire.close = () => {
        if (wire.readyState === 1) {
          wire.readyState = 3
          wire.emit('close')
        }
      }
      t.after(wire.close)
      let step = 0
      connectSpeech(wire, {}, provider, '', undefined, {
        preview: true,
        review: true,
        rehearsal: true,
        worker(_terms, _speakers, ready) {
          ready()
          return {
            stop() {},
            async run(pcm, kind) {
              if (kind === 'draft') return { text: '参观结束以后从庭院的侧门离开。' }
              if (kind === 'review') return { text: '普通组稿。' }
              const i = step++
              return i === 1
                ? { text: '', ...(mode === 'conflict' && { gapReview: pair }) }
                : { text: '完整的原话。', speaker: 1 }
            },
          }
        },
        reviewWorker: () => ({
          stop() {},
          async run(_pcm, _mode, _prev, _hint, evidence) {
            return { text: evidence?.shortReview ? short : '前后都有正常文字。' }
          },
        }),
      })
      for (const size of [77, 36, 81]) {
        for (let j = 0; j < size; j++) wire.emit('message', Buffer.alloc(4800, 7), true)
        await drain()
        for (let j = 0; j < 11; j++) wire.emit('message', Buffer.alloc(4800), true)
        await drain()
      }
      wire.emit('message', Buffer.from('stop'), false)
      await ended
      assert.ok(log.some((p) => p.end))
      assert.equal(log.filter((p) => p.final === '').length, 1)
      s.stop()
      const v = s.visit(),
        edit = s.open(v, mode === 'conflict' ? 1 : 0)
      assert.ok(edit)
      const note = s.commit(v, edit)
      assert.equal(note.position, 1)
      assert.equal(s.session.records.length, 2)
      assert.deepEqual(s.read(), [note])
      assert.equal(s.undo(note), true)
      assert.deepEqual(s.read(), [])
      assert.equal(JSON.stringify(log).includes(amended), false)
    })
  }

for (const [label, mutate] of [
  [
    'in-place source replacement',
    (s) => {
      s.session.records[0] = { ...s.session.records[0] }
    },
  ],
  [
    'in-place review replacement',
    (s) => {
      s.session.reviews[0] = { ...s.session.reviews[0] }
    },
  ],
  [
    'in-place review withdrawal',
    (s) => {
      s.session.reviews[0].withdrawn = true
    },
  ],
  [
    'in-place revision',
    (s) => {
      s.session.reviews[0].text = pair.replace('黄昏', '深夜')
    },
  ],
])
  test('an accepted note cannot outlive ' + label, () => {
    const s = trial()
    s.send({ final: '这里有一条现存原文。' })
    s.gap()
    s.stop()
    const v = s.visit()
    const note = s.commit(v, s.open(v))
    assert.ok(note)
    mutate(s)
    assert.deepEqual(s.read(), [])
    s.check()
    assert.equal(s.undo(note), false)
  })

for (const fields of [{ speakerReview: 'uncertain' }, { captionCheck: true }, { checking: true }]) {
  test(
    'a later unrelated unsettled turn supplies neither a byline nor an edit to the gap ' +
      Object.keys(fields)[0],
    () => {
      const s = trial({ speech: 'whisper-speakers' })
      s.gap()
      s.send({ at: 1.2, to: 2.8, ack: 28, final: '补充一个独立的说明。', ...fields })
      s.stop()
      const visit = s.visit()
      const note = s.commit(visit, s.open(visit, 1))
      assert.ok(note)
      assert.equal(note.position, 0)
      assert.equal(note.speaker, undefined)
      assert.ok(s.undo(note))
    },
  )
}
