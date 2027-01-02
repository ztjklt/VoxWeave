import assert from 'node:assert/strict'
import { test } from 'node:test'
import { connectMap, mapCoverGroup, mapLeaseMs } from '../server/mapProtocol.js'
import { coverMapRoom } from '../src/mapCover.js'
import { archiveCurtain, coverForWrite } from '../src/archiveCurtain.js'

const nonce = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const scene = { title: '留声装置', nodes: [{ id: 'a', label: '导管' }], links: [] }
const snapshot = (version, map, cover) => ({ type: 'snapshot', version, map, cover, remainingMs: 60000 })
const tick = () => new Promise(resolve => setImmediate(resolve))
function frames() {
  const jobs = new Map()
  let id = 0
  return {
    requestAnimationFrame(fn) { jobs.set(++id, fn); return id },
    cancelAnimationFrame(id) { jobs.delete(id) },
    step() { for (const [key, fn] of [...jobs]) if (jobs.delete(key)) fn() },
    get pending() { return jobs.size },
  }
}

function phone(t) {
  const page = Object.assign(new EventTarget(), frames())
  page.location = { hash: '#' + 'q'.repeat(32), host: 'mock.invalid' }
  page.document = Object.assign(new EventTarget(), { visibilityState: 'visible', hidden: false })
  const sockets = [], sent = [], updates = [], status = []
  page.WebSocket = class {
    constructor() { sockets.push(this); this.readyState = 1 }
    send(json) { sent.push({ peer: this, data: JSON.parse(json) }) }
    close() { this.readyState = 3 }
    push(frame) { this.onmessage({ data: JSON.stringify(frame) }) }
  }
  const stop = connectMap({
    onMap(map, version, paint, clear) {
      updates.push({ map, version, paint, clear })
      if (!map) assert.equal(paint, undefined)
      if (map) assert.equal(clear, undefined)
      paint?.()
      clear?.()
      clear?.()
    },
    onStatus: value => status.push(value),
    onCode: () => {},
  }, page)
  t.after(stop)
  return { page, sent, updates, status, sockets, stop }
}

function desk() {
  const wire = [], failures = []
  let now = 100, serial = 0
  const timers = new Set()
  const clock = {
    Date: { now: () => now }, crypto: { randomUUID: () => nonce(++serial) },
    setTimeout(fn) { timers.add(fn); return fn },
    clearTimeout(fn) { timers.delete(fn) },
    advance(ms) { now += ms },
    expire() { for (const fn of [...timers]) fn() },
  }
  const state = {
    ws: { readyState: 1, send: json => wire.push(JSON.parse(json)) },
    ready: true, version: 1, expiresAt: 60000, exposed: true, graph: scene, focus: 'a',
  }
  const controller = new AbortController()
  const begin = (mask = () => false, finish) =>
    coverMapRoom(state, controller.signal, mask, message => failures.push(message), clock, finish)
  function accept(fields = {}, origin = wire.at(-1)) {
    state.cover?.accept({
      cover: origin.cover, version: origin.version, total: 2, confirmed: 2, complete: true, ...fields,
    })
  }
  return { state, wire, failures, controller, clock, begin, accept, timers }
}

test('only a challenged blank frame uses a separate, unthrottled, two-frame receipt', t => {
  const { page, sockets: [peer], sent, updates } = phone(t)
  peer.push(snapshot(1, scene))
  assert.deepEqual(sent.map(x => x.data), [{ type: 'paint', version: 1 }])
  peer.push(snapshot(2, null))
  assert.equal(updates.at(-1).clear, undefined)
  peer.push(snapshot(3, null, 'malformed'))
  assert.equal(updates.at(-1).clear, undefined)
  peer.push(snapshot(4, null, nonce(1)))
  assert.equal(updates.at(-1).map, null)
  page.step()
  assert.equal(sent.length, 1)
  page.step()
  assert.deepEqual(sent[1].data, { type: 'cleared', version: 4, cover: nonce(1) })
  updates.at(-1).clear()
  peer.push(snapshot(4, null, nonce(2)))
  page.step()
  page.step()
  assert.equal(sent.length, 2)
})

test('offline, hidden, frozen, renewed, expired and superseded pages cannot acknowledge stale pixels', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
  for (const reason of ['hidden', 'freeze', 'pagehide', 'offline', 'lease', 'superseded', 'stop']) {
    const { page, sockets, sent, updates, stop } = phone(t)
    const peer = sockets[0]
    peer.push(snapshot(10, scene))
    peer.push(snapshot(11, null, nonce(1)))
    page.step()
    if (reason === 'hidden') {
      page.document.hidden = true
      page.document.visibilityState = 'hidden'
      page.document.dispatchEvent(new Event('visibilitychange'))
      page.document.hidden = false
      page.document.visibilityState = 'visible'
      page.document.dispatchEvent(new Event('visibilitychange'))
    } else if (reason === 'freeze') {
      page.document.dispatchEvent(new Event('freeze'))
      page.document.dispatchEvent(new Event('resume'))
    } else if (reason === 'pagehide') {
      page.dispatchEvent(new Event('pagehide'))
      page.dispatchEvent(new Event('pageshow'))
    } else if (reason === 'offline') {
      peer.onclose({ code: 1006 })
      t.mock.timers.tick(501)
    } else if (reason === 'lease') t.mock.timers.tick(mapLeaseMs + 501)
    else if (reason === 'superseded') peer.push(snapshot(12, scene))
    else stop()
    if (sockets.length > 1) {
      peer.push(snapshot(13, scene))
      sockets.at(-1).push(snapshot(11, null))
      sockets.at(-1).push(snapshot(10, scene))
      assert.equal(updates.at(-1).map, null, reason)
    }
    page.step()
    page.step()
    assert.equal(sent.filter(x => x.data.type === 'cleared').length, 0, reason)
    stop()
  }
})

test('frozen membership requires every original socket, no duplicate, stale, or new guest stands in', () => {
  const out = [], group = mapCoverGroup(m => out.push(m))
  const peers = Array.from({ length: 100 }, () => ({ readyState: 1 }))
  for (const p of peers) group.expose(p)
  const receipt = { type: 'cleared', version: 3, cover: nonce(1) }
  group.begin(peers, 3, nonce(1), mapLeaseMs)
  for (const p of peers.slice(1).reverse()) {
    group.accept(p, receipt)
    group.accept(p, receipt)
  }
  group.accept({ readyState: 1 }, receipt)
  for (const fields of [{ version: 2 }, { cover: nonce(2) }, { type: 'paint' }])
    group.accept(peers[0], { ...receipt, ...fields })
  assert.equal(out.length, 0)
  group.accept(peers[0], receipt)
  group.accept(peers[0], receipt)
  assert.deepEqual(out, [{ clearance: { version: 3, cover: nonce(1), total: 100, confirmed: 100, complete: true } }])
  for (const p of peers) group.leave(p)
  group.begin([], 4, nonce(2), mapLeaseMs)
  assert.deepEqual(out[1].clearance, { version: 4, cover: nonce(2), total: 0, confirmed: 0, complete: true })
})

test('a dropped exposed reader stays unknown even when the current headcount falls to zero', () => {
  for (const kind of ['earlier', 'midway', 'already acknowledged', 'expired', 'restart']) {
    let now = 10
    const reports = [], group = mapCoverGroup(value => reports.push(value.clearance), () => now)
    const a = { readyState: 1 }, b = { readyState: 1 }
    group.expose(a)
    const message = { type: 'cleared', version: 5, cover: nonce(1) }
    if (kind === 'earlier') group.leave(a)
    group.begin(kind === 'earlier' ? [] : [a, b], 5, nonce(1), 500)
    if (kind === 'already acknowledged') group.accept(a, message)
    if (kind === 'midway' || kind === 'already acknowledged') group.leave(a)
    if (kind === 'expired') now += 500
    if (kind === 'restart') group.cancel()
    group.accept(a, message)
    group.accept(b, message)
    assert.deepEqual(reports.map(r => r.complete), [false], kind)
  }
})

test('no share and a verified zero-member share do not manufacture visibility or a paint', async () => {
  const s = desk()
  let masks = 0
  const mask = () => { masks++; return false }
  assert.equal(await coverMapRoom(null, s.controller.signal, mask), false)
  const receipt = s.begin(mask)
  s.accept({ total: 0, confirmed: 0 })
  assert.equal(await receipt, false)
  assert.equal(masks, 2)
  assert.deepEqual(s.wire, [{ type: 'blackout', version: 2, cover: nonce(1) }])
  assert.equal(s.state.graph, undefined)
  assert.equal(s.state.exposed, false)
  assert.equal(s.timers.size, 0)
})

test('projection and mobile commitments both precede the existing final local presentation cycle', async () => {
  for (const first of ['projection', 'mobile']) {
    const s = desk(), local = frames(), curtain = archiveCurtain()
    let packet, committed = false
    const send = () => {
      packet = { type: 'show', data: { blackout: true }, challenge: 'projector', version: 9 }
      curtain.stamp(packet)
    }
    const protect = (mask, signal) => curtain.protect(mask, signal, true, send, local)
    const guard = (_, begin, finish) => s.begin(begin, finish)
    const work = coverForWrite(protect, send, s.controller.signal, local, guard).then(() => { committed = true })
    assert.ok(packet.cover)
    assert.equal(s.wire.length, 1)
    const ack = () => assert.ok(curtain.accept({ ...packet, type: 'covered' }))
    if (first === 'projection') ack()
    else s.accept()
    local.step()
    local.step()
    await tick()
    assert.equal(committed, false)
    assert.equal(local.pending, 0)
    if (first === 'projection') s.accept()
    else ack()
    await tick()
    local.step()
    assert.equal(committed, false)
    local.step()
    await work
    assert.equal(committed, true)
  }
})

test('interrupted clearance fails closed across 36 repeated attempts and permits a new local retry', async () => {
  const incidents = [
    'old reader', 'late timer', 'offline', 'not ready', 'aborted', 'expired share',
    'partial', 'unknown', 'invalid', 'overlap', 'lost permission', 'transport',
  ]
  for (let i = 0; i < 36; i++) {
    const kind = incidents[i % incidents.length], s = desk()
    if (kind === 'not ready') s.state.ready = false
    if (kind === 'expired share') s.state.expiresAt = 100
    if (kind === 'transport') s.state.ws.send = () => { throw Error('closed') }
    let masks = 0
    const promise = s.begin(() => { masks++; return false })
    const rejected = assert.rejects(promise)
    if (kind === 'old reader') s.clock.expire()
    if (kind === 'late timer') { s.clock.advance(1800); s.accept() }
    if (kind === 'offline') { s.state.ws.readyState = 3; s.accept() }
    if (kind === 'aborted') s.controller.abort()
    if (kind === 'partial') s.accept({ confirmed: 1 })
    if (kind === 'unknown') s.accept({ complete: false })
    if (kind === 'invalid') s.accept({ total: 101, confirmed: 101 })
    if (kind === 'overlap') await assert.rejects(s.begin())
    if (kind === 'lost permission') s.state.cover.cancel()
    await rejected
    assert.equal(masks, 1, kind)
    assert.equal(s.failures.length, 1, kind)
    assert.equal(s.state.ready, false, kind)
    assert.equal(s.state.cover, null, kind)
    assert.equal(s.timers.size, 0, kind)
    assert.equal(await coverMapRoom(null, new AbortController().signal, () => false), false)
  }
})

test('a second protection of an already black room demands a fresh nonce and version', async () => {
  const s = desk()
  const first = s.begin()
  const previous = s.wire[0]
  s.accept()
  assert.equal(await first, true)
  let retired = false
  const second = s.begin().then(() => { retired = true })
  s.accept({}, previous)
  s.accept({ cover: previous.cover })
  s.accept({ version: previous.version })
  await tick()
  assert.equal(retired, false)
  assert.equal(s.wire.length, 2)
  s.accept()
  await second
  assert.equal(retired, true)
})

test('aborting at each presentation boundary drains both frame queues and revokes the challenge', async () => {
  for (const point of ['phone only', 'projection only', 'both', 'last frame', 'neither']) {
    const s = desk(), local = frames(), curtain = archiveCurtain()
    let packet
    const send = () => {
      packet = { type: 'show', data: { blackout: true }, challenge: 'projector', version: 12 }
      curtain.stamp(packet)
    }
    const protect = (mask, signal) => curtain.protect(mask, signal, true, send, local)
    const guard = (_, begin, finish) => s.begin(begin, finish)
    const fail = assert.rejects(coverForWrite(protect, send, s.controller.signal, local, guard))
    const covered = { ...packet, type: 'covered' }
    if (point !== 'neither') {
      if (point !== 'projection only') s.accept()
      if (point !== 'phone only') assert.equal(curtain.accept(covered), true)
      local.step()
      local.step()
      await tick()
    }
    if (point === 'last frame' || point === 'both') assert.equal(local.pending, 1)
    if (point === 'last frame') local.step()
    s.controller.abort()
    await fail
    await tick()
    assert.equal(curtain.accept(covered), false)
    assert.equal(s.state.ready, false)
    assert.equal(s.state.cover, null)
    assert.equal(s.timers.size, 0)
    assert.equal(local.pending, 0)
    assert.equal(s.failures.length, 1)
    if (point === 'projection only') assert.match(s.failures[0], /^手机端/u)
    if (point === 'phone only') assert.match(s.failures[0], /^展示窗口/u)
    if (point === 'last frame' || point === 'both') assert.match(s.failures[0], /^讲者窗口/u)
  }
})

test('a heartbeat ahead of a delayed withdrawal immediately hides content and cannot itself authorize a write', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
  const { page, sockets: [peer], sent, updates, status } = phone(t)
  peer.push(snapshot(6, scene))
  peer.push({ type: 'pulse', version: 7 })
  assert.equal(updates.at(-1).map, null)
  assert.equal(updates.at(-1).clear, undefined)
  assert.equal(status.at(-1), 'blackout')
  page.step()
  page.step()
  assert.equal(sent.length, 1)
  t.mock.timers.tick(410)
  peer.push(snapshot(7, null, nonce(6)))
  assert.equal(updates.at(-1).map, null)
  page.step()
  assert.equal(sent.length, 1)
  page.step()
  assert.equal(peer.readyState, 1)
  assert.deepEqual(sent.at(-1), { peer, data: { type: 'cleared', version: 7, cover: nonce(6) } })
})

test('a missing or mismatched withdrawal stays dark, never borrows another socket or extends the lease', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
  for (const reason of ['late', 'lease', 'expiry', 'old', 'live', 'malformed', 'future', 'echo', 'hidden']) {
    const { page, sockets: [peer], sent, updates, stop } = phone(t)
    peer.push({ ...snapshot(6, scene), remainingMs: reason === 'expiry' ? 300 : 60000 })
    if (reason === 'lease') t.mock.timers.tick(mapLeaseMs - 1)
    peer.push({ type: 'pulse', version: 7 })
    assert.equal(updates.at(-1).map, null)
    if (reason === 'late') t.mock.timers.tick(501)
    if (reason === 'expiry') t.mock.timers.tick(300)
    if (reason === 'lease') t.mock.timers.tick(1)
    if (reason === 'old') peer.push(snapshot(6, scene))
    if (reason === 'live') peer.push(snapshot(7, scene))
    if (reason === 'malformed') peer.push(snapshot(7, null, 'bad'))
    if (reason === 'future') peer.push(snapshot(8, null, nonce(7)))
    if (reason === 'echo') peer.push({ type: 'pulse', version: 6 })
    if (reason === 'hidden') {
      page.document.hidden = true
      page.document.dispatchEvent(new Event('visibilitychange'))
    }
    peer.push(snapshot(7, null, nonce(6)))
    page.step()
    page.step()
    assert.equal(peer.readyState, 3, reason)
    assert.equal(sent.length, 1, reason)
    assert.deepEqual(updates.map(x => x.map), [scene, null], reason)
    stop()
  }
})
