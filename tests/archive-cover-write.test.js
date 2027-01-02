import test from 'node:test'
import assert from 'node:assert/strict'
import { observeArchive } from '../src/archivePublication.js'
import { archiveCurtain } from '../src/archiveCurtain.js'
import { publisher, subscriber } from '../src/engine/publication.js'
import { publicPhoto } from '../src/publicMap.js'
import { archiveAccess, loadSession, saveSession, saveVersion, startArchive, renameSession, removeSession } from '../src/sessions.js'

const turn = () => new Promise(done => setImmediate(done))
function latch() {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}

// One origin, separate message endpoints, FIFO reader/writer exclusion.
// No real storage, channels, workers, networking, frames or wall-clock sleeps.
function origin() {
  const held = new Set(), pending = [], requests = [], messages = [], ports = new Set()
  function pump() {
    for (const task of [...pending]) {
      const conflicts = other => other.name === task.name &&
        (other.mode === 'exclusive' || task.mode === 'exclusive')
      if ([...held].some(conflicts) || pending.slice(0, pending.indexOf(task)).some(conflicts)) continue
      pending.splice(pending.indexOf(task), 1)
      held.add(task)
      Promise.resolve().then(() => task.run({ name: task.name, mode: task.mode })).finally(() => { held.delete(task); pump() }).then(task.resolve, task.reject)
    }
  }
  const locks = {
    query() {
      const info = ({ name, mode }) => ({ name, mode })
      return Promise.resolve({ held: [...held].map(info), pending: pending.map(info) })
    },
    request(name, { mode = 'exclusive', signal }, run) {
      requests.push(mode)
      return new Promise((resolve, reject) => {
        const task = { name, mode, run, resolve, reject }
        pending.push(task)
        signal?.addEventListener('abort', () => {
          const index = pending.indexOf(task)
          if (index < 0) return
          pending.splice(index, 1)
          reject(signal.reason)
          pump()
        }, { once: true })
        pump()
      })
    },
  }
  function window() {
    const endpoint = new EventTarget()
    endpoint.document = new EventTarget()
    endpoint.navigator = { locks }
    endpoint.BroadcastChannel = class {
      constructor(name) { this.name = name; ports.add(this) }
      postMessage(data) {
        messages.push(data)
        for (const port of ports) if (port !== this && port.name === this.name)
          queueMicrotask(() => { if (ports.has(port)) port.onmessage?.({ data: structuredClone(data) }) })
      }
      close() { ports.delete(this) }
    }
    return endpoint
  }
  return { locks, requests, messages, window }
}

// Requests run to completion in a single turn. A second operation can
// change the head between transactions, never inside a suspended callback.
function database() {
  const tables = { sessions: new Map(), versions: new Map(), snapshots: new Map() }
  const db = {
    commits: 0, openTransactions: 0, abortWrite: false,
    transaction() {
      db.openTransactions++
      const queue = []
      let snapshot, stopped, dirty = false
      const tx = {
        abort() { stopped = true },
        objectStore(name) {
          function request(op, writes = false) {
            const req = {}
            queue.push(() => {
              dirty ||= writes
              req.result = op(snapshot[name])
              req.onsuccess?.()
            })
            return req
          }
          return {
            get: key => request(table => structuredClone(table.get(key))),
            put: row => request(table => table.set(row.id, structuredClone(row)), true),
            add: (row, key = row.id) => request(table => {
              assert.equal(table.has(key), false)
              table.set(key, structuredClone(row))
            }, true),
            delete: key => request(table => table.delete(key), true),
            index: key => ({ getAll: id => request(table => [...table.values()].filter(row => row[key] === id)) }),
          }
        },
      }
      queueMicrotask(() => {
        snapshot = structuredClone(tables)
        while (!stopped && queue.length) queue.shift()()
        db.openTransactions--
        if (dirty && db.abortWrite) {
          db.abortWrite = false
          stopped = true
          tx.error = new Error('storage failed')
        }
        if (stopped) return tx.onabort()
        if (dirty) {
          db.commits++
          Object.assign(tables, snapshot)
        }
        tx.oncomplete()
      })
      return tx
    },
  }
  return db
}

async function setup(t) {
  const bus = origin(), db = database()
  const writer = bus.window()
  for (const [key, value] of Object.entries({
    window: writer, indexedDB: { open() {
      const request = { result: db }
      queueMicrotask(() => request.onsuccess())
      return request
    } },
  })) {
    const prior = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
    t.after(() => {
      if (prior) Object.defineProperty(globalThis, key, prior)
      else delete globalThis[key]
    })
  }
  const start = { id: crypto.randomUUID(), title: '合成稿', desk: {}, records: [{ text: '一段说明。', recorded: true }],
    outline: [], photos: { point: { src: '/art/shape.png', caption: '图形' } } }
  await saveSession(start)
  const base = await loadSession(start.id)
  const cursor = startArchive(base, true)
  const monitors = new Set()
  t.after(() => { for (const item of monitors) item.close(); db.onclose?.() })
  function open({ read = archiveAccess, win = bus.window(), cover = latch(), row = base, owner = startArchive(row, true),
    protect = mask => { mask(); return cover.promise } } = {}) {
    globalThis.window = win
    const edges = [], reasons = [], reads = []
    const monitor = observeArchive(owner, () => owner, value => reasons.push(value),
      async current => { reads.push(db.commits); return read(current) }, undefined, value => edges.push(value),
      protect)
    monitors.add(monitor)
    globalThis.window = writer
    return { monitor, edges, reasons, reads, cover, owner, win }
  }
  return { base, cursor, db, bus, writer, open }
}

test('撤图先等每个已打开窗口遮挡，期间不占用事务，重连和并发复核不能放行', async t => {
  const { base, cursor, open, db, bus } = await setup(t)
  const a = open(), b = open()
  assert.ok(await a.monitor.ready && await b.monitor.ready)
  const writing = saveSession({ ...base, photos: {} }, cursor)
  await turn()
  assert.equal(db.commits, 1, '尚无任何遮挡确认，不应已覆盖工作行')
  assert.equal(db.openTransactions, 0)
  assert.equal(a.monitor.outputBlocked(), true)
  assert.equal(b.monitor.outputBlocked(), true)
  assert.ok((await loadSession(base.id)).photos.point)
  a.cover.resolve()
  await turn()
  assert.equal(db.commits, 1)
  assert.equal(await a.monitor.reconnect(), false)
  b.win.dispatchEvent(new Event('focus'))
  await turn()
  assert.deepEqual(a.reads, [1])
  assert.deepEqual(b.reads, [1])
  b.cover.resolve()
  assert.equal((await writing).id, base.id)
  await turn()
  assert.equal(db.commits, 2)
  for (const peer of [a, b]) {
    assert.deepEqual(peer.edges, [true, false])
    assert.deepEqual(peer.reasons, ['', 'restricted'])
    assert.equal(peer.monitor.outputBlocked(), true)
    assert.deepEqual(peer.reads, [1, 2])
  }
  assert.equal(bus.requests.filter(mode => mode === 'exclusive').length, 1)
  assert.ok(bus.messages.every(item => typeof item === 'string' && !item.includes(base.id) && !item.includes(base.title)))
})

test('普通手记和追加直接提交，继续由真实读回核准原打开对象', async t => {
  const { base, cursor, open, db, bus } = await setup(t)
  const a = open()
  assert.equal(await a.monitor.ready, true)
  const notes = { ...base, desk: { notes: '私人合成手记' } }
  await saveSession(notes, cursor)
  await turn()
  await saveSession({ ...notes, records: [...notes.records, { text: '增加一项。', recorded: true }] }, cursor)
  await turn()
  assert.equal(db.commits, 3)
  assert.equal(bus.requests.includes('exclusive'), false)
  assert.deepEqual(a.reads, [1, 2, 3])
  assert.deepEqual(a.reasons, [''])
  assert.deepEqual(a.edges, [true, false, true, false])
  assert.equal(a.monitor.outputBlocked(), false)
  assert.equal(a.owner.archiveIssue, undefined)
  assert.equal(JSON.stringify(bus.messages).includes(notes.desk.notes), false)
})

test('伪造的提醒和别的档案的排他请求都不能触发本档案遮挡或授权', async t => {
  const { base, open, db, bus } = await setup(t)
  const a = open()
  await a.monitor.ready
  const other = bus.window()
  const spoof = new other.BroadcastChannel('zhiyu-archive-check/' + base.id)
  const release = latch()
  const unrelated = bus.locks.request('zhiyu-archive-write/' + crypto.randomUUID(), {}, () => release.promise)
  for (const message of ['prepare', 'prepare', 'commit', { action: 'allow' }]) spoof.postMessage(message)
  await turn()
  assert.deepEqual(a.edges, [])
  assert.deepEqual(a.reads, [1])
  assert.equal(db.commits, 1)
  assert.equal(a.monitor.outputBlocked(), false)
  release.resolve()
  await unrelated
  spoof.close()
})

test('未收到遮挡确认则限时取消，不写版本和工作行，不移动游标，迟到确认不能放行下一次', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { base, cursor, open, db, bus } = await setup(t)
  const a = open()
  await a.monitor.ready
  const previous = cursor.token
  const attempt = saveVersion({ ...base, photos: {} }, '合成版本', cursor)
  const failure = assert.rejects(attempt, { name: 'ArchiveError' })
  await turn()
  assert.equal(a.monitor.outputBlocked(), true)
  t.mock.timers.tick(2000)
  await failure
  await turn()
  assert.equal(cursor.token, previous)
  assert.equal(db.commits, 1)
  assert.equal(a.monitor.outputBlocked(), false)
  assert.deepEqual(a.reasons, [''])
  assert.deepEqual(a.reads, [1, 1])
  assert.equal((await bus.locks.query()).pending.length, 0)
  const b = open()
  await b.monitor.ready
  const retry = saveVersion({ ...base, photos: {} }, '合成版本', cursor)
  await turn()
  a.cover.resolve()
  await turn()
  assert.equal(db.commits, 1)
  b.cover.resolve()
  assert.equal((await retry).canvas, base.id)
  await turn()
  assert.equal(db.commits, 2)
  assert.equal(b.owner.archiveIssue, 'restricted')
})

test('已遮挡但提交失败，重新读库后继续使用未撤权的原件', async t => {
  const { base, open, db, cursor } = await setup(t)
  const a = open()
  await a.monitor.ready
  const attempt = saveSession({ ...base, desk: { hideNames: true } }, cursor)
  const failure = assert.rejects(attempt, /storage failed/)
  await turn()
  assert.equal(a.monitor.outputBlocked(), true)
  db.abortWrite = true
  a.cover.resolve()
  await failure
  await turn()
  assert.deepEqual(a.reads, [1, 1])
  assert.deepEqual(a.reasons, [''])
  assert.deepEqual(a.edges, [true, false])
  assert.equal(a.monitor.outputBlocked(), false)
  assert.equal(db.commits, 1)
})

test('遮挡期间新增打开对象不能抢跑，旧读取结果不会复活撤回的图注', async t => {
  const { base, cursor, open, db } = await setup(t)
  const slow = latch()
  let reads = 0
  const a = open({ read: owner => ++reads === 2 ? slow.promise : archiveAccess(owner) })
  await a.monitor.ready
  const previous = a.monitor.verify()
  await turn()
  const fresh = { ...base, photos: { point: { src: base.photos.point.src } } }
  const saving = saveSession(fresh, cursor)
  await turn()
  const b = open()
  await turn()
  assert.equal(b.monitor.outputBlocked(), true)
  assert.deepEqual(b.reads, [])
  assert.equal(db.commits, 1)
  a.cover.resolve()
  await saving
  assert.equal(await b.monitor.ready, false)
  assert.equal(b.owner.archiveIssue, 'restricted')
  assert.equal(a.monitor.outputBlocked(), true)
  slow.resolve('')
  assert.equal(await previous, false)
  await turn()
  assert.deepEqual(a.edges, [true, false])
  assert.deepEqual(a.reads, [1, 1, 2])
  assert.deepEqual(a.reasons, ['', 'restricted'])
})

test('等遮挡期间别窗提交普通手记，第二次事务遵守冲突分叉，原件未被覆盖', async t => {
  const { base, cursor, open, db } = await setup(t)
  const a = open()
  await a.monitor.ready
  const write = saveSession({ ...base, photos: {} }, cursor)
  await turn()
  const edit = { ...base, desk: { notes: '合成增补' } }
  const other = await saveSession(edit, startArchive(base, true))
  assert.equal(other.id, base.id)
  assert.equal(a.monitor.outputBlocked(), true)
  assert.equal(db.commits, 2)
  a.cover.resolve()
  const result = await write
  await turn()
  assert.ok(result.fork)
  assert.notEqual(result.id, base.id)
  const original = await loadSession(base.id)
  assert.equal(original.desk.notes, edit.desk.notes)
  assert.equal(original.photos.point.src, base.photos.point.src)
  assert.deepEqual((await loadSession(result.id)).photos, {})
  assert.equal(a.monitor.outputBlocked(), false)
  assert.deepEqual(a.reasons, [''])
})

test('同一窗口也等本端遮挡，先推进本人游标再验权，其他窗口不得复活旧图', async t => {
  const { base, cursor, open, db, writer } = await setup(t)
  const own = open({ win: writer, owner: cursor }), peer = open()
  await Promise.all([own.monitor.ready, peer.monitor.ready])
  const write = saveSession({ ...base, photos: {} }, cursor)
  await turn()
  peer.cover.resolve()
  await turn()
  assert.equal(db.commits, 1)
  assert.equal(own.monitor.outputBlocked(), true)
  own.cover.resolve()
  await write
  await turn()
  assert.equal(own.monitor.outputBlocked(), false)
  assert.deepEqual(own.reasons, [''])
  assert.deepEqual(peer.reasons, ['', 'restricted'])
  assert.equal(cursor.archiveIssue, undefined)
})

for (const [name, operation, issue] of [
  ['改题名', base => renameSession(base.id, '修订稿', base), 'restricted'],
  ['删除', base => removeSession(base.id, { ...base, versions: [] }), 'deleted'],
]) test(name + '也先遮挡再入库，事务后由本地行决定旧窗口权限', async t => {
  const { base, open, db } = await setup(t)
  const a = open()
  await a.monitor.ready
  const change = operation(base)
  await turn()
  assert.equal(a.monitor.outputBlocked(), true)
  assert.equal(db.commits, 1)
  a.cover.resolve()
  await change
  await turn()
  assert.equal(db.commits, 2)
  assert.deepEqual(a.reasons, ['', issue])
  assert.equal(a.monitor.outputBlocked(), true)
})

test('同时等待的两个撤权写入串行复核，关闭窗口释放全部读锁', async t => {
  const { base, cursor, open, db, bus } = await setup(t)
  const a = open()
  await a.monitor.ready
  const first = saveSession({ ...base, photos: {} }, cursor)
  const second = saveSession({ ...base, desk: { hideNames: true } }, startArchive(base, true))
  const outcomes = Promise.allSettled([first, second])
  await turn()
  assert.equal(db.commits, 1)
  assert.equal(a.monitor.outputBlocked(), true)
  a.cover.resolve()
  const results = await outcomes
  await turn()
  assert.equal(results.filter(item => item.status === 'fulfilled').length, 1)
  assert.equal(results.find(item => item.status === 'rejected').reason.name, 'ArchiveError')
  assert.equal(db.commits, 2)
  assert.equal(a.monitor.outputBlocked(), true)
  assert.deepEqual(a.edges, [true, false])
  a.monitor.close()
  await turn()
  assert.deepEqual(await bus.locks.query(), { held: [], pending: [] })
})

test('遮挡已经发出但投影还未确认时退出观察，不把注销当成投影回执', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { base, cursor, open, db, bus } = await setup(t)
  const a = open()
  await a.monitor.ready
  const writing = saveSession({ ...base, photos: {} }, cursor)
  const result = writing.then(() => 'committed', error => error.name)
  await turn()
  assert.equal(a.monitor.outputBlocked(), true)
  a.monitor.close()
  await turn()
  assert.equal(db.commits, 1)
  t.mock.timers.tick(2000)
  assert.equal(await result, 'ArchiveError')
  await turn()
  assert.equal(db.commits, 1)
  assert.deepEqual(await bus.locks.query(), { held: [], pending: [] })
  assert.deepEqual(a.reads, [1])
})

test('登记暂不可用时不能发布，显式重试重新登记并读取，不能仅靠广播解除', async t => {
  const { open, bus, base } = await setup(t)
  const win = bus.window()
  win.navigator.locks = { ...bus.locks, request() { throw Error('not available') } }
  const a = open({ win })
  assert.equal(await a.monitor.ready, false)
  assert.equal(a.monitor.outputBlocked(), true)
  assert.deepEqual(a.reasons, ['unavailable'])
  const other = bus.window()
  const channel = new other.BroadcastChannel('zhiyu-archive-check/' + base.id)
  channel.postMessage('check')
  await turn()
  assert.equal(a.monitor.outputBlocked(), true)
  assert.deepEqual(a.reads, [])
  channel.close()
  win.navigator.locks = bus.locks
  const writer = globalThis.window
  globalThis.window = win
  const retry = a.monitor.retry()
  globalThis.window = writer
  assert.equal(await retry, true)
  assert.deepEqual(a.reads, [1])
  assert.equal(a.monitor.outputBlocked(), false)
  assert.deepEqual(a.reasons, ['unavailable', ''])
})

test('同图撤署名经存档、发布、接收、清黑确认、真实重读，核准前重连仍被拦住', async t => {
  const { base, open, db } = await setup(t)
  // Inert metadata only. The source is never requested.
  const photo = { src: '/art/shape.png', source: 'https://commons.wikimedia.org/wiki/File:Unit_shape.png',
    title: '轮廓图', license: 'Public domain' }
  const missing = { ...photo }
  delete missing.title
  assert.ok(publicPhoto(photo, []))
  assert.equal(publicPhoto(missing, []), null)
  await saveSession({ ...base, photos: { point: photo } })
  const row = await loadSession(base.id)
  const wire = publisher(), receiver = subscriber(crypto.randomUUID(), () => 0)
  assert.ok(wire.connect(receiver.challenge))
  const local = archiveCurtain(), remote = archiveCurtain()
  const ticks = []
  const clock = { requestAnimationFrame(fn) { ticks.push(fn) }, cancelAnimationFrame() {} }
  const step = () => { for (const fn of ticks.splice(0)) fn() }
  const releaseRead = latch(), order = []
  const sendBlack = () => {
    const packet = wire.issue({ type: 'show', data: { blackout: true } })
    local.stamp(packet)
    assert.ok(receiver.accept(packet))
    order.push('accepted')
    remote.shown(packet, (challenge, reply) => {
      order.push('receipt')
      assert.equal(local.accept({ type: 'covered', challenge, ...reply }), true)
    }, clock)
  }
  const a = open({ row, protect: (mask, signal) => local.protect(() => {
    mask()
    assert.equal(a.monitor.outputBlocked(), true)
    order.push('masked')
    sendBlack()
  }, signal, true, sendBlack, clock), read: async owner => {
    if (db.commits > 2) {
      order.push('checking')
      await releaseRead.promise
    }
    return archiveAccess(owner)
  } })
  assert.equal(await a.monitor.ready, true)
  const writing = saveSession({ ...row, photos: { point: missing } }, startArchive(row, true))
  await turn()
  assert.deepEqual(order, ['masked', 'accepted'])
  step()
  await turn()
  assert.equal(db.commits, 2)
  step()
  await writing
  await turn()
  assert.equal(db.commits, 3)
  assert.deepEqual(order, ['masked', 'accepted', 'receipt', 'checking'])
  assert.equal((await loadSession(base.id)).photos.point.src, photo.src)
  assert.equal(a.monitor.outputBlocked(), true)
  const connected = a.monitor.reconnect()
  releaseRead.resolve()
  assert.equal(await connected, false)
  assert.deepEqual(a.reasons, ['', 'restricted'])
  assert.deepEqual(a.edges, [true, false])
  assert.equal(a.monitor.outputBlocked(), true)
})

test('读锁重新登记失败不得抢在遮挡回执之前放行写入', async t => {
  const { base, cursor, open, db, bus } = await setup(t)
  const win = bus.window()
  let registrations = 0
  win.navigator.locks = { ...bus.locks, request(...args) {
    if (++registrations === 2) return Promise.reject(Error('registration lost'))
    return bus.locks.request(...args)
  } }
  const a = open({ win })
  assert.equal(await a.monitor.ready, true)
  const writing = saveSession({ ...base, photos: {} }, cursor)
  await turn()
  assert.equal(db.commits, 1)
  assert.equal(a.monitor.outputBlocked(), true)
  a.cover.resolve()
  await writing
  await turn()
  assert.equal(db.commits, 2)
  assert.equal(a.monitor.outputBlocked(), true)
  const writer = globalThis.window
  globalThis.window = win
  const retry = a.monitor.retry()
  globalThis.window = writer
  assert.equal(await retry, false)
  assert.equal(a.owner.archiveIssue, 'restricted')
})

test('已被永久撤权的打开对象不再占有读锁，也不能靠重连重新取得权限', async t => {
  const { base, cursor, open, bus } = await setup(t)
  const a = open()
  await a.monitor.ready
  a.cover.resolve()
  await saveSession({ ...base, photos: {} }, cursor)
  await turn()
  assert.equal(a.owner.archiveIssue, 'restricted')
  assert.deepEqual(await bus.locks.query(), { held: [], pending: [] })
  assert.equal(await a.monitor.reconnect(), false)
  assert.equal(a.monitor.outputBlocked(), true)
})

test('原题名不变时无需投影回执，仍保持原来的写后核对', async t => {
  const { base, db, open, bus } = await setup(t)
  const a = open()
  await a.monitor.ready
  const writing = renameSession(base.id, base.title, base)
  await turn()
  const commits = db.commits
  a.cover.resolve()
  await writing
  await turn()
  assert.equal(commits, 2)
  assert.equal(bus.requests.includes('exclusive'), false)
  assert.deepEqual(a.reasons, [''])
  assert.equal(a.monitor.outputBlocked(), false)
})
