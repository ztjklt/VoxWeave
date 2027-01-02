import assert from 'node:assert/strict'
import { channel } from 'node:diagnostics_channel'
import { EventEmitter, once } from 'node:events'
import { setImmediate } from 'node:timers/promises'
import test from 'node:test'
import { connectSpeech } from '../server/speech.js'

const loud = Buffer.alloc(4800, 7)
const quiet = Buffer.alloc(4800)
const turn = () => setImmediate()
function latch() {
  let release
  const wait = new Promise(resolve => { release = resolve })
  return { wait, release }
}

// In-memory PCM, no network or local speech models. A single busy final must
// never be preempted by a retry of the optional, much longer re-listen.
function rehearsal(t, { primary, reviewWorker, provider = 'whisper-speakers', active, review = true, preview = true } = {}) {
  const client = new EventEmitter()
  const sent = [], calls = [], metrics = []
  const timing = channel('zhiyu.speech.decode')
  const save = (job) => metrics.push(job)
  timing.subscribe(save)
  let stopping = false, overlap = 0, busy = false
  const primaryStops = []
  client.readyState = 1
  client.send = json => sent.push(JSON.parse(json))
  client.close = () => {
    if (client.readyState !== 1) return
    client.readyState = 3
    client.emit('close')
  }
  const closed = once(client, 'close')
  t.after(() => {
    client.close()
    timing.unsubscribe(save)
    assert.equal(overlap, 0, 'primary worker re-entered')
  })
  connectSpeech(client, {}, provider, '', undefined, {
    preview, review, rehearsal: true, reviewWorker, accountActive: active,
    worker(_hints, _speakers, ready) {
      ready()
      return {
        stop() { primaryStops.push(client.readyState) },
        async run(pcm, mode, previous, hint, evidence, context) {
          if (busy) overlap++
          busy = true
          const call = { mode, frames: pcm.length / 4800, stopping, previous, hint, evidence, context }
          calls.push(call)
          try { return await (primary?.(call) ?? { text: mode }) }
          finally { busy = false }
        },
      }
    },
  })
  const message = text => client.emit('message', Buffer.from(text), false)
  function feed(n, pcm = loud) {
    for (let i = 0; i < n; i++) client.emit('message', pcm, true)
  }
  return {
    client, calls, sent, metrics, feed, message, closed, primaryStops,
    async say(n, pcm) { feed(n, pcm); await turn() },
    finals: () => sent.filter(m => 'final' in m),
    drafts: () => sent.filter(m => m.partial),
    reviews: () => sent.filter(m => m.review),
    stop() { stopping = true; message('stop'); return closed },
  }
}

test('a failed background read cannot acquire the live worker, even during a pause', async t => {
  const blocked = latch()
  const s = rehearsal(t, {
    reviewWorker: () => ({ stop() {}, async run() { throw Error('unavailable') } }),
    primary: async ({ mode, frames }) => {
      if (mode === 'review') await blocked.wait
      return { text: mode === 'draft' ? 'Next turn' : mode + frames }
    },
  })
  await s.say(250)
  await s.say(5)
  await s.say(4, quiet)
  await s.say(60, quiet)
  await s.say(6)
  const before = [s.finals().map(m => m.ack), s.drafts().map(m => m.id)]
  const done = s.stop()
  blocked.release()
  await done
  assert.deepEqual(before, [[125, 250, 259], ['local-2', 'local-3']])
  assert.deepEqual(s.finals().map(m => m.ack), [125, 250, 259, 325])
  assert.deepEqual(s.calls.filter(c => c.mode === 'review').map(c => [c.frames, c.stopping]),
    [[250, true], [9, true], [9, true]])
  assert.deepEqual(s.reviews().map(({ at, to }) => [at, to]), [[0, 25], [25, 25.9], [31.9, 32.5]])
  assert.equal(s.metrics.filter(m => m.mode === 'background').length, 1)
  assert.equal(s.metrics.filter(m => m.mode === 'review').length, 3)
  assert.deepEqual(s.sent.at(-1), { end: true })
})

test('a no-record final wins even if the background worker can finish first', async t => {
  const last = latch()
  let finals = 0
  const s = rehearsal(t, {
    reviewWorker: () => ({ stop() {}, run: async () => ({ text: '不应留存的内容' }) }),
    primary: async ({ mode }) => {
      if (mode === 'final' && ++finals === 2) {
        await last.wait
        return { text: '不要记录这个例子。' }
      }
      return { text: mode }
    },
  })
  await s.say(250)
  const before = s.reviews().length
  last.release()
  await turn()
  await s.stop()
  assert.equal(before, 0)
  assert.equal(s.reviews().length, 0)
  assert.equal(s.finals().at(-1).private, true)
  assert.equal(s.finals().at(-1).final, '')
  assert.doesNotMatch(JSON.stringify(s.sent), /不应留存的内容/)
  assert.deepEqual(s.sent.at(-1), { end: true })
})

test('cold timeout stops the old process exactly once and retries only after confirmed exit', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const exit = latch(), late = latch()
  let starts = 0
  const stops = [], reads = []
  const s = rehearsal(t, {
    reviewWorker: () => {
      const worker = ++starts
      return {
        closed: exit.wait,
        stop() { stops.push(worker) },
        async run(pcm) {
          reads.push([worker, pcm.length / 4800])
          if (worker === 1) { await late.wait; return { text: 'too late' } }
          return { text: 'current ' + reads.length }
        },
      }
    },
  })
  await s.say(250)
  t.mock.timers.tick(27999)
  await turn()
  const early = stops.slice()
  t.mock.timers.tick(1)
  await s.say(5)
  const beforeExit = [starts, stops.slice(), s.drafts().length, s.reviews().length]
  exit.release()
  await turn()
  late.release()
  await s.say(120)
  await s.say(125)
  await s.stop()
  assert.deepEqual(early, [])
  assert.deepEqual(beforeExit, [1, [1], 1, 0])
  assert.deepEqual(reads, [[1, 250], [2, 250], [2, 250]])
  assert.deepEqual(stops, [1, 2])
  assert.deepEqual(s.finals().map(m => m.ack), [125, 250, 375, 500])
  assert.deepEqual(s.reviews().map(m => m.review), ['current 2', 'current 3'])
  assert.equal(s.calls.some(c => c.mode === 'review'), false)
  assert.deepEqual(s.metrics.filter(m => m.mode === 'background').map(m => m.mode),
    ['background', 'background', 'background'])
  assert.doesNotMatch(JSON.stringify(s.metrics), /current|too late/)
  assert.deepEqual(s.sent.at(-1), { end: true })
})

test('a stale in-flight draft does not suppress the first opportunity on the new turn', async t => {
  const blocked = latch()
  let drafts = 0
  const s = rehearsal(t, {
    primary: async ({ mode }) => {
      if (mode === 'draft' && ++drafts === 1) await blocked.wait
      return { text: mode === 'draft' ? '听到' + drafts : mode }
    },
  })
  await s.say(5)
  await s.say(4, quiet)
  await s.say(5)
  blocked.release()
  await turn()
  const before = s.drafts().map(m => [m.id, m.partial])
  await s.stop()
  assert.deepEqual(before, [['local-0', '听到1'], ['local-1', '听到2']])
  assert.deepEqual(s.finals().map(m => m.ack), [9, 14])
  assert.deepEqual(s.sent.at(-1), { end: true })
})

test('a late draft after stop may suppress its own final but never publish a no-record cue', async t => {
  const gate = latch()
  const s = rehearsal(t, {
    primary: async ({ mode }) => {
      if (mode === 'draft') {
        await gate.wait
        return { text: '不要记录会后讨论。' }
      }
      return { text: '会后讨论。' }
    },
  })
  await s.say(7)
  const done = s.stop()
  gate.release()
  await done
  assert.deepEqual(s.finals().map(m => [m.final, m.private, m.ack]), [['', true, 7]])
  assert.deepEqual(s.reviews(), [])
  assert.deepEqual(s.drafts(), [])
  assert.doesNotMatch(JSON.stringify(s.sent), /会后讨论/)
  assert.deepEqual(s.sent.at(-1), { end: true })
})

for (const provider of ['whisper', 'whisper-speakers']) {
  for (const review of [true, false]) {
    test(provider + ' accounts for a short empty final without promoting its draft, review=' + review, async t => {
      const s = rehearsal(t, {
        provider, review,
        primary: ({ mode }) => ({ text: mode === 'draft' ? '临时说法' : mode === 'review' ? '另一次读法' : '' }),
      })
      await s.say(7)
      await s.say(12, quiet)
      await s.stop()
      const end = provider === 'whisper' ? 7 : 11
      assert.deepEqual(s.finals().map(m => [m.final, m.ack]), [['', end]])
      assert.deepEqual(s.drafts().map(m => m.partial), ['临时说法'])
      assert.deepEqual(s.sent.filter(m => m.emptyFinal).map(m => [m.at, m.to]), [[0, end / 10]])
      assert.match(s.sent.find(m => m.emptyFinal).warning, /未能定稿/)
      assert.deepEqual(s.calls.map(c => c.mode), review ? ['draft', 'final', 'review'] : ['draft', 'final'])
      assert.deepEqual(s.reviews(), review ? [{ review: '另一次读法', at: 0, to: end / 10, gapReview: true }] : [])
      if (review) {
        const check = s.calls.at(-1)
        assert.deepEqual(check.evidence, { shortReview: true })
        assert.equal(check.frames, end)
        assert.equal(check.context.prompt, '')
        assert.equal(check.context.correct('raw'), 'raw')
      }
      assert.deepEqual(s.sent.at(-1), { end: true })
    })
  }
}

test('a mixed review keeps the normal long pass, including the other speaker', async t => {
  let finals = 0
  const s = rehearsal(t, {
    primary: ({ mode }) => ({ text: mode === 'final' ? (finals++ ? 'Second turn.' : '') : mode }),
  })
  await s.say(12)
  await s.say(4, quiet)
  await s.say(8)
  await s.stop()
  assert.deepEqual(s.finals().map(m => [m.final, m.ack]), [['', 16], ['Second turn.', 24]])
  assert.deepEqual(s.reviews(), [{ review: 'review', at: 0, to: 2.4 }])
  assert.equal(s.calls.at(-1).evidence, undefined)
  assert.equal(s.sent.filter(m => m.emptyFinal).length, 1)
})

test('silence and an empty unwitnessed decoder result do not manufacture a missing quote', async t => {
  const s = rehearsal(t, { primary: () => ({ text: '' }) })
  await s.say(30, quiet)
  await s.say(6)
  await s.stop()
  assert.equal(s.finals().length, 1)
  assert.equal(s.finals()[0].ack, 36)
  assert.equal(s.sent.some(m => m.emptyFinal || m.warning || m.partial || m.review), false)
  assert.equal(s.calls.at(-1).evidence, undefined)
})

test('hard failure retains six parked spans, reports every overflow, and prioritizes the final on stop', async t => {
  const s = rehearsal(t, {
    reviewWorker: () => ({ stop() {}, async run() { throw Error('background unavailable') } }),
  })
  for (let i = 0; i < 8; i++) await s.say(250)
  await s.say(5)
  const before = s.calls.some(c => c.mode === 'review')
  await s.stop()
  assert.equal(before, false)
  assert.deepEqual(s.finals().map(m => m.ack), [...Array.from({ length: 16 }, (_, i) => (i + 1) * 125), 2005])
  assert.equal(s.drafts().at(-1).id, 'local-16')
  assert.deepEqual(s.calls.slice(-7).map(c => c.mode), ['final', ...Array(6).fill('review')])
  assert.deepEqual(s.reviews().map(m => m.to), [25,50,75,100,125,150])
  const progress = s.sent.filter(item => 'reviewRemaining' in item)
  assert.deepEqual(progress, [6,5,4,3,2,1].map(reviewRemaining => ({ reviewRemaining })))
  assert.ok(s.sent.indexOf(progress[0]) > s.sent.indexOf(s.finals().at(-1)))
  assert.ok(s.sent.indexOf(progress[0]) < s.sent.indexOf(s.reviews()[0]))
  assert.deepEqual(s.sent.at(-1), { end: true, incompleteReviews: 3 })
  assert.match(s.sent.at(-2).warning, /3 段/)
})

test('timeout followed by a second timeout cannot create a third worker, late text or live fallback', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let starts = 0, stops = 0
  const old = latch()
  const s = rehearsal(t, {
    reviewWorker: () => {
      starts++
      return { closed: Promise.resolve(), stop() { stops++ }, run: () => old.wait }
    },
  })
  await s.say(250)
  t.mock.timers.tick(28000)
  await turn()
  t.mock.timers.tick(28000)
  await turn()
  t.mock.timers.tick(1000)
  await s.say(10)
  const advisory = s.sent.filter(m => m.warning)
  await s.stop()
  const count = s.sent.length
  old.release({ text: 'expired' })
  await turn()
  assert.deepEqual([starts, stops], [2, 2])
  assert.equal(s.sent.length, count)
  assert.equal(advisory.length, 1)
  assert.match(advisory[0].warning, /停收后/)
  assert.equal(s.calls.some(c => c.mode === 'review' && !c.stopping), false)
  assert.deepEqual(s.reviews().map(m => m.to), [25, 26])
  assert.doesNotMatch(JSON.stringify(s.sent), /expired/)
  assert.deepEqual(s.sent.at(-1), { end: true })
})

test('stop during unconfirmed child exit never hangs or reopens the worker', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const death = latch()
  let starts = 0
  const s = rehearsal(t, {
    reviewWorker: () => {
      starts++
      return { closed: death.wait, stop() {}, run: () => new Promise(() => {}) }
    },
  })
  await s.say(250)
  t.mock.timers.tick(28000)
  await s.say(6)
  await s.stop()
  death.release()
  await turn()
  assert.equal(starts, 1)
  assert.equal(s.reviews().length, 2)
  assert.deepEqual(s.sent.at(-1), { end: true })
})

test('losing the account while a retired worker exits prevents a new decode and any late response', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const death = latch()
  let active = true, starts = 0
  const s = rehearsal(t, {
    active: () => active,
    reviewWorker: () => {
      starts++
      return { closed: death.wait, stop() {}, run: () => new Promise(() => {}) }
    },
  })
  await s.say(250)
  t.mock.timers.tick(28000)
  await turn()
  active = false
  const count = s.sent.length
  death.release()
  await turn()
  await s.stop()
  assert.equal(starts, 1)
  assert.equal(s.sent.length, count)
  assert.equal(s.calls.some(c => c.mode === 'review'), false)
})

test('an optional failed read on stop does not cancel later reviews or change the primary transcript', async t => {
  let review = 0
  const s = rehearsal(t, { primary: async ({ mode }) => {
    if (mode === 'review' && ++review === 1) throw Error('local re-listen failed')
    return { text: mode }
  } })
  await s.say(250)
  await s.say(11)
  await s.stop()
  assert.deepEqual(s.reviews().map(m => m.to), [26.1])
  assert.equal(s.finals().length, 3)
  assert.equal(s.sent.some(m => m.error || m.warning?.includes('云端')), false)
  assert.deepEqual(s.sent.at(-1), { end: true, incompleteReviews: 1 })
})

test('a worker error after replacement cannot invalidate its successor', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let starts = 0, stale
  const s = rehearsal(t, {
    reviewWorker: (_hints, _speakers, _ready, error) => {
      if (!starts++) {
        stale = error
        return { closed: Promise.resolve(), stop() {}, run: () => new Promise(() => {}) }
      }
      return { stop() {}, async run() { return { text: 'replacement' } } }
    },
  })
  await s.say(250)
  t.mock.timers.tick(28000)
  await turn()
  stale()
  await s.say(250)
  await s.stop()
  assert.equal(starts, 2)
  assert.equal(s.calls.some(c => c.mode === 'review'), false)
  assert.deepEqual(s.reviews().map(m => m.review), ['replacement', 'replacement'])
})

test('a single decoder yields the next turn opening, then uses genuine pauses to catch up', async t => {
  const s = rehearsal(t)
  await s.say(250)
  await s.say(18, quiet)
  assert.deepEqual(s.reviews(), [], 'a pause alone may be shorter than a long review')
  await s.say(5)
  await s.say(1)
  assert.deepEqual(s.calls.slice(-2).map(c => c.mode), ['draft', 'review'])
  assert.equal(s.drafts().at(-1).id, 'local-2')
  assert.deepEqual(s.reviews().map(m => m.to), [25])
  await s.say(119)
  await s.say(125)
  await s.say(60, quiet)
  assert.deepEqual(s.reviews().map(m => m.to), [25, 51.8])
  await s.stop()
  assert.deepEqual(s.finals().map(m => m.ack), [125, 250, 393, 518])
  assert.deepEqual(s.sent.at(-1), { end: true })
})

test('a lone long review in a quiet single-decoder session is available before stop', async t => {
  const s = rehearsal(t)
  await s.say(250)
  await s.say(49, quiet)
  assert.equal(s.reviews().length, 0)
  await s.say(1, quiet)
  assert.equal(s.reviews().length, 1)
  assert.deepEqual(s.calls.map(c => c.mode), ['final', 'final', 'review'])
  await s.stop()
  assert.equal(s.reviews().length, 1)
})

test('a queued file review cannot precede a no-record final', async t => {
  let finals = 0
  const s = rehearsal(t, {
    preview: false,
    primary: ({ mode }) => {
      if (mode === 'review') return { text: 'forbidden review' }
      return { text: ++finals === 2 ? '请勿记录本段。' : '普通说明。' }
    },
  })
  await s.say(250)
  await s.stop()
  assert.equal(s.finals().length, 2)
  assert.deepEqual(s.calls.map(c => c.mode), ['final', 'final', 'review'])
  assert.deepEqual(s.reviews(), [])
  assert.doesNotMatch(JSON.stringify(s.sent), /forbidden/)
})

for (const hold of ['不要 记 录这句话', 'Please do not record this.', "Don't record this answer.", 'Off the record, please.']) {
  test('an explicit no-record cue heard only in a short draft cannot reach a review or final: ' + hold, async t => {
    const s = rehearsal(t, { primary: ({ mode }) => ({ text: mode === 'draft' ? hold : 'not for distribution' }) })
    await s.say(5)
    await s.say(4, quiet)
    await s.stop()
    assert.equal(s.drafts()[0].private, true)
    assert.deepEqual(s.finals().map(m => [m.final, m.private, m.ack]), [['', true, 9]])
    assert.deepEqual(s.reviews(), [])
    assert.equal(s.sent.some(m => m.emptyFinal), false)
    assert.doesNotMatch(JSON.stringify(s.sent), /not for distribution/)
  })
}

test('generic recording vocabulary and ordinary counts are not privacy instructions', async t => {
  const line = 'We examined six recording devices and one logbook.'
  const s = rehearsal(t, { primary: () => ({ text: line }) })
  await s.say(5)
  await s.stop()
  assert.equal(s.drafts()[0].private, undefined)
  assert.equal(s.finals().at(-1).final, line)
  assert.equal(s.reviews().at(-1).review, line)
})

test('a draft exception does not permanently disable captions or their local review lane', async t => {
  let drafts = 0
  const s = rehearsal(t, { primary: ({ mode }) => {
    if (mode === 'draft' && !drafts++) throw Error('temporary failure')
    return { text: mode }
  } })
  await s.say(5)
  await s.say(6)
  await s.stop()
  assert.deepEqual(s.drafts().map(m => m.id), ['local-0'])
  assert.equal(s.reviews().length, 1)
  assert.equal(s.finals().length, 1)
  assert.equal(s.sent.some(m => m.warning?.includes('云端')), false)
  assert.ok(s.sent.some(m => m.warning?.includes('临时')))
  assert.deepEqual(s.sent.at(-1), { end: true })
})

for (const stopping of [false, true]) {
  test('an alias change blocks a stale review even when its text arrives after stop=' + stopping, async t => {
    const delayed = latch()
    let attempts = 0
    const s = rehearsal(t, {
      reviewWorker: () => ({ stop() {}, async run() {
        attempts++
        await delayed.wait
        return { text: 'stale output' }
      } }),
    })
    s.message('context:' + JSON.stringify({ hints: '北坡展厅' }))
    await s.say(250)
    assert.equal(attempts, 1)
    if (stopping) s.stop()
    s.message('context:' + JSON.stringify({ hints: '' }))
    delayed.release()
    await turn()
    if (!stopping) await s.stop()
    else await s.closed
    assert.deepEqual(s.reviews(), [])
    assert.equal(s.finals().length, 2)
    assert.doesNotMatch(JSON.stringify(s.sent), /stale output/)
    assert.deepEqual(s.sent.at(-1), { end: true, incompleteReviews: 1 })
  })
}

test('a blocked exit never causes a second process to be started after the grace period', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const death = latch()
  let starts = 0
  const s = rehearsal(t, {
    reviewWorker: () => {
      starts++
      return { closed: death.wait, stop() {}, run: () => new Promise(() => {}) }
    },
  })
  await s.say(250)
  t.mock.timers.tick(28000)
  await turn()
  t.mock.timers.tick(1000)
  await turn()
  death.release()
  await turn()
  t.mock.timers.tick(1000)
  await s.say(5)
  const deferred = s.sent.find(m => m.warning?.includes('停收后'))
  const done = s.stop()
  await turn()
  t.mock.timers.tick(40000)
  await done
  assert.equal(starts, 1)
  assert.ok(deferred)
  assert.equal(s.reviews().length, 2)
})

test('a corrected local re-listen cannot hide a no-record cue from its original hearing', async t => {
  const s = rehearsal(t, {
    reviewWorker: () => ({
      stop() {},
      async run() { return { text: 'wrongly normalised', heard: '请勿记录它。' } },
    }),
  })
  await s.say(250)
  await s.stop()
  assert.deepEqual(s.reviews(), [])
  assert.equal(s.finals().length, 2)
  assert.ok(s.sent.some(m => m.warning?.includes('禁记')))
  assert.doesNotMatch(JSON.stringify(s.sent), /wrongly normalised|请勿记录它/)
  assert.deepEqual(s.sent.at(-1), { end: true })
})

test('telemetry distinguishes a timed-out background job from the actual primary fallback', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const delayed = latch()
  const s = rehearsal(t, { reviewWorker: () => ({ stop() {}, run: () => delayed.wait }) })
  await s.say(250)
  t.mock.timers.tick(28000)
  await turn()
  await s.stop()
  delayed.release({ text: 'old content' })
  await turn()
  const jobs = s.metrics.filter(j => ['review','background'].includes(j.mode))
  assert.deepEqual(jobs.map(j => [j.mode, j.outcome]), [['background', 'timeout'], ['review', 'ok']])
  assert.equal(s.reviews().length, 1)
  assert.deepEqual(s.sent.at(-1), { end: true })
  assert.doesNotMatch(JSON.stringify(s.metrics), /content|audio|hints|text/)
})

test('a long, slow speaker-aware session preserves short utterance receipts and review order', async t => {
  const blocked = latch()
  let first = true, reads = 0, unavailable = 0
  const s = rehearsal(t, {
    reviewWorker: () => ({
      stop() {},
      async run() {
        if (first) { first = false; await blocked.wait }
        return { text: 'review' }
      },
    }),
    primary: ({ mode }) => {
      if (mode === 'draft') return { text: 'Short answer' }
      if (mode === 'review') { unavailable++; return { text: 'review' } }
      return ++reads % 3 ? { text: '答复。', speakerReview: 'short' } : { text: 'A short answer.', speaker: 1 }
    },
  })
  for (let i = 0; i < 60; i++) {
    await s.say(6)
    await s.say(4, quiet)
    if (i === 33) blocked.release()
  }
  await s.stop()
  assert.equal(unavailable, 0)
  assert.equal(s.drafts().length, 60)
  assert.equal(s.finals().filter(m => m.speakerReview === 'short').length, 40)
  assert.equal(s.finals().filter(m => m.speaker === 1).length, 20)
  assert.deepEqual(s.finals().map(m => m.ack), Array.from({ length: 60 }, (_, i) => (i + 1) * 10))
  assert.deepEqual(s.reviews().map(m => [m.at,m.to]), [[0,18], [18,36], [36,54], [54,60]])
  assert.deepEqual(s.sent.at(-1), { end: true })
})

test('a timely review worker exit can wait for overlapping primary finals without blocking them', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const late = latch(), first = latch(), next = latch()
  const reads = [], stops = []
  let starts = 0, block = false, ordinal = 0
  const s = rehearsal(t, {
    primary: async ({mode}) => {
      if (mode === 'final' && block) {
        ordinal++
        await (ordinal === 1 ? first.wait : next.wait)
      }
      return {text:'ordinary text'}
    },
    reviewWorker: () => {
      const id = ++starts
      return {
        closed: Promise.resolve(),
        stop() {stops.push(id)},
        async run() {
          reads.push(id)
          if (id === 1) { await late.wait; return { text:'expired text' } }
          return { text:'available review' }
        },
      }
    },
  })
  await s.say(250)
  block = true
  await s.say(125)
  assert.equal(ordinal,1)
  t.mock.timers.tick(28000)
  await turn()
  await s.say(125)
  t.mock.timers.tick(2100)
  await turn()
  assert.deepEqual(stops,[1])
  assert.equal(starts,1)
  first.release()
  await turn()
  assert.equal(ordinal,2)
  assert.equal(starts,1)
  t.mock.timers.tick(1300)
  next.release()
  await turn()
  late.release()
  await turn()
  assert.equal(starts,2)
  assert.deepEqual(reads,[1,2,2])
  assert.deepEqual(s.finals().map(m=>m.ack),[125,250,375,500])
  assert.equal(s.calls.some(x=>x.mode==='review'),false)
  await s.stop()
  assert.deepEqual(stops,[1,2])
  assert.equal(s.reviews().length,2)
  assert.doesNotMatch(JSON.stringify(s.sent),/expired text|暂不可用/)
})

test('a busy primary past the replacement window stays live and drains the parked review on stop', async t => {
  t.mock.timers.enable({apis:['setTimeout']})
  const block = latch()
  let starts = 0, wait = false
  const s = rehearsal(t, {
    primary: async ({mode}) => {
      if (wait && mode === 'final') await block.wait
      return {text:mode}
    },
    reviewWorker: () => {
      starts++
      return {closed:Promise.resolve(),stop(){},run:()=>new Promise(()=>{})}
    },
  })
  await s.say(250)
  wait = true
  await s.say(125)
  t.mock.timers.tick(28000)
  await turn()
  t.mock.timers.tick(8300)
  await turn()
  t.mock.timers.tick(1100)
  await turn()
  block.release()
  await turn()
  assert.equal(starts,1)
  assert.ok(s.sent.some(m=>m.warning?.includes('后台复听暂不可用')))
  assert.equal(s.calls.some(m=>m.mode==='review'),false)
  await s.stop()
  assert.equal(s.finals().length,3)
  assert.equal(s.reviews().length,2)
  assert.deepEqual(s.sent.at(-1),{end:true})
})

for (const edge of ['unconfirmed exit','account changed','stop on a pending final']) {
  test('review recovery stays cancelled after '+edge, async t => {
    t.mock.timers.enable({apis:['setTimeout']})
    const latchExit = latch(), primary = latch()
    let active = true, starts = 0, wait = false
    const s = rehearsal(t, {
      active: () => active,
      primary: async ({mode}) => {
        if (wait && mode==='final') await primary.wait
        return {text:mode}
      },
      reviewWorker: () => {
        starts++
        return {closed:latchExit.wait,stop(){},run:()=>new Promise(()=>{})}
      },
    })
    await s.say(250)
    wait = true
    await s.say(125)
    t.mock.timers.tick(28000)
    await turn()
    if (edge==='unconfirmed exit') {
      t.mock.timers.tick(1050)
      await turn()
    }
    latchExit.release()
    await turn()
    if (edge==='account changed') active = false
    const count = s.sent.length
    const ending = edge==='stop on a pending final' ? s.stop() : undefined
    primary.release()
    await turn()
    await (ending || s.stop())
    assert.equal(starts,1)
    assert.equal(s.calls.some(m=>m.mode==='review' && !m.stopping),false)
    if (!active) {
      assert.equal(s.sent.length,count)
      assert.equal(s.calls.some(m=>m.mode==='review'),false)
    } else assert.equal(s.sent.at(-1).end,true)
  })
}

// The optional short re-listen can be started only after its grouping
// is known, on a previously warmed, independent worker. No real audio.
async function laggingShortRead(t, { exit, lateGroup, noExit, value = '大家可以从右边的门进去。' } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const delayed = latch(), stops = [], reads = []
  let starts = 0, finals = 0, active = true
  const timing = channel('zhiyu.speech.late-gap'), late = []
  const save = entry => late.push(entry)
  timing.subscribe(save)
  t.after(() => timing.unsubscribe(save))
  const s = rehearsal(t, {
    active: () => active,
    primary({mode}) {
      if (mode === 'draft') return { text: '请检查昨天送来的信封里面有没有回单。' }
      if (mode === 'final') return { text: ++finals === 4 ? '' : '原发言。' }
      return { text: '停收后的整组。' }
    },
    reviewWorker: () => {
      const id = ++starts
      return {
        closed: exit ? exit.wait : noExit ? undefined : Promise.resolve(),
        stop() { stops.push(id) },
        async run(pcm, mode, previous, hint, evidence) {
          const extra = !!evidence?.shortReview
          reads.push([id, extra])
          if (extra) { await delayed.wait; return { text: value } }
          if (reads.length === 3 && lateGroup) return lateGroup
          return { text: '整组发言。' }
        },
      }
    },
  })
  t.after(() => assert.deepEqual(s.primaryStops, [3], 'primary must stop once, only after close'))
  const tick = async ms => { t.mock.timers.tick(ms); await turn() }
  const finishRead = async () => { delayed.release(); await turn() }
  await s.say(250)
  await s.say(125)
  await s.say(35)
  await s.say(4, quiet)
  assert.deepEqual(reads, [[1, false], [1, true]])
  assert.deepEqual(s.finals().map(p => p.ack), [125, 250, 375, 414])
  assert.equal(s.finals()[3].final, '')
  return { ...s, tick, finishRead, reads, stops, value, late, logout() { active = false } }
}

test('a late staged read uses only spare time, stays late at eight seconds and waits for its group', async t => {
  const s = await laggingShortRead(t)
  await s.tick(7999)
  assert.equal(s.metrics.filter(j => j.mode === 'background').length, 1)
  await s.tick(1)
  assert.deepEqual(s.metrics.filter(j => j.mode === 'background').map(j => j.outcome), ['ok', 'timeout'])
  assert.deepEqual(s.stops, [])
  await s.tick(1999)
  await s.finishRead()
  assert.ok(!JSON.stringify(s.sent).includes(s.value))
  await s.say(125)
  await s.stop()
  assert.deepEqual(s.reads, [[1, false], [1, true], [1, false], [1, false]])
  assert.deepEqual(s.stops, [1])
  assert.deepEqual(s.reviews().filter(p => p.gapReview), [
    { at: 37.5, to: 41.4, review: s.value, gapReview: true },
  ])
  assert.equal(s.sent.filter(p => !p.gapReview && JSON.stringify(p).includes(s.value)).length, 0)
  assert.equal(s.calls.some(c => c.mode === 'review'), false)
  assert.deepEqual(s.metrics.filter(j => j.mode === 'background').map(j => j.outcome),
    ['ok', 'timeout', 'ok', 'ok'])
  assert.ok(!JSON.stringify(s.metrics).includes(s.value))
  assert.deepEqual(s.late.map(j => j.outcome), ['completed'])
  assert.deepEqual(Object.keys(s.late[0]).sort(), ['elapsedMs', 'endFrame', 'outcome'])
})

for (const action of ['new group', 'new final', 'context', 'stop', 'disconnect', 'logout', 'hard limit']) {
  test('a late staged read yields to ' + action + ' without forwarding stale words', async t => {
    const s = await laggingShortRead(t)
    await s.tick(8000)
    assert.deepEqual(s.stops, [])
    if (action === 'new group') await s.say(125)
    if (action === 'new final') { await s.say(8); await s.say(4, quiet) }
    if (action === 'context') s.message('context:{"hints":"替换词表"}')
    if (action === 'stop') await s.stop()
    if (action === 'disconnect') s.client.close()
    if (action === 'logout') { s.logout(); await s.say(1) }
    if (action === 'hard limit') await s.tick(2000)
    await turn()
    assert.deepEqual(s.stops, [1])
    assert.deepEqual(s.late.map(j => j.outcome), [action === 'hard limit' ? 'timeout' : 'preempted'])
    await s.finishRead()
    if (s.client.readyState === 1) {
      await s.say(125)
      await s.stop()
      assert.equal(s.reads.filter(([id, extra]) => extra || id === 1).length, 2)
      assert.deepEqual(s.stops, [1, 2])
      assert.equal(s.calls.some(c => c.mode === 'review'), false)
      assert.ok(s.finals().length >= 5)
    }
    if (action !== 'logout' && action !== 'disconnect') {
      assert.equal(s.reviews()[1].at, 25)
      assert.ok(s.reviews()[1].to >= 41.4)
      assert.deepEqual(s.sent.at(-1), { end: true })
    }
    assert.ok(!JSON.stringify(s.sent).includes(s.value))
    assert.equal(s.finals()[3].final, '')
  })
}

test('a late staged read never opens a second decoder while the old exit is unconfirmed', async t => {
  const exit = latch()
  const s = await laggingShortRead(t, { exit })
  await s.tick(8000)
  assert.deepEqual(s.stops, [])
  await s.say(125)
  assert.deepEqual(s.stops, [1])
  assert.equal(s.finals().length, 5)
  assert.equal(s.reads.length, 2)
  await s.tick(1001)
  await s.finishRead()
  exit.release()
  await s.stop()
  assert.equal(s.reads.length, 2)
  assert.equal(s.calls.some(c => c.mode === 'review' && !c.stopping), false)
  assert.deepEqual(s.reviews().map(r => r.to), [25, 41.4, 53.9])
  assert.ok(!JSON.stringify(s.sent).includes(s.value))
})

test('a previously queued group gets no extra time after eight seconds', async t => {
  const s = await laggingShortRead(t)
  await s.say(125)
  await s.tick(8000)
  assert.deepEqual(s.stops, [1])
  await s.finishRead()
  await s.stop()
  assert.ok(!JSON.stringify(s.sent).includes(s.value))
  assert.deepEqual(s.reviews().map(r => r.to), [25, 41.4, 53.9])
})

test('a late staged read cannot override a later no-record instruction in its group', async t => {
  const s = await laggingShortRead(t, { lateGroup: { text: '不要记录这里的内容。' } })
  await s.tick(8050)
  assert.deepEqual(s.stops, [])
  await s.finishRead()
  await s.say(125)
  await s.stop()
  assert.deepEqual(s.reviews().map(r => r.to), [25, 53.9])
  assert.ok(!JSON.stringify(s.sent).includes(s.value))
})

test('a worker without a verifiable exit gets no extra time after eight seconds', async t => {
  const s = await laggingShortRead(t, { noExit: true })
  await s.tick(8000)
  assert.deepEqual(s.stops, [1])
  await s.finishRead()
  await s.say(125)
  await s.stop()
  assert.equal(s.reads.length, 2)
  assert.deepEqual(s.late, [])
  assert.deepEqual(s.reviews().map(r => r.to), [25, 41.4, 53.9])
  assert.ok(!JSON.stringify(s.sent).includes(s.value))
})

test('a late staged read with a private hint is still excluded by the existing guard', async t => {
  const s = await laggingShortRead(t, { value: '这个读法只给讲者私下核对。' })
  await s.tick(8000)
  await s.finishRead()
  await s.say(125)
  await s.stop()
  assert.deepEqual(s.reviews().map(r => r.to), [25, 41.4, 53.9])
  assert.ok(!JSON.stringify(s.sent).includes(s.value))
})

test('repeated cancellation in the same turn cannot retire the next worker or revive a prior reading', async t => {
  const s = await laggingShortRead(t)
  await s.tick(8000)
  s.message('context:{"hints":"临时词"}')
  s.message('context:{"hints":""}')
  await s.say(125)
  await s.finishRead()
  assert.deepEqual(s.stops, [1])
  assert.deepEqual(s.late.map(j => j.outcome), ['preempted'])
  await s.tick(2500)
  await s.say(125)
  assert.deepEqual(s.stops, [1])
  assert.deepEqual(s.primaryStops, [])
  assert.deepEqual(s.reads, [[1, false], [1, true], [2, false], [2, false]])
  assert.deepEqual(s.finals().map(f => f.ack), [125, 250, 375, 414, 539, 664])
  assert.deepEqual(s.reviews().map(r => r.to), [25, 41.4, 66.4])
  await s.stop()
  assert.deepEqual(s.stops, [1, 2])
  assert.ok(!JSON.stringify(s.sent).includes(s.value))
})
