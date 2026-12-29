import test from 'node:test'
import assert from 'node:assert/strict'
import { publisher, subscriber, publicationRights, revoked } from '../src/engine/publication.js'
import { connectMap, readMapFrame } from '../server/mapProtocol.js'
import { mapDelta } from '../server/mapRoom.js'

test('离开投影立即退订，旧页面的告别和重握手不能接管新投影', () => {
  const old = 'screen-001', next = 'screen-002'
  const send = publisher()
  const read = subscriber(old)
  const publish = (graph) => send.issue({ type: 'show', data: { infinite: { graph } } })
  assert.equal(send.connect(old), true)
  const first = publish({ label: '公开初稿' })
  const queued = publish({ label: '排队的旧图' })
  assert.ok(read.accept(first))
  assert.equal(send.disconnect(old), true)
  assert.equal(publish({}), null)
  read.renew(next)
  assert.equal(read.accept(queued), false)
  assert.equal(send.connect(next), true)
  assert.equal(send.disconnect(old), false)
  assert.equal(send.connect(old), false)
  assert.equal(send.connect(''), false)
  assert.equal(send.disconnect(null), false)
  assert.ok(read.accept(publish({ label: '现行画面' })))
  assert.equal(read.accept(queued), false)
  assert.ok(read.accept(send.issue({ type: 'show', data: { blackout: true } })))
  send.endSession()
  assert.equal(send.connect(next), false)
  assert.equal(publish({}), null)
  assert.ok(send.connect('screen-003'))
})

test('直接换窗仍能收到新撤销，迟到的旧挑战不能复用', () => {
  const send = publisher()
  const read = subscriber('window-a')
  send.connect(read.challenge)
  const old = send.issue({ type: 'show', data: { infinite: { graph: {} } } })
  read.renew('window-b')
  send.connect(read.challenge)
  assert.equal(send.disconnect('window-a'), false)
  assert.equal(send.connect('window-a'), false)
  assert.equal(read.accept(old), false)
  assert.ok(read.accept(send.issue({ type: 'show', data: { blackout: true } })))
})

test('旁注和缩略图在锁定期间撤回、换图或失去署名，都须重建公开帧', () => {
  const card = {
    id: 'note', summary: '公开说明', source: { url: 'https://example.invalid/public' },
    image: { src: 'A', author: '作者', license: '许可', url: 'https://example.invalid/picture' },
  }
  const rights = (...cards) => publicationRights({ id: 'talk' }, {}, [], false, { resources: { p: cards } })
  const before = rights(card)
  assert.ok(revoked(before, null))
  assert.equal(revoked(null, before), false)
  assert.ok(revoked(before, rights()))
  assert.ok(revoked(before, rights({ ...card, image: null })))
  assert.ok(revoked(before, rights({ ...card, summary: '' })))
  for (const field of ['src', 'title', 'author', 'license', 'url', 'licenseUrl'])
    assert.ok(revoked(before, rights({ ...card, image: { ...card.image, [field]: 'B' } })))
  assert.equal(revoked(before, rights({ id: 'added', summary: '新说明' }, structuredClone(card))), false)
  assert.equal(revoked(rights({ ...card, image: null }), before), false)
})

test('增量删除已打开的缩略图后，旧快照和同版本旧图均无效', () => {
  const node = { id: 'point', label: '公开内容' }
  const fresh = { title: '记录', focus: 'point', nodes: [node], links: [] }
  const old = { ...fresh, nodes: [{ ...node, resources: [{ name: '旁注', image: 'A' }] }] }
  const initial = { type: 'snapshot', version: 2, map: old }
  const next = readMapFrame(readMapFrame(null, initial), mapDelta(old, fresh, 2, 3))
  assert.deepEqual(next.map, fresh)
  assert.equal(readMapFrame(next, initial), null)
  assert.equal(readMapFrame(next, { ...initial, version: 3 }), null)
})

test('观众端挂起即清空，唤醒后断开的旧连接不再有写入机会', (t) => {
  const page = new EventTarget()
  const events = [], peers = []
  page.document = new EventTarget()
  page.location = { hash: '#' + 'X'.repeat(32), host: 'example.invalid' }
  page.WebSocket = class {
    constructor() { peers.push(this) }
    close() { this.closed = true }
    push(version, map) {
      this.onmessage({ data: JSON.stringify({ type: 'snapshot', version, map, remainingMs: 60000 }) })
    }
  }
  const stop = connectMap({ onMap: x => events.push(x), onCode() {}, onStatus() {} }, page)
  t.after(stop)
  const old = { nodes: [{ id: 'n', label: '旧图' }], links: [] }
  const current = { nodes: [{ id: 'n', label: '已更正' }], links: [] }
  peers[0].push(2, old)
  page.document.dispatchEvent(new Event('freeze'))
  assert.deepEqual(events, [old, null])
  assert.equal(peers[0].closed, true)
  page.document.dispatchEvent(new Event('resume'))
  page.dispatchEvent(new Event('pageshow'))
  assert.equal(peers.length, 2)
  peers[0].push(4, old)
  assert.deepEqual(events, [old, null])
  peers[1].push(3, current)
  peers[0].push(5, old)
  assert.deepEqual(events, [old, null, current])
  stop()
  page.document.dispatchEvent(new Event('resume'))
  assert.equal(peers.length, 2)
})
