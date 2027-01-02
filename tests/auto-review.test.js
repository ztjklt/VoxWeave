// Standalone offline checks. Only evaluate the named pure fragments and queue.
// Never import the app, start real timers, or supply any network capability.
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'

const read = file => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
function part(file, from, to) {
  const code = read(file)
  const a = code.indexOf(from), b = to ? code.indexOf(to, a + 1) : code.length
  assert.ok(a >= 0 && b > a, 'missing source anchor')
  return code.slice(a, b).replace(/^export /gm, '')
}
const evaluate = (code, vars = {}) => runInNewContext(code, vars, {
  contextCodeGeneration: { strings: false, wasm: false },
})
const canvas = 'engine/canvasFill.js'
const auto = 'autoPhoto.js'
const photo = { src: 'data:image/png;base64,AA==', author: 'F', license: 'CC0' }

function harness({ fastFailure, mode = 'auto' } = {}) {
  let live = { id: 'a', canvasFill: { photos: true, photoMode: mode, photoLimit: 2 }, photoJobs: [] }
  let committed = live, active = true, paused = false
  const requests = [], timers = new Set()
  const { createFillQueue } = evaluate(
    part(canvas, 'export function slotImage', '// Ref identities') +
    part(canvas, 'export function createFillQueue') + '\n;({ createFillQueue })', {
      AbortController,
      remainingImages: (limit, n) => Math.max(0, limit - n),
      setTimeout(fn) { timers.add(fn); return fn },
      clearTimeout(fn) { timers.delete(fn) },
      takeLivePhoto: (result, term, id, signal) =>
        result === photo && id === 'a' && term === 'topic' && !signal.aborted && signal === requests[0].signal,
      rememberPreview() {},
    })
  const queue = createFillQueue({
    read() {
      const session = committed
      const job = session.photoJobs.find(j => j.key === 'topic')
      return {
        session, paused, theme: 'ink', fresh: () => session === live,
        update(patch) { live = { ...live, ...patch } },
        items: !active || !session.canvasFill?.photos || job && !job.pending ? [] :
          [{ kind: 'photo', identity: 'slot', brief: 'topic', key: 'topic', job }],
      }
    },
    search(input) {
      return new Promise((resolve, reject) => {
        requests.push({ ...input, resolve, reject })
        if (fastFailure) reject(Error('synthetic'))
      })
    },
  })
  const commit = () => { committed = live; queue.sync() }
  const fire = () => {
    const [f] = timers
    assert.ok(timers.delete(f))
    return f()
  }
  commit()
  const pending = fire()
  return {
    fire, requests, pending, commit, close: queue.close, jobs: () => live.photoJobs,
    edit(patch) { live = { ...live, ...patch } },
    withdraw() { active = false },
    pause() { paused = true },
    done() {
      commit(); commit()
      assert.equal(requests.length, 1)
      assert.equal(timers.size, 0)
      assert.equal(live.photoJobs[0].pending, false)
    },
  }
}

test('a rejection before the reservation commit cannot strand a pending card', async () => {
  const h = harness({ fastFailure: true })
  await h.pending
  h.done()
  assert.equal(h.jobs()[0].src, undefined)
})
test('timeout before commit cancels immediately and ignores late success', async () => {
  const h = harness()
  h.fire()
  assert.equal(h.requests[0].signal.aborted, true)
  h.requests[0].resolve(photo)
  await h.pending
  h.done()
  assert.equal(h.jobs()[0].src, undefined)
})
test('timeout cannot erase a newer same-lane manual debit or reinstate a removed job', async () => {
  for (const removed of [true, false]) {
    const h = harness()
    h.commit()
    const manual = { key: 'manual', pending: false }
    if (removed) h.withdraw()
    h.edit({ photoJobs: removed ? [manual] : [...h.jobs(), manual] })
    h.fire()
    h.requests[0].resolve(photo)
    await h.pending
    h.done()
    assert.equal(h.jobs().length, removed ? 1 : 2)
    assert.equal(h.jobs().at(-1), manual)
  }
})
test('closing, withdrawal, pause, permission replacement and mode switch all block late automatic output', async () => {
  for (const transition of ['close', 'withdraw', 'pause', 'replace', 'switch', 'off']) {
    const h = harness()
    h.commit()
    if (transition === 'close') h.close()
    else if (transition === 'withdraw') h.withdraw()
    else if (transition === 'pause') h.pause()
    else h.edit({ canvasFill: transition === 'off' ? null :
      { photos: true, photoMode: transition === 'replace' ? 'auto' : 'manual', photoLimit: 2 } })
    if (transition !== 'close') h.commit()
    h.requests[0].resolve(photo)
    await h.pending
    if (transition !== 'close') h.done()
    assert.equal(h.jobs()[0].src, undefined)
  }
})
test('valid auto completion survives a normal commit, copies and candidates do not', async () => {
  for (const result of [photo, { ...photo }, { ...photo, candidate: true }]) {
    const h = harness()
    assert.equal(h.requests[0].photoMode, 'auto')
    h.requests[0].resolve(result)
    await h.pending
    assert.equal(h.jobs()[0].pending, true)
    h.done()
    assert.equal(h.jobs()[0].src, result === photo ? photo.src : undefined)
  }
})
test('manual preview is never converted into an automatic hit', async () => {
  for (const switched of [true, false]) {
    const h = harness({ mode: 'manual' })
    assert.notEqual(h.requests[0].photoMode, 'auto')
    if (switched) h.edit({ canvasFill: { photos: true, photoMode: 'auto', photoLimit: 2 } })
    h.requests[0].resolve({ ...photo, candidate: true })
    await h.pending
    h.done()
    assert.equal(h.jobs()[0].candidate, switched ? undefined : true)
  }
})
test('the last handoff consumes approval once and rechecks its account generation', () => {
  const { approvedViews, takeLivePhoto } = evaluate(
    part(auto, 'const approvedViews', 'export async function proposedPhoto') + ';\n({approvedViews,takeLivePhoto})',
    { publicImageCredit: v => v })
  for (const valid of [true, false]) {
    const signal = { aborted: false }
    approvedViews.set(photo, { term: 't', sessionId: 's', signal, valid: () => valid })
    assert.equal(takeLivePhoto(photo, 't', 's', signal), valid)
    assert.equal(takeLivePhoto(photo, 't', 's', signal), false)
  }
})
test('a pending dependency blocks the entire subject even if the label is confirmed', () => {
  const pointSubject = evaluate(part(canvas, 'function pointSubject', 'export function fillPlan') + '\npointSubject', {
    reportPending: row => !row || row.review || row.gapReview || row.repair || row.visibility === 'private',
    validRef: () => true, refKey: r => r.sourceId, permittedArtwork: () => true, photoTerm: () => 'Topic',
  })
  const text = 'Topic'
  const node = { owner: 'g', status: 'confirmed', label: text, refs: [{ sourceId: '1' }], requires: [{ sourceId: '2' }] }
  for (const flag of [{}, { review: true }, { gapReview: true }, { repair: {} }, { visibility: 'private' }]) {
    const records = [{ text }, { text, ...flag }]
    const c = pointSubject({ text }, node, {
      session: { records }, rows: records, names: [], order: new Map([['1', 0], ['2', 1]]),
    })
    assert.equal(Boolean(c), !Object.keys(flag).length)
  }
})

const candidates = evaluate(part('publicPhotoSearch.js', 'const plain', 'async function albumIdentity') + '\ncandidates')
function samples(message, automatic = true) {
  const data = { query: { pages: [{ index: 1, title: 'File:Test Object.jpg', imageinfo: [{
    thumburl: 'https://upload.wikimedia.org/stub', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Stub',
    mime: 'image/jpeg', width: 900, height: 640, extmetadata: {
      LicenseShortName: { value: 'CC0' }, Artist: { value: 'Stub' }, ImageDescription: { value: message },
    },
  }] }] } }
  return candidates(data, { query: 'Test Object', exclude: ['excluded'] }, 8, false, automatic)
}
test('negative evidence beyond the display prefix vetoes automatic, not manual, selection', () => {
  const prefix = 'Test Object ' + 'visible '.repeat(35)
  for (const suffix of ['excluded', 'diagram', 'plain '.repeat(800)]) {
    assert.equal(samples(prefix + suffix).length, 0)
    assert.equal(samples(prefix + suffix, false)[0].description.length, 250)
  }
  assert.equal(samples(prefix + 'clear').length, 1)
})

test('automatic lookup rejects mixed success/error packets at the identity lookup', async () => {
  let calls = 0
  const search = evaluate(part('publicPhotoSearch.js', 'const plain') + '\nsearchPublicImages', {
    URLSearchParams,
    AbortSignal: { timeout: () => ({}) },
    commonsAccess: { remaining: () => 0, observe() {} },
  })
  const packet = async () => {
    calls++
    return { ok: true, json: async () => ({ error: { code: 'partial' }, query: { pages: [] } }) }
  }
  await assert.rejects(search('Test Object', packet, { query: 'Test Object', exclude: [] },
    { primaryOnly: true, automatic: true }))
  assert.equal(calls, 1)
})
test('timeout preserves an extra debit without needing any withdrawal', async () => {
  const h = harness()
  h.commit()
  h.edit({ photoJobs: [...h.jobs(), { key: 'manual', pending: false }] })
  h.fire()
  h.requests[0].resolve(photo)
  await h.pending
  h.done()
  assert.equal(h.jobs().length, 2)
  assert.equal(h.jobs()[1].key, 'manual')
})

test('a long signature still has a separate line for publication source and licence', () => {
  const lines = evaluate(part('FieldArtSlot.jsx', 'function sourceLines', '// Each source starts') + '\nsourceLines')
  for (const license of ['CC0', 'CC0 1.0', 'Public domain']) {
    const author = '甲'.repeat(54)
    assert.deepEqual([...lines('Wikimedia Commons · ' + author + ' · ' + license)], [author, 'Commons · ' + license])
  }
  assert.equal(lines('本机贴图'), undefined)
})
