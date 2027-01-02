// Synthetic finals only. Exercise the writing and reading sides independently.
import assert from 'node:assert/strict'
import test from 'node:test'
import { observeArchive } from '../src/archivePublication.js'
import { versionRestricted } from '../src/archiveSafety.js'
import { stageView } from '../src/editorial.js'
import { createShadow } from '../src/engine/adapters.js'
import { pointEvidence } from '../src/engine/evidence.js'
import { projectStage } from '../src/engine/project.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { readSnapshot, snapshotFor } from '../src/engine/storage.js'
import { restoreValueSources, screenValuePhotos, valueArchiveFields } from '../src/engine/valueRestore.js'
import { legacyProjection } from '../src/legacyPublication.js'
import { archiveAccess, canvasData, loadSession, saveSession, startArchive } from '../src/sessions.js'

const clone = structuredClone
const original = '琉璃展门票为36元。'
const correct = n => '琉璃展门票更正为' + n + '元。'
const label = n => '琉璃展门票为' + n + '元'
const note = '门口摆着一盆竹子。'
const withdraw = '撤回上一句。'

function room(saved) {
  let s = saved ?? { id: 'synthetic-price', title: '合成讲座', speech: 'whisper-speakers',
    writer: 'excerpt', saving: true, records: [], sources: {}, outline: [], desk: {} }
  const journal = createShadow(s.id, () => 0)
  restoreValueSources(s, journal)
  let frame
  const show = () => (frame = projectStage(screenValuePhotos(stageView(s)), journal,
    { editorProjection: legacyProjection }, frame))
  function say(text, extra = {}) {
    const i = s.records.length
    const row = { recorded: true, text, speaker: '甲', ...extra }
    const records = [...s.records, row]
    journal.sync(records, s.outline.map(b => ({ id: b.topicId, label: b.label })),
      { begin: 6 * i, end: 6 * i + 5 })
    const update = !row.private && recordedExcerpt(s, row, i, journal.rows)
    const apply = update && !update.revisit && !update.reason
    s = { ...s, records, ...(apply && { outline: update.outline, sources: update.sources,
      ...(update.spokenEdits && { spokenEdits: update.spokenEdits }) }) }
    show()
  }
  function save() {
    const data = { ...s, guardSources: true, ...valueArchiveFields(s, journal.rows) }
    const result = canvasData({ ...data, engineV2: snapshotFor(data, journal, [], [], show()) })
    assert.ok(readSnapshot(result, result.engineV2))
    return result
  }
  function expect(n, refs) {
    const view = show()
    const points = view.graph.branches.flatMap(b => b.groups.flatMap(g => g.items.map(p => p.text)))
    assert.deepEqual(points, n ? [label(n)] : [])
    if (n) assert.deepEqual(pointEvidence(view, journal.rows)
      .find(p => p.label === label(n))?.links.map(l => l.index), refs)
  }
  return { say, save, expect, memo() { s = { ...s, desk: { notes: '合成手记' } } } }
}

function initial(flags) {
  const desk = room()
  desk.say('北边的队伍先入场。', { speaker: '乙', ...flags })
  desk.say(original)
  return desk
}

for (const flags of [{ speakerReview: 'uncertain' }, { private: true }]) {
  const kind = flags.private ? '私密' : '待核署名'
  test(kind + '前句与改价共存时，权限比较和只改手记均不改变改价凭据', () => {
    const desk = initial(flags)
    const before = clone(desk.save())
    desk.say(correct(54))
    const first = desk.save()
    assert.ok(versionRestricted(before, first, { live: true }))
    desk.memo()
    const memo = desk.save()
    assert.deepEqual(memo.spokenEdits, first.spokenEdits)
    assert.deepEqual(memo.outline, first.outline)
    room(clone(memo)).expect(54, [2, 1])
    const opened = clone(memo)
    room(opened).expect(54, [2, 1])
    desk.say(note)
    const more = desk.save()
    for (const old of [opened, clone(memo)]) {
      for (const next of [more, clone(more)]) {
        assert.equal(versionRestricted(old, next, { live: true }), false)
      }
    }
  })

  test(kind + '前句下逐次重开、改回原价、撤回，旧版本不能凭同文恢复', () => {
    let prior = clone(initial(flags).save())
    const oldest = clone(prior)
    for (const [index, amount] of [54, 72, 36].entries()) {
      const desk = room(clone(prior))
      desk.say(correct(amount))
      const next = desk.save()
      assert.equal(next.spokenEdits.length, index + 1)
      assert.deepEqual(next.spokenEdits.slice(0, index), prior.spokenEdits ?? [])
      assert.ok(versionRestricted(prior, next, { live: true }))
      assert.ok(versionRestricted(prior, clone(next)))
      prior = clone(next)
      room(clone(prior)).expect(amount, Array.from({ length: index + 2 }, (_, i) => index + 2 - i))
    }
    assert.ok(versionRestricted(oldest, prior))
    const desk = room(clone(prior))
    desk.say(withdraw)
    const last = desk.save()
    assert.ok(versionRestricted(prior, last, { live: true }))
    assert.ok(versionRestricted(prior, clone(last)))
    room(clone(last)).expect(null)
  })
}

// One synthetic working row, no disk. Commit only after all queued reads finish.
function storage() {
  let row
  const db = {
    commits: 0,
    transaction() {
      const queue = []
      let pending, aborted = false
      const tx = {
        abort() { aborted = true },
        objectStore(name) {
          assert.equal(name, 'sessions')
          return {
            get(id) {
              const request = {}
              queue.push(() => {
                request.result = row?.id === id ? clone(row) : undefined
                request.onsuccess()
              })
              return request
            },
            put(data) { pending = clone(data) },
          }
        },
      }
      queueMicrotask(() => {
        while (!aborted && queue.length) queue.shift()()
        if (aborted) return tx.onabort()
        if (pending) { row = pending; db.commits++ }
        tx.oncomplete()
      })
      return tx
    },
  }
  return db
}

// One canvas, FIFO shared/exclusive reservations. Each endpoint receives
// notifications from the others, never its own write.
function endpoints() {
  const held = new Set(), pending = [], windows = []
  const conflicts = mode => [...held].some(x => x.mode === 'exclusive' || mode === 'exclusive')
  function pump() {
    while (pending.length && !conflicts(pending[0].mode)) {
      const item = pending.shift()
      held.add(item)
      Promise.resolve().then(() => item.run({ name: item.name, mode: item.mode }))
        .finally(() => { held.delete(item); pump() }).then(item.resolve, item.reject)
    }
  }
  const locks = {
    async query() { return { pending: pending.map(({ name, mode }) => ({ name, mode })) } },
    request(name, { mode, signal, ifAvailable }, run) {
      if (ifAvailable && (conflicts(mode) || pending.some(r => r.mode === 'exclusive')))
        return Promise.resolve().then(() => run(null))
      return new Promise((resolve, reject) => {
        const entry = { name, mode, run, resolve, reject }
        pending.push(entry)
        signal?.addEventListener('abort', () => {
          const i = pending.indexOf(entry)
          if (i < 0) return
          pending.splice(i, 1)
          reject(signal.reason)
          pump()
        }, { once: true })
        pump()
      })
    },
  }
  return () => {
    const w = new EventTarget()
    w.navigator = { locks }
    w.localStorage = {
      setItem(key, newValue) {
        for (const peer of windows) if (peer !== w)
          queueMicrotask(() => peer.dispatchEvent(Object.assign(new Event('storage'), { key, newValue })))
      },
      removeItem() {},
    }
    windows.push(w)
    return w
  }
}

const turn = () => new Promise(resolve => setImmediate(resolve))

test('先后打开的两个读窗都确认遮挡后才能写入第二次更正，晚到的旧读窗不能抢跑', async t => {
  const db = storage(), endpoint = endpoints(), writer = endpoint()
  const readers = []
  for (const [key, value] of Object.entries({
    window: writer,
    indexedDB: { open() {
      const request = { result: db }
      queueMicrotask(() => request.onsuccess())
      return request
    } },
  })) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true })
    t.after(() => old ? Object.defineProperty(globalThis, key, old) : delete globalThis[key])
  }
  t.after(() => {
    for (const r of readers) { r.release(); r.monitor.close() }
    db.onclose?.()
  })
  function open(data) {
    room(data).expect(54, [2, 1])
    const owner = startArchive(data, true)
    const reader = { calls: 0 }
    const waiting = new Promise(done => { reader.release = done })
    globalThis.window = endpoint()
    try {
      reader.monitor = observeArchive(owner, () => owner, () => {}, archiveAccess, undefined, undefined, mask => {
        reader.calls++
        mask()
        return waiting
      })
    } finally { globalThis.window = writer }
    readers.push(reader)
    return reader
  }
  const desk = initial({ speakerReview: 'uncertain' })
  desk.say(correct(54))
  const first = desk.save(), cursor = startArchive(first)
  await saveSession(first, cursor)
  const a = open(await loadSession(first.id))
  assert.ok(await a.monitor.ready)
  desk.say(correct(54))
  const same = desk.save()
  assert.equal(same.spokenEdits.length, 1)
  assert.equal(versionRestricted(clone(first), same, { live: true }), false)
  await saveSession(same, cursor)
  await turn()
  assert.equal(a.calls, 0)
  assert.equal(a.monitor.outputBlocked(), false)
  const second = await loadSession(first.id)
  const b = open(clone(second))
  assert.ok(await b.monitor.ready)
  const resumed = room(await loadSession(first.id))
  resumed.say(correct(72))
  const at = db.commits
  const writing = saveSession(resumed.save(), cursor)
  await turn()
  const late = open(clone(second))
  try {
    assert.deepEqual([a.calls, b.calls], [1, 1])
    assert.equal(db.commits, at)
    b.release()
    await turn()
    assert.equal(db.commits, at)
    room(await loadSession(first.id)).expect(54, [2, 1])
    for (const r of readers) assert.ok(r.monitor.outputBlocked())
  } finally {
    for (const r of readers) r.release()
    await writing
  }
  assert.equal(db.commits, at + 1)
  assert.equal(await late.monitor.ready, false)
  for (const r of readers) assert.equal(await r.monitor.reconnect(), false)
  room(await loadSession(first.id)).expect(72, [4, 2, 1])
})
