import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { listening } from '../server/listening.js'
import { connectSpeech } from '../server/speech.js'

const voice = Buffer.alloc(4800, 7)
const oldDraft = '这条步道向北延伸，一直通到湖边的云雀展厅。'
const newDraft = '我们沿着石板小路向前走，很快就能到达下一站。'
const reset = { hints: '', custom: '' }

function session(t, { provider = 'whisper-speakers', first = oldDraft, wait = false, hints = '云雀展厅' } = {}) {
  const client = new EventEmitter()
  const events = [], calls = []
  const gate = {}
  const blocked = wait && new Promise((resolve) => { gate.release = resolve })
  let terms = [], drafts = 0
  client.readyState = 1
  client.send = (s) => events.push(JSON.parse(s))
  client.close = () => {
    if (client.readyState === 1) {
      client.readyState = 3
      client.emit('close')
    }
  }
  t.after(() => {
    gate.release?.()
    client.close()
  })
  connectSpeech(client, {}, provider, hints, undefined, {
    preview: true, rehearsal: true,
    worker(_initial, _speakers, ready) {
      ready()
      return {
        stop() {},
        setContext(context) { terms = context.terms },
        async run(pcm, mode, previous, hint, gap, snapshot) {
          calls.push({ mode, previous, hint, gap, terms: snapshot?.terms ?? terms, frames: pcm.length / 4800 })
          if (mode === 'draft' && !drafts++) {
            if (blocked) await blocked
            return { text: first }
          }
          return { text: newDraft }
        },
      }
    },
  })
  const send = (s) => client.emit('message', Buffer.from(s), false)
  const context = (frame) => send('context:' + JSON.stringify(frame))
  context({ hints })
  return {
    context, calls, events,
    feed(n) { for (let j = 0; j < n; j++) client.emit('message', voice, true) },
    silence(n) { for (let j = 0; j < n; j++) client.emit('message', Buffer.alloc(4800), true) },
    partials: () => events.filter((item) => item.partial),
    async release() { gate.release(); await setImmediate() },
    async stop() {
      const done = once(client, 'close')
      send('stop')
      await done
      assert.ok(events.at(-1).end)
      return events.find((item) => 'final' in item)
    },
  }
}

for (const provider of ['whisper', 'whisper-speakers']) {
  test(provider + ' drops a late draft after hotwords change and change back', async (t) => {
    const s = session(t, { provider, wait: true })
    s.feed(5)
    await setImmediate()
    assert.ok(s.calls[0].terms.includes('云雀展厅'))
    s.context(reset)
    s.context({ hints: '云雀展厅' })
    await s.release()
    assert.deepEqual(s.partials(), [])
    s.feed(5)
    await setImmediate()
    assert.equal(s.calls[1].previous, '')
    assert.equal(s.partials().at(-1).partial, newDraft)
    const end = await s.stop()
    assert.equal(end.id, 'local-0')
    assert.equal(end.ack, 10)
    assert.equal(s.calls.at(-1).frames, 10)
  })
}

test('queued audio keeps its turn but does not start a withdrawn draft', async (t) => {
  const s = session(t)
  s.feed(5)
  s.context(reset)
  await setImmediate()
  assert.equal(s.calls.length, 0)
  s.feed(1)
  await setImmediate()
  assert.deepEqual(s.calls[0].terms, [])
  assert.equal(s.calls[0].frames, 6)
  assert.equal((await s.stop()).id, 'local-0')
})

test('a custom-only change clears old witnesses before the current turn seals', async (t) => {
  const s = session(t, { hints: '' })
  s.context({ hints: '', custom: '云雀展厅' })
  s.feed(5)
  await setImmediate()
  assert.deepEqual(s.calls[0].terms, ['云雀展厅'])
  assert.equal(s.partials()[0].partial, oldDraft)
  s.context(reset)
  const end = await s.stop()
  assert.equal(end.id, s.partials()[0].id)
  const final = s.calls.at(-1)
  assert.equal(final.previous, '')
  assert.equal(final.gap, undefined)
  assert.deepEqual(final.terms, [])
})

test('a newer public outline or a theme refresh keeps an in-flight draft', async (t) => {
  const s = session(t, { wait: true })
  s.feed(5)
  await setImmediate()
  s.context({ hints: '云雀展厅', recent: [{ text: '沿河散步。' }], outline: [{ label: '公园' }], theme: 'ink' })
  await s.release()
  assert.equal(s.partials()[0].partial, oldDraft)
  await s.stop()
  assert.equal(s.calls.at(-1).previous, oldDraft)
})

test('a stale private cue may suppress a final but must not send the obsolete text', async (t) => {
  const s = session(t, { wait: true, first: '不要记录接下来关于云雀展厅的说明。' })
  s.feed(5)
  await setImmediate()
  s.context(reset)
  await s.release()
  s.feed(5)
  await setImmediate()
  const end = await s.stop()
  assert.equal(end.private, true)
  assert.equal(end.final, '')
  assert.equal(s.partials().length, 1)
  assert.equal(s.partials()[0].private, true)
  assert.equal(JSON.stringify(s.events).includes('云雀展厅'), false)
})

test('a sealed final keeps its captured vocabulary, with no late provisional echo', async (t) => {
  const s = session(t, { wait: true })
  s.feed(5)
  await setImmediate()
  // Finish the local speaker-aware turn before the delayed decoder returns.
  s.silence(4)
  s.context(reset)
  await s.release()
  const end = await s.stop()
  assert.deepEqual(s.partials(), [])
  assert.equal(end.id, 'local-0')
  assert.deepEqual(s.calls.at(-1).terms, ['云雀展厅'])
})

test('a saved breath cannot restore previously cached spelling after withdrawal', async () => {
  const work = [], calls = [], results = []
  const l = listening({
    active: () => true, localPreview: true, preview: true, send: (e) => results.push(e),
    enqueue: (fn) => work.push(fn),
    async run(pcm, _mode, previous, hint) {
      calls.push({ n: pcm.length / 4800, previous, hint })
      return { text: calls.length === 1 ? oldDraft : newDraft }
    },
  })
  const feed = (n) => { for (let i = 0; i < n; i++) l.frame(voice) }
  feed(4)
  l.commit(Buffer.alloc(4800 * 4), 0, .4, 4)
  feed(4)
  await work.shift()()
  l.frame(Buffer.alloc(4800), false)
  feed(4)
  await work.shift()()
  assert.equal(calls.at(-1).hint, oldDraft)
  assert.ok(l.draftWitness() && l.gapWitness())
  l.resetAliases()
  assert.equal(l.draftWitness(), '')
  assert.equal(l.gapWitness(), undefined)
  feed(5)
  await work.shift()()
  assert.deepEqual(calls.at(-1), { n: 18, previous: '', hint: '' })
  assert.equal(results.at(-1).id, results[0].id)
})
