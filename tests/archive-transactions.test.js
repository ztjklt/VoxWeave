import test from 'node:test'
import assert from 'node:assert/strict'
import {
  incompleteArchive, startArchive, loadSession, saveSession, saveVersion, listVersions, reviewVersion,
  restoreVersion, removeSession, renameVersion, removeVersion, renameSession,
} from '../src/sessions.js'
import { observeArchive } from '../src/archivePublication.js'
import { canvasBackup, importCanvasBackup, saveEditingCopy } from '../src/backupFile.js'
import { liveBudget, reserveLive, usedLive } from '../src/liveBudget.js'
import { createShadow } from '../src/engine/adapters.js'
import { snapshotFor } from '../src/engine/storage.js'

// A transaction double, not a substitute for the native IndexedDB checks.
// Publish the copies of the stores only after the last callback succeeds.
function storage(t) {
  const rows = { sessions: new Map(), versions: new Map(), snapshots: new Map() }
  let reject, tail = Promise.resolve()
  const db = {
    transaction() {
      const queue = []
      let data, stopped
      const tx = {
        abort() { stopped = true },
        objectStore(name) {
          function request(operation) {
            const req = {}
            queue.push(() => {
              req.result = operation(data[name])
              req.onsuccess?.()
            })
            return req
          }
          return {
            get: id => request(table => structuredClone(table.get(id))),
            add: (row, id = row.id) => request(table => {
              if (table.has(id)) throw Error('duplicate key')
              table.set(id, structuredClone(row))
            }),
            put: row => request(table => table.set(row.id, structuredClone(row))),
            delete: id => request(table => table.delete(id)),
            index: key => ({
              getAll: value => request(table => structuredClone([...table.values()].filter(v => v[key] === value))),
            }),
          }
        },
      }
      tail = tail.then(() => {
        data = structuredClone(rows)
        try {
          while (!stopped && queue.length) queue.shift()()
          if (reject) {
            reject = false
            throw new DOMException('test failure', 'QuotaExceededError')
          }
        } catch (e) {
          tx.error = e
          stopped = true
        }
        if (stopped) tx.onabort()
        else {
          Object.assign(rows, data)
          tx.oncomplete()
        }
      })
      return tx
    },
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: {
    open() {
      const request = { result: db }
      queueMicrotask(() => request.onsuccess())
      return request
    },
  } })
  t.after(() => {
    db.onclose?.()
    if (original) Object.defineProperty(globalThis, 'indexedDB', original)
    else delete globalThis.indexedDB
  })
  return { rows, interrupt: () => { reject = true } }
}

function canvas() {
  const data = {
    id: crypto.randomUUID(), title: '工作记录', writer: 'deepseek', speech: 'aliyun',
    records: [{ text: '下月开放两天。', recorded: true }],
    outline: [{ topicId: 't1', label: '开放', points: ['下月开放两天'] }], sources: { 开放: [0] },
    writingBudget: reserveLive(liveBudget(25), 'outline'),
    photoJobs: Array.from({ length: 8 }, (_, i) => ({ key: 'k' + i, slot: 's' + i, pending: false })),
  }
  const journal = createShadow(data.id)
  journal.sync(data.records)
  data.engineV2 = snapshotFor(data, journal)
  data.fieldBookmark = { id: data.id, schema: 1, source: data.engineV2.checksum, points: [['t1', 0, 0, 1, 1]] }
  return data
}

test('旧版编辑前原子留档，不完整的旧账暂停，版本和加密备份不能退还后续尝试', async t => {
  const { rows, interrupt } = storage(t)
  const initial = canvas()
  const pass = crypto.randomUUID()
  const first = await saveVersion(initial, '初稿')
  await assert.rejects(canvasBackup({ ...initial, fieldBookmark: { schema: 77 } }, pass), /无法完整/)
  const backup = await canvasBackup(initial, pass)
  const newer = { ...initial, writingBudget: reserveLive(initial.writingBudget, 'relations'),
    photoJobs: [...initial.photoJobs, { key: '后来内容', slot: '后来的图片' }] }
  await saveSession(newer)
  for (const copy of [
    await restoreVersion(initial.id, first.id), await loadSession(await importCanvasBackup(backup, pass)),
  ]) {
    assert.equal(usedLive(copy.writingBudget), 2)
    assert.ok(copy.writingBudget.paused)
    assert.equal(copy.photoJobs.length, 9)
    assert.doesNotMatch(JSON.stringify(copy), /后来/)
  }
  const before = structuredClone(rows)
  interrupt()
  await assert.rejects(saveEditingCopy(backup, pass), { name: 'QuotaExceededError' })
  assert.deepEqual(rows, before)
  const id = await saveEditingCopy(backup, pass)
  const edited = rows.sessions.get(id)
  delete edited.fieldBookmark
  delete edited.writingBudget
  edited.photoJobs.length = 6
  const [checkpoint] = await listVersions(id)
  assert.equal(checkpoint.name, '旧版编辑前')
  const restored = await restoreVersion(id, checkpoint.id)
  assert.equal(restored.fieldBookmark.id, restored.id)
  assert.equal(restored.photoJobs.length, 9)
  assert.equal(usedLive(restored.writingBudget), 2)
  assert.ok(restored.writingBudget.invalid && restored.writingBudget.paused)
})

test('并发保存不混写，已撤回的旧稿和旧备份不能恢复为可公开画布', async t => {
  const { rows } = storage(t)
  const initial = canvas()
  const first = await saveVersion(initial, '原稿')
  const stale = await loadSession(initial.id)
  const cursor = startArchive(stale, true)
  const pass = crypto.randomUUID()
  const backup = await canvasBackup(stale, pass)
  const latest = await loadSession(initial.id)
  const a = startArchive(latest, true)
  const now = { ...latest, records: [{ ...latest.records[0], withdrawn: true }] }
  const shadow = createShadow(initial.id)
  shadow.sync(now.records)
  now.engineV2 = snapshotFor(now, shadow)
  delete now.fieldBookmark
  await saveSession(now, a)
  await assert.rejects(restoreVersion(initial.id, first.id), /本机核对/)
  await assert.rejects(importCanvasBackup(backup, pass), /本机核对/)
  await assert.rejects(saveSession(stale, cursor), /已停止自动保存/)
  const local = await saveVersion(stale, '核对稿', cursor)
  assert.equal(local.reviewOnly, true)
  // A legacy reader understands ordinary named versions and ignores reviewOnly.
  assert.equal(rows.snapshots.get(local.id).id, undefined)
  assert.match((await reviewVersion(initial.id, local.id)).records[0], /开放两天/)
  await assert.rejects(restoreVersion(initial.id, local.id), /仅供本机核对/)
  await assert.rejects(saveSession(stale, cursor), /已停止自动保存/)
  assert.equal(rows.sessions.size, 1)
  assert.equal((await loadSession(initial.id)).records[0].withdrawn, true)
})

test('旧程序同毫秒并写、过时的删除确认和未识别的新格式不会覆盖原件', async t => {
  const { rows, interrupt } = storage(t)
  const source = canvas()
  const version = await saveVersion(source, '初稿')
  const read = await loadSession(source.id)
  const cursor = startArchive(read, true)
  const expected = { ...read, versions: await listVersions(read.id) }
  await renameVersion(read.id, version.id, '另存名称', version)
  await assert.rejects(removeSession(read.id, expected), /变更/)
  await assert.rejects(removeVersion(read.id, version.id, version), /变更/)
  const stored = rows.sessions.get(read.id)
  delete stored.archiveRevision
  stored.draft = '另一窗口'
  await assert.rejects(renameSession(read.id, '过期更改', expected), /变更/)
  interrupt()
  await assert.rejects(saveSession(read, cursor), { name: 'QuotaExceededError' })
  assert.equal(cursor.id, read.id)
  const fork = await saveSession({ ...read, draft: '本窗口' }, cursor)
  assert.notEqual(fork.id, read.id)
  assert.equal((await loadSession(read.id)).draft, '另一窗口')
  assert.equal((await loadSession(fork.id)).draft, '本窗口')
  const legacy = await loadSession(read.id)
  const simultaneous = startArchive(legacy, true)
  rows.sessions.get(read.id).desk.notes = '同一时刻的旧版手记'
  await assert.rejects(renameSession(read.id, '未刷新', legacy), /变更/)
  const independent = await saveSession(legacy, simultaneous)
  assert.notEqual(independent.id, read.id)
  assert.equal((await loadSession(read.id)).desk.notes, '同一时刻的旧版手记')
  rows.sessions.get(fork.id).engineV2.schema++
  const partial = await loadSession(fork.id)
  assert.equal(incompleteArchive(partial), true)
  await assert.rejects(canvasBackup(partial, crypto.randomUUID()), /无法完整/)
  const repaired = await saveSession(partial, startArchive(partial, true))
  assert.notEqual(repaired.id, fork.id)
  assert.equal(rows.sessions.get(fork.id).engineV2.schema, 3)
})

test('核对真实工作稿，自动保存自己的更正和别人追加的手记均不改变本窗口展示', async t => {
  const { interrupt } = storage(t)
  const entry = canvas()
  await saveVersion(entry, '初稿')
  const copy = await loadSession(entry.id)
  const owner = startArchive(copy, true), reasons = []
  const monitor = observeArchive(owner, () => owner, reason => reasons.push(reason))
  t.after(() => monitor.close())
  assert.equal(await monitor.ready, true)
  await saveSession({ ...copy, title: '本机标题' }, owner)
  assert.equal(await monitor.verify(), true)
  const other = await loadSession(entry.id)
  const writer = startArchive(other, true)
  await saveSession({ ...other, desk: { ...other.desk, notes: '另一窗口私稿' } }, writer)
  assert.equal(await monitor.verify(), true)
  assert.notEqual(owner.observed.desk.notes, '另一窗口私稿')
  interrupt()
  await assert.rejects(removeSession(entry.id), { name: 'QuotaExceededError' })
  assert.equal(await monitor.verify(), true)
  assert.deepEqual(reasons, [''])
  await removeSession(entry.id)
  assert.equal(await monitor.verify(), false)
  assert.deepEqual(reasons, ['', 'deleted'])
  const fork = await saveVersion(copy, '另存为新画布', owner)
  assert.notEqual(fork.canvas, entry.id)
  assert.equal(await monitor.reconnect(), false)
  assert.equal(monitor.blocked(), true)
})

test('另一窗口匿名、重写标题、更正、撤回或存档失效时禁用旧公开帧', async t => {
  const { rows } = storage(t)
  for (const mode of ['hidden', 'renamed', 'corrected', 'withdrawn', 'broken']) {
    const entry = canvas()
    await saveVersion(entry, '初稿')
    const original = await loadSession(entry.id)
    const owner = startArchive(original, true)
    const reasons = []
    const monitor = observeArchive(owner, () => owner, reason => reasons.push(reason))
    t.after(() => monitor.close())
    assert.equal(await monitor.ready, true)
    if (mode === 'broken') {
      rows.sessions.get(entry.id).engineV2.schema++
    } else if (mode === 'renamed') {
      await renameSession(entry.id, '匿名记录', original)
    } else {
      const edited = await loadSession(entry.id)
      const other = startArchive(edited, true)
      if (mode === 'hidden') edited.desk.hideNames = true
      if (mode === 'corrected') edited.records[0].text = '下月开放一天。'
      if (mode === 'withdrawn') edited.records[0].withdrawn = true
      const journal = createShadow(entry.id)
      journal.sync(edited.records)
      edited.engineV2 = snapshotFor(edited, journal)
      delete edited.fieldBookmark
      const committed = await saveSession(edited, other)
      assert.equal(committed.id, entry.id, mode+' commit original '+committed.preserve)
    }
    assert.equal(await monitor.verify(), false, mode)
    assert.deepEqual(reasons, ['', mode === 'broken' ? 'incomplete' : 'restricted'], mode)
    if (mode !== 'broken') {
      const kept = await saveVersion(original, '暂留本机', owner)
      assert.equal(kept.reviewOnly, true)
      assert.equal(await monitor.reconnect(), false)
    }
    monitor.close()
  }
})
