// Supplemental only. Pure data, no storage, UI, network or scheduled replay.
import test from 'node:test'
import assert from 'node:assert/strict'
import { versionRestricted } from '../src/archiveSafety.js'
import { observeArchive } from '../src/archivePublication.js'
import { publicPhoto } from '../src/publicMap.js'
import { publicationRights, revoked } from '../src/engine/publication.js'

const tile = { src: '/art/neutral-shape.png' }
const board = photo => ({ id: 'synthetic', desk: {}, records: [], photos: { item: photo } })
const rights = photo => publicationRights(board(photo), {
  fallback: { photos: { item: publicPhoto(photo, []) } },
}, [], false)

test('新增公开图注和私有元数据变化不撤权，替换已公开的图注会撤权', () => {
  const first = { ...tile, caption: '横向纹理' }
  const second = { ...tile, caption: '纵向纹理' }
  const local = { src: '/relay/neutral-shape.png', caption: '仅供本人参考' }
  assert.equal(publicPhoto(first, []).caption, first.caption)
  assert.equal(publicPhoto(local, []).caption, undefined)
  for (const [a, b, lost] of [
    [tile, first, false], [first, second, true], [local, { src: local.src }, false],
  ]) {
    assert.equal(versionRestricted(board(a), board(b)), lost)
    assert.equal(revoked(rights(a), rights(b)), lost)
  }
})

test('署名回退仍产生完全相同的公开标题时保留授权', () => {
  // Inert citation syntax. Nothing dereferences the source.
  const fallback = { ...tile, source: 'https://commons.wikimedia.org/wiki/File:Neutral_shape.png',
    license: 'Public domain', credit: 'Commons · Shape' }
  const title = publicPhoto(fallback, [])?.title
  assert.ok(title)
  const explicit = { ...fallback, title }
  assert.equal(versionRestricted(board(explicit), board(fallback)), false)
  assert.equal(revoked(rights(explicit), rights(fallback)), false)
})

function deferred() {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}

function opening(t, read) {
  const owner = { id: 'synthetic', observed: board(tile) }
  const reasons = [], edges = []
  let notify
  const monitor = observeArchive(owner, () => owner, reason => reasons.push(reason), read,
    (_, check) => { notify = check; return () => {} },
    checking => edges.push([checking, monitor.outputBlocked()]))
  t.after(() => monitor.close())
  return { owner, monitor, notify, reasons, edges }
}

test('同轮信号立即暂停新输出，慢读补核后手记和追加图片不锁旧窗口', async t => {
  const entered = deferred(), slow = deferred()
  let reads = 0
  const { owner, monitor, notify, reasons, edges } = opening(t, cursor => {
    reads++
    if (reads === 1) return ''
    if (reads === 2) {
      entered.resolve()
      return slow.promise
    }
    assert.equal(monitor.outputBlocked(), true)
    const old = cursor.observed
    const next = { ...old, desk: { notes: '手记' }, photos: { ...old.photos, extra: tile } }
    return versionRestricted(old, next) ? 'restricted' : ''
  })
  assert.equal(await monitor.ready, true)
  const result = notify()
  assert.equal(monitor.outputBlocked(), true)
  assert.equal(monitor.blocked(), false)
  assert.equal(notify(), result)
  await entered.promise
  assert.equal(notify(), result)
  assert.equal(notify(), result)
  slow.resolve('')
  assert.equal(await result, true)
  assert.equal(reads, 3)
  assert.deepEqual(edges, [[true, true], [false, false]])
  assert.deepEqual(reasons, [''])
  assert.equal(monitor.outputBlocked(), false)
  assert.equal(owner.archiveIssue, undefined)
})

test('收到撤权结果后结束等待也不能放行，重连不能复活旧权限', async t => {
  let issue = ''
  const { monitor, notify, reasons, edges } = opening(t, () => issue)
  assert.equal(await monitor.ready, true)
  issue = 'restricted'
  const result = notify()
  assert.equal(monitor.outputBlocked(), true)
  assert.equal(await result, false)
  issue = ''
  assert.equal(await monitor.reconnect(), false)
  assert.equal(monitor.outputBlocked(), true)
  assert.deepEqual(edges, [[true, true], [false, true]])
  assert.deepEqual(reasons, ['', 'restricted'])
})

test('读失败时保护输出，重试成功可以恢复原打开对象', async t => {
  let failed = false
  const { owner, monitor, notify } = opening(t, () => {
    if (failed) throw Error('synthetic read failure')
    return ''
  })
  assert.equal(await monitor.ready, true)
  failed = true
  assert.equal(await notify(), false)
  assert.equal(monitor.outputBlocked(), true)
  assert.equal(owner.archiveIssue, undefined)
  failed = false
  assert.equal(await monitor.verify(), true)
  assert.equal(monitor.outputBlocked(), false)
})

test('旧打开对象关闭后迟到的成功结果不能通知界面放行', async t => {
  const entered = deferred(), slow = deferred()
  let initial = true
  const { monitor, notify, edges } = opening(t, () => {
    if (initial) return ''
    entered.resolve()
    return slow.promise
  })
  assert.equal(await monitor.ready, true)
  initial = false
  const result = notify()
  await entered.promise
  monitor.close()
  slow.resolve('')
  assert.equal(await result, false)
  assert.deepEqual(edges, [[true, true]])
  assert.equal(monitor.outputBlocked(), true)
})
