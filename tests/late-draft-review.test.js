import assert from 'node:assert/strict'
import { channel } from 'node:diagnostics_channel'
import { EventEmitter, once } from 'node:events'
import { setImmediate as settle } from 'node:timers/promises'
import test from 'node:test'
import { connectSpeech } from '../server/speech.js'
import { captureReview } from '../src/captureReview.js'

const tentative = '展览结束之后参观者可以沿着回廊离开。'
const independent = '听取管理人员的安排再从东侧离开。'
const ordinary = '相邻发言作为独立的整组读法保留。'
const sample = (marker) => {
  // Distinct artificial blocks, no recording or speech engine.
  const block = Buffer.alloc(4800)
  if (marker)
    for (let i = 0; i < 2400; i++) block.writeInt16LE(((i % 77) - 38) * (135 + 4 * Math.floor(i / 480)), 2 * i)
  block[0] = marker
  return block
}

function trial(
  t,
  {
    provider = 'whisper',
    missing = 1,
    draft = tentative,
    late = true,
    review = true,
    shared = false,
    cpu = false,
    final,
    holdShort = false,
    holdGroup = false,
    answer = independent,
    group = ordinary,
  } = {},
) {
  const wire = new EventEmitter()
  const ended = once(wire, 'close')
  const ticket = captureReview({ speech: provider, review })
  const packets = [],
    rows = [],
    finals = [],
    reads = [],
    states = []
  const audit = channel('zhiyu.speech.audit')
  const note = (row) => states.push(row)
  audit.subscribe(note)
  const delayed = Promise.withResolvers(),
    checked = Promise.withResolvers(),
    paragraph = Promise.withResolvers()
  let active = true,
    busy = false,
    overlap = false,
    waiting = false,
    cpuReads = 0
  wire.readyState = 1
  wire.close = () => {
    if (wire.readyState !== 1) return
    wire.readyState = 3
    wire.emit('close')
  }
  wire.send = (raw) => {
    const item = JSON.parse(raw)
    packets.push(item)
    ticket.observe(item)
    if (item.review) {
      const row = { text: item.review, gapReview: item.gapReview }
      ticket.bind(item, row)
      rows.push(row)
    }
    if (item.end) ticket.finish()
  }
  t.after(() => {
    delayed.resolve()
    checked.resolve()
    paragraph.resolve()
    wire.close()
    audit.unsubscribe(note)
    assert.equal(overlap, false)
  })
  async function preview() {
    if (finals.length !== missing) return { text: '' }
    if (late) {
      waiting = true
      await delayed.promise
    }
    return typeof draft === 'string' ? { text: draft } : draft
  }
  connectSpeech(wire, {}, provider, '', undefined, {
    preview: true,
    review,
    rehearsal: true,
    accountActive: () => active,
    previewWorker: cpu
      ? {
          available: () => true,
          stop() {},
          async run() {
            cpuReads++
            return preview()
          },
        }
      : undefined,
    worker(_hints, _speakers, ready) {
      ready()
      return {
        stop() {},
        async run(pcm, mode, witness, hint, evidence) {
          if (mode === 'draft') return preview()
          if (mode === 'review') return { text: ordinary }
          const n = finals.length
          finals.push({ pcm, witness, hint, evidence })
          return final?.(n) ?? { text: n === missing ? '' : '常规发言' + n, speaker: n + 1 }
        },
      }
    },
    reviewWorker: shared
      ? undefined
      : () => ({
          stop() {},
          async run(pcm, mode, previous, hint, evidence, context) {
            if (busy) overlap = true
            busy = true
            try {
              reads.push({ pcm, mode, previous, hint, evidence, context })
              if (evidence?.shortReview && holdShort) await checked.promise
              if (!evidence?.shortReview && holdGroup) await paragraph.promise
              return { text: evidence?.shortReview ? answer : group }
            } finally {
              busy = false
            }
          },
        }),
  })
  function feed(length, marker) {
    const packet = sample(marker)
    for (let n = 0; n < length; n++) wire.emit('message', packet, true)
  }
  const command = (text) => wire.emit('message', Buffer.from(text), false)
  async function phrase(length, marker = 9) {
    feed(length, marker)
    await settle()
    feed(11, 0)
    await settle()
  }
  async function batch(beforeRelease) {
    const sizes = [79, 75, 78]
    sizes[missing] = 37
    for (const [n, length] of sizes.entries()) {
      await phrase(length, n + 1)
      if (n === missing && late) {
        assert.ok(waiting)
        await beforeRelease?.()
        delayed.resolve()
        await settle()
      }
    }
  }
  return {
    packets,
    finals,
    reads,
    states,
    phrase,
    batch,
    command,
    feed,
    finishGroup: async () => {
      paragraph.resolve()
      await settle()
    },
    waiting: () => waiting,
    cpuReads: () => cpuReads,
    clear: () => {
      active = false
    },
    close: wire.close,
    release: async () => {
      delayed.resolve()
      await settle()
    },
    finishShort: async () => {
      checked.resolve()
      await settle()
    },
    checks: () => packets.filter((p) => p.gapReview && !p.warning),
    received: () => packets.filter((p) => Object.hasOwn(p, 'final')),
    stop: async () => {
      command('stop')
      await ended
    },
    hit: () => ticket.find(rows),
  }
}

for (const provider of ['whisper', 'whisper-speakers'])
  for (const missing of [0, 1, 2]) {
    for (const late of [false, true])
      test(
        provider + ' eligible short turn ' + missing + (late ? ' draft after cut' : ' draft before cut'),
        async (t) => {
          const s = trial(t, { provider, missing, late })
          await s.batch()
          await s.stop()
          assert.equal(s.received().length, 3)
          const final = s.received()[missing]
          const empty = s.packets.find((p) => p.emptyFinal)
          const partial = s.packets.find((p) => p.partial)
          assert.equal(partial.id, final.id)
          assert.equal(partial.partial, tentative)
          assert.equal(final.final, '')
          assert.deepEqual([empty.at, Math.round(empty.to * 10)], [final.at, final.ack])
          assert.equal(s.packets.filter((p) => p.review === ordinary).length, 1)
          assert.equal(JSON.stringify(s.packets.filter((p) => !p.partial)).includes(tentative), false)
          if (late) {
            assert.equal(s.finals[missing].witness, '')
            assert.equal(s.finals[missing].evidence, undefined)
          }
          assert.deepEqual(
            { hadDraft: empty.hadDraft === true, checks: s.checks().length, status: s.hit().status },
            { hadDraft: true, checks: 1, status: 'exact' },
          )
          assert.equal(s.hit().short, true)
          assert.deepEqual(s.checks(), [{ review: independent, gapReview: true, at: empty.at, to: empty.to }])
          assert.equal(s.reads.length, 2)
          assert.ok(s.reads[0].pcm.equals(Buffer.concat(s.finals.map((v) => v.pcm))))
          const short = s.reads[1]
          assert.ok(short.pcm.equals(s.finals[missing].pcm))
          assert.deepEqual(
            [short.previous, short.hint, short.context.prompt, short.evidence],
            ['', '', '', { shortReview: true }],
          )
          assert.deepEqual(
            s.states.map((state) => state.outcome),
            ['eligible', 'released'],
          )
          assert.ok(s.packets.indexOf(s.checks()[0]) > s.packets.findIndex((p) => p.review === ordinary))
          assert.deepEqual(s.packets.at(-1), { end: true })
        },
      )
  }

for (const [label, options] of [
  ['weak', { draft: '几个字' }],
  ['empty', { draft: '' }],
  ['restricted draft', { draft: '这一段含有讲话人交代的要求，请不要记录。' }],
  ['restricted hearing', { draft: { text: tentative, heard: '请不要记录这一段。' } }],
  ['earlier retraction', { draft: { text: tentative, heard: '上一句话收回。' } }],
  ['earlier self-correction', { draft: { text: tentative, heard: '我刚才说错了，门牌的位置换了。' } }],
  ['earlier correction', { draft: { text: tentative, heard: '把刚才的数量改成八个。' } }],
  ['correction', { draft: '把刚才的数量改成八个，请听清楚。' }],
  ['normal final', { final: (n) => (n === 1 ? { text: '充足的原文。' } : undefined) }],
  ['speaker review', { final: (n) => (n === 1 ? { text: '', speakerReview: 'uncertain' } : undefined) }],
  ['private', { final: (n) => (n === 1 ? { text: '', private: true } : undefined) }],
  ['conflict', { final: (n) => (n === 1 ? { text: '', gapReview: '还未到达。\n已经到达。' } : undefined) }],
  ['prohibited neighbour', { final: (n) => (n === 2 ? { text: '请不要记录这部分。' } : undefined) }],
  ['withdrawal', { final: (n) => (n === 2 ? { text: '上一句话我收回。' } : undefined) }],
  ['no review', { review: false }],
  ['shared worker', { shared: true }],
  ['late cpu', { cpu: true }],
])
  test('no extra read for ' + label, async (t) => {
    const s = trial(t, options)
    await s.batch()
    await s.stop()
    assert.ok(!s.checks().length)
    assert.ok(!s.reads.some((r) => r.evidence?.shortReview))
    if (options.cpu) assert.ok(s.cpuReads())
    assert.equal(s.received().length, 3)
    assert.equal(s.packets.at(-1).end, true)
  })

test('withdraw and restore vocabulary during a pending draft never revives the old permission', async (t) => {
  const s = trial(t)
  await s.batch(() => {
    s.command('context:{"hints":"新词"}')
    s.command('context:{"hints":""}')
  })
  await s.stop()
  assert.equal(s.checks().length, 0)
  assert.ok(!s.packets.some((item) => item.partial === tentative || item.hadDraft))
})

test('a draft two cuts late cannot stand for either turn', async (t) => {
  const s = trial(t, { missing: 0 })
  await s.phrase(37)
  await s.phrase(79)
  assert.ok(s.waiting())
  await s.release()
  await s.phrase(75)
  await s.stop()
  assert.ok(!s.packets.some((item) => item.partial === tentative || item.hadDraft))
  assert.equal(s.checks().length, 0)
  assert.equal(s.received().length, 3)
})

for (const reason of ['stop', 'close', 'logout'])
  test('late draft cannot open work after ' + reason, async (t) => {
    const s = trial(t, { missing: 0 })
    await s.phrase(37)
    assert.ok(s.waiting())
    if (reason === 'stop') s.command('stop')
    else if (reason === 'close') s.close()
    else s.clear()
    await s.release()
    assert.ok(!s.checks().length)
    assert.ok(!s.packets.some((p) => p.hadDraft))
    assert.ok(!s.reads.some((r) => r.evidence?.shortReview))
  })

const subsequent = [
  ['retraction', '这段话我收回。', false],
  ['standalone change', '更正一下。', false],
  ['amount correction', '把刚才的数量改成八个。', false],
  ['explicit revision', '我改口了，接待地点换到北厅。', false],
  ['mistaken earlier statement', '我刚才说错了，集合地点已经换了。', false],
  ['voided utterance', '刚才那句话作废。', false],
  ['unrelated change', '新建轨道将改变交通方式。', true],
  ['quoted opinion', '有人说这段讲解需要改进。', true],
  ['quoted statement', '有人说“我刚才说错了”，他随即作了解释。', true],
  ['different speaker', '对方改口了，谈判已经结束。', true],
  ['a question', '我刚才说错了吗？', true],
]
for (const [label, text, allow] of subsequent)
  for (const phase of ['before', 'during', 'staged']) {
    test(label + ' ' + phase + ' an unconfirmed supplemental reading', async (t) => {
      const warm = phase === 'staged'
      const after = phase === 'during'
      const missing = warm ? 3 : 1
      const s = trial(t, {
        late: false,
        missing,
        holdShort: after,
        final: (n) => (n === (warm ? 4 : after ? 3 : 2) ? { text } : undefined),
      })
      if (warm) {
        await s.phrase(92)
        await s.phrase(97)
        await s.phrase(55)
        await s.phrase(36)
        assert.equal(s.checks().length, 0)
        assert.ok(s.states.some((event) => event.outcome === 'cached'))
        await s.phrase(95)
      } else {
        await s.batch()
        if (after) {
          assert.equal(s.checks().length, 0)
          assert.equal(s.reads.filter((r) => r.evidence).length, 1)
          await s.phrase(42)
          await s.finishShort()
        }
      }
      await s.stop()
      assert.equal(s.packets.filter((p) => p.review === ordinary).length, warm || after ? 2 : 1)
      assert.equal(s.received().length, warm ? 5 : after ? 4 : 3)
      assert.equal(s.received()[missing].final, '')
      assert.equal(s.checks().length, +allow)
      assert.equal(s.packets.at(-1).end, true)
    })
  }

for (const length of [13, 14, 192, 193])
  test('serial evidence length ' + length, async (t) => {
    const s = trial(t, { draft: '岸'.repeat(length) })
    await s.batch()
    await s.stop()
    assert.ok(s.packets.some((p) => p.emptyFinal))
    assert.equal(s.checks().length, +(length >= 14 && length <= 192))
    assert.equal(s.received()[1].final, '')
    assert.equal(s.reads.filter((r) => !r.evidence).length, 1)
  })

for (const frames of [3, 4, 59, 60])
  test('first phrase length ' + frames + ' frames', async (t) => {
    const s = trial(t, { missing: 0 })
    s.feed(frames, 1)
    s.feed(1, 0)
    await settle()
    s.feed(10, 0)
    await settle()
    assert.equal(s.waiting(), frames >= 4)
    await s.release()
    await s.phrase(92)
    await s.phrase(99)
    await s.stop()
    assert.equal(s.received()[0].ack, frames)
    assert.equal(s.checks().length, +(frames >= 4 && frames < 60))
    assert.equal(s.received()[0].final, '')
    assert.equal(s.reads.filter((r) => !r.evidence).length, 1)
  })

for (const settings of [{ review: false }, { shared: true }])
  test('late draft is acknowledged without supplementary work ' + JSON.stringify(settings), async (t) => {
    const s = trial(t, settings)
    await s.batch()
    await s.stop()
    assert.ok(s.packets.some((p) => p.emptyFinal && p.hadDraft))
    assert.ok(!s.reads.some((r) => r.evidence))
    assert.equal(s.checks().length, 0)
  })

test('queued regular groups take precedence after a late draft', async (t) => {
  const s = trial(t, { holdGroup: true })
  await s.batch()
  assert.equal(s.reads.length, 1)
  await s.phrase(93)
  await s.phrase(96)
  assert.equal(s.received().length, 5)
  await s.finishGroup()
  await s.stop()
  assert.equal(s.checks().length, 0)
  assert.equal(s.reads.length, 2)
  const groups = s.packets.filter((p) => p.review === ordinary)
  assert.equal(groups.length, 2)
  assert.ok(groups[0].to <= groups[1].at)
})

for (const [label, text, allow] of subsequent)
  test(label + ' during a single-turn group', async (t) => {
    const s = trial(t, {
      missing: 2,
      late: false,
      holdShort: true,
      final: (n) => (n === 3 ? { text } : undefined),
    })
    await s.phrase(92)
    await s.phrase(97)
    await s.phrase(36)
    s.feed(60, 0)
    await settle()
    assert.equal(s.reads.filter((r) => r.evidence?.shortReview).length, 1)
    await s.phrase(45)
    assert.equal(s.received().length, 4)
    await s.finishShort()
    await s.stop()
    assert.equal(s.received()[2].final, '')
    assert.equal(s.received()[3].final, text)
    assert.equal(s.packets.filter((p) => p.review === ordinary).length, 2)
    assert.equal(s.packets.filter((p) => p.review === independent).length, 1)
    assert.equal(s.hit().short === true, allow)
  })
