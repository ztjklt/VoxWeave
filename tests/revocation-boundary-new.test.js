// Place in the target project's tests/ directory. No renderer, socket,
// database, external image, or clock-driven playback is needed.
import test from 'node:test'
import assert from 'node:assert/strict'
import { canvasData, incompleteArchive } from '../src/sessions.js'
import { versionRestricted } from '../src/archiveSafety.js'
import { observeArchive } from '../src/archivePublication.js'
import { publicMap } from '../src/publicMap.js'
import { publicationRights, publisher, revoked, subscriber } from '../src/engine/publication.js'

const label = '图形'
const src = '/art/synthetic-tile.png'
// The source is an inert format witness for publicImageCredit. Never dereference it.
const uncredited = {
  src, license: 'Public domain',
  source: 'https://commons.wikimedia.org/wiki/File:Synthetic_tile.png',
}
const credited = { ...uncredited, title: '蓝色拼片' }

function edition(photo, notes = '') {
  const row = {
    id: 'synthetic-board', title: '图形说明', page: 0, desk: { notes },
    outline: [{ label, points: ['观察拼片的排列'] }],
    records: [{ text: '观察拼片的排列。' }],
    photos: photo ? { [label]: { ...photo } } : {},
  }
  const saved = canvasData(row)
  assert.equal(incompleteArchive(row, saved), false)
  return saved
}

const picture = data => publicMap(data, false).photos[label]
const rights = data => publicationRights(data, { fallback: publicMap(data, false) }, [], false)

test('同图失去可核验的署名，当前公开图已隐藏，旧版也不能重新取得展示权', () => {
  const old = edition(credited)
  const current = edition(uncredited)
  assert.equal(picture(old)?.title, credited.title)
  assert.equal(old.photos[label].src, current.photos[label].src)
  assert.ok(!picture(current)?.src)
  assert.equal(revoked(rights(old), rights(current)), true)
  assert.equal(versionRestricted(old, current), true, '恢复旧版会带回当前已不能公开的图')
})

test('明确撤掉手选图注，图片仍可用，冻结的旧文字必须失效', () => {
  const old = edition({ src, caption: '浅色格标注' })
  const current = edition({ src })
  assert.equal(picture(old)?.caption, '浅色格标注')
  assert.equal(picture(current)?.src, src)
  assert.equal(picture(current)?.caption, undefined)
  assert.deepEqual({
    held: revoked(rights(old), rights(current)),
    archive: versionRestricted(old, current),
  }, { held: true, archive: true })
})

test('普通讲者手记不撤图，真正删除图片时冻结和档案两处均撤销', () => {
  const old = edition(credited)
  const annotated = edition(credited, '仅作核对')
  const removed = edition(null)
  for (const [current, expected] of [[annotated, false], [removed, true]]) {
    assert.equal(versionRestricted(old, current), expected)
    assert.equal(revoked(rights(old), rights(current)), expected)
  }
})

test('通知后重连必须重新核对同一张图的署名，旧打开对象不能自行恢复', async t => {
  const old = edition(credited)
  const owner = { id: old.id, observed: old }
  let stored = old
  let notify
  const changes = []
  // Only the read and notification transports are injected. Titles and
  // subtitles of the board itself do not change. Real archive policy decides.
  const monitor = observeArchive(owner, () => owner, reason => changes.push(reason),
    async cursor => versionRestricted(cursor.observed, stored) ? 'restricted' : '',
    (_owner, check) => { notify = check; return () => {} })
  t.after(() => monitor.close())
  assert.equal(await monitor.ready, true)
  stored = edition(uncredited)
  const checked = notify()
  const reconnect = monitor.reconnect()
  assert.equal(monitor.blocked(), true)
  const outcome = await Promise.all([checked, reconnect])
  stored = old
  const replay = await monitor.reconnect()
  assert.deepEqual({ outcome, replay, changes, blocked: monitor.blocked() }, {
    outcome: [false, false], replay: false, changes: ['', 'restricted'], blocked: true,
  })
})

test('清黑到达后拒绝迟到展示和增量，换代后不接受旧连接的包', () => {
  const first = 'synthetic-one'
  const next = 'synthetic-two'
  const outgoing = publisher()
  const incoming = subscriber(first, () => 0)
  const show = () => outgoing.issue({ type: 'show', data: { infinite: { graph: {} } } })
  const black = () => outgoing.issue({ type: 'show', data: { blackout: true } })
  assert.ok(outgoing.connect(first))
  assert.ok(incoming.accept(show()))
  const queued = show()
  assert.ok(incoming.accept(black()))
  assert.equal(incoming.accept(queued), false)
  for (const type of ['caption', 'canvas-view'])
    assert.equal(incoming.accept(outgoing.issue({ type, data: {} })), false)
  const previous = show()
  incoming.renew(next)
  assert.equal(incoming.accept(previous), false)
  assert.ok(outgoing.connect(next))
  assert.ok(incoming.accept(black()))
  assert.ok(incoming.accept(show()))
})
