import test from 'node:test'
import assert from 'node:assert/strict'
import {
  listLibrary, loadSession, renameSession, restoreVersion, reviewWorkingCopy,
  saveSession, saveVersion, startArchive,
} from '../src/sessions.js'
import { canvasBackup, saveEditingCopy } from '../src/backupFile.js'

// A local transaction double for these sequential cases only. No existing
// database is opened. Native rollback and actual old builds need separate runs.
function localStores(t) {
  const rows = { sessions: new Map(), versions: new Map(), snapshots: new Map() }
  const db = {
    transaction(names, mode) {
      const next = structuredClone(rows)
      const queue = []
      let stopped = false
      const tx = {
        abort() { stopped = true },
        objectStore(name) {
          assert.ok(names.includes(name))
          const store = next[name]
          function enqueue(operation, req = {}) {
            queue.push(() => {
              req.result = operation()
              req.onsuccess?.()
            })
            return req
          }
          function write(value, id, insert) {
            assert.equal(mode, 'readwrite')
            return enqueue(() => {
              if (insert) assert.equal(store.has(id), false)
              store.set(id, structuredClone(value))
              return id
            })
          }
          return {
            get: id => enqueue(() => structuredClone(store.get(id))),
            getAll: () => enqueue(() => structuredClone([...store.values()])),
            put: value => write(value, value.id, false),
            add: (value, id = value.id) => write(value, id, true),
            openCursor() {
              const iterator = store.values()
              const req = {}
              function step() {
                const item = iterator.next()
                if (!item.done) return { value: structuredClone(item.value), continue: () => enqueue(step, req) }
              }
              return enqueue(step, req)
            },
          }
        },
      }
      queueMicrotask(() => {
        while (!stopped && queue.length) queue.shift()()
        if (stopped) return tx.onabort()
        if (mode === 'readwrite') Object.assign(rows, next)
        tx.oncomplete()
      })
      return tx
    },
  }
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: {
    open() {
      const request = { result: db }
      queueMicrotask(() => request.onsuccess())
      return request
    },
  } })
  t.after(() => {
    db.onclose?.()
    if (previous) Object.defineProperty(globalThis, 'indexedDB', previous)
    else delete globalThis.indexedDB
  })
  return rows
}

const sample = () => ({
  id: crypto.randomUUID(), title: '样本A', records: [{ text: '第一段文字' }],
  outline: [], desk: { notes: '初始手记' },
  photoJobs: Array.from({ length: 9 }, (_, i) => ({ key: 'job' + i, slot: 'slot' + i })),
})

test('旧版只见公共标题也能区分工作副本，回写后仍可从检查点取回原题', async t => {
  const rows = localStores(t)
  const original = sample()
  await saveSession(original)
  const before = structuredClone(rows)
  const pass = crypto.randomUUID()
  const backup = await canvasBackup(await loadSession(original.id), pass)
  await assert.rejects(saveEditingCopy(backup, pass, ' 样本Ａ '), /不同的名称/)
  assert.deepEqual(rows, before)
  await renameSession(original.id, '另一个名字')
  const renamed = structuredClone(rows)
  await assert.rejects(saveEditingCopy(backup, pass, '另一个名字'), /不同的名称/)
  assert.deepEqual(rows, renamed)
  const id = await saveEditingCopy(backup, pass, '旧版另稿')
  assert.notEqual(id, original.id)
  assert.equal(rows.sessions.get(id).title, '旧版另稿')
  const [checkpoint] = rows.versions.values()
  assert.equal(rows.versions.size, 1)
  assert.equal(checkpoint.canvas, id)
  assert.equal(rows.snapshots.get(checkpoint.id).title, original.title)
  const { title, records, outline, photoJobs } = rows.sessions.get(id)
  rows.sessions.set(id, { id, title, records, outline,
    desk: { notes: '旧版手记' }, photoJobs: photoJobs.slice(0, 5) })
  const restored = await restoreVersion(id, checkpoint.id, checkpoint)
  assert.ok(restored.id !== id && restored.id !== original.id)
  assert.equal(restored.title, original.title)
  assert.equal(restored.photoJobs.length, original.photoJobs.length)
  assert.equal(restored.desk.notes, original.desk.notes)
  assert.equal((await loadSession(id)).desk.notes, '旧版手记')
  assert.deepEqual(rows.sessions.get(original.id), renamed.sessions.get(original.id))
})

test('无标记旧行正常读写，未知工作档仅本机核对，同时间戳和相同令牌也不能写穿', async t => {
  const rows = localStores(t)
  const old = sample()
  rows.sessions.set(old.id, old)
  const plain = await loadSession(old.id)
  assert.equal(plain.title, old.title)
  assert.equal(Object.hasOwn(rows.sessions.get(old.id), 'workingFormat'), false)
  await saveSession(plain, startArchive(plain, true))
  assert.equal(rows.sessions.get(old.id).workingFormat, 1)
  const current = await loadSession(old.id)
  const cursor = startArchive(current, true)
  for (const workingFormat of [2, '1', null]) {
    rows.sessions.set(old.id, { ...rows.sessions.get(old.id), workingFormat, futureOnly: { value: 7 } })
    const before = structuredClone(rows)
    const [entry] = await listLibrary()
    assert.equal(entry.workReadOnly, true)
    assert.equal((await reviewWorkingCopy(old.id, entry)).notes, old.desk.notes)
    await assert.rejects(loadSession(old.id), /格式与本版不兼容/)
    await assert.rejects(renameSession(old.id, '新题', entry), /格式与本版不兼容/)
    await assert.rejects(saveSession(current), /格式与本版不兼容/)
    await assert.rejects(saveSession(current, cursor), /格式与本版不兼容/)
    await assert.rejects(saveVersion(current, '新稿', cursor), /格式与本版不兼容/)
    assert.deepEqual(rows, before)
  }
})
