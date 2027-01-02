import test from 'node:test'
import assert from 'node:assert/strict'
import { publisher, subscriber } from '../src/engine/publication.js'
import { archiveCurtain } from '../src/archiveCurtain.js'

const turn = () => new Promise(done => setImmediate(done))
function frames() {
  const callbacks = new Set()
  return {
    requestAnimationFrame(fn) { callbacks.add(fn); return fn },
    cancelAnimationFrame(fn) { callbacks.delete(fn) },
    step() {
      for (const fn of [...callbacks]) { callbacks.delete(fn); fn() }
    },
    get size() { return callbacks.size },
  }
}

function link() {
  const room = frames(), screen = frames(), fence = archiveCurtain()
  const wire = publisher(), receiver = subscriber(crypto.randomUUID(), () => 0)
  assert.equal(wire.connect(receiver.challenge), true)
  const controller = new AbortController(), packets = []
  const send = () => {
    const packet = wire.issue({ type: 'show', data: { blackout: true } })
    if (!packet) return
    fence.stamp(packet)
    packets.push(packet)
  }
  return { room, screen, wire, receiver, fence, send, controller, packets }
}

test('讲者和已接受清黑的投影均跨过渲染机会才可继续，错代回执无效', async () => {
  const { room, screen, wire, receiver, fence, send, controller, packets } = link()
  const show = wire.issue({ type: 'show', data: { infinite: { graph: {} } } })
  fence.stamp(show)
  assert.equal(show.cover, undefined)
  assert.equal(receiver.accept(show), true)
  const old = wire.issue({ type: 'canvas-view', data: {} })
  let allowed = false
  const wait = fence.protect(send, controller.signal, true, send, room).then(() => { allowed = true })
  assert.equal(packets.length, 1)
  const black = packets[0]
  assert.deepEqual(black.data, { blackout: true })
  assert.equal(receiver.accept(black), true)
  assert.equal(receiver.accept(old), false)
  const { challenge, cover, version } = black
  assert.ok(cover)
  const receipt = { type: 'covered', challenge, cover, version }
  for (const wrong of [{ type: 'paintAck' }, { challenge: crypto.randomUUID() },
    { cover: crypto.randomUUID() }, { version: version - 1 }])
    assert.equal(fence.accept({ ...receipt, ...wrong }), false)
  const projection = archiveCurtain()
  const replies = []
  projection.shown(black, (challenge, fields) => {
    const ack = { type: 'covered', challenge, ...fields }
    replies.push(ack)
    assert.equal(fence.accept(ack), true)
  }, screen)
  screen.step()
  room.step()
  await turn()
  assert.deepEqual(replies, [])
  assert.equal(allowed, false)
  screen.step()
  await turn()
  assert.deepEqual(replies, [receipt])
  assert.equal(allowed, false)
  room.step()
  await wait
  assert.equal(allowed, true)
  assert.equal(fence.accept(receipt), false)
  assert.equal(room.size + screen.size, 0)
})

test('已在重验时补发一次独立清黑，讲者完成不能代替投影确认，断连迟到确认无效', async () => {
  const { room, fence, wire, controller, send, packets } = link()
  const failed = assert.rejects(fence.protect(() => {}, controller.signal, true, send, room), { name: 'AbortError' })
  assert.equal(packets.length, 1)
  const old = packets[0]
  room.step()
  room.step()
  await turn()
  controller.abort()
  await failed
  assert.equal(wire.disconnect(old.challenge), true)
  assert.equal(wire.connect(crypto.randomUUID()), true)
  const next = fence.protect(send, new AbortController().signal, false, send, room)
  assert.equal(packets.length, 2)
  assert.equal(fence.accept({ ...old, type: 'covered' }), false)
  assert.equal(fence.accept({ ...packets[1], type: 'covered' }), true)
  await next
})

test('未连接投影无需等远端，没有公开舞台不要求模拟画面，取消后释放帧请求', async () => {
  const { room, fence, wire, controller, send, packets } = link()
  wire.endSession()
  let masked = 0
  const mask = () => { masked++ }
  await fence.protect(mask, controller.signal, false, send, room)
  assert.equal(masked, 1)
  assert.equal(room.size, 0)
  const failed = assert.rejects(fence.protect(mask, controller.signal, true, send, room), { name: 'AbortError' })
  assert.equal(room.size, 1)
  controller.abort()
  await failed
  assert.equal(room.size, 0)
  assert.deepEqual(packets, [])
})

test('清黑若已被新展示替代不能确认，普通临时清黑不启动额外帧任务', async () => {
  const { screen, receiver, wire } = link()
  const projection = archiveCurtain(), replies = []
  function show(data, cover) {
    const packet = wire.issue({ type: 'show', data, cover })
    assert.equal(receiver.accept(packet), true)
    projection.shown(packet, (_, reply) => replies.push(reply), screen)
  }
  show({ blackout: true })
  assert.equal(screen.size, 0)
  show({ blackout: true }, crypto.randomUUID())
  assert.equal(screen.size, 1)
  screen.step()
  show({ live: { outline: [] } })
  screen.step()
  await turn()
  assert.deepEqual(replies, [])
})
