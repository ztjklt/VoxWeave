import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createShadow, posterClock } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { publicationRights, revoked } from '../src/engine/publication.js'
import { snapshotFor } from '../src/engine/storage.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { clockLabel } from '../src/listen.js'
import { stageView } from '../src/editorial.js'
import { archiveAccess, canvasData, deskData, startArchive } from '../src/sessions.js'
import { versionRestricted } from '../src/archiveSafety.js'
import { observeArchive } from '../src/archivePublication.js'
import { reopenMaterials } from '../src/presentationScope.js'
import { activePresentation } from '../src/presentation.js'

// Independent synthetic evidence. Only serialized JS values move through the
// archive boundary. Never open IndexedDB or execute a real recording or display.
const originals = ['窑炉剖视图', '黏土分布图'].map((title, i) => ({
  id: 'paper-' + i, title, keywords: '', visibility: 'auto',
  src: 'data:image/png;base64,' + Buffer.from('drawing' + i).toString('base64'),
}))
const [a, b] = originals.map(c => c.src)
const show = '请看窑炉剖视图。'
const other = '大家看黏土分布图。'
const stop = '这张图先不要展示。'
const takeDown = '请撤下这张图。'
const neutral = '接着讨论陶泥成型的过程。'
const topics = s => s.outline.map(t => ({ id: t.topicId, label: t.label }))
const allPoints = graph => graph.branches.flatMap(b => b.groups.flatMap(g => g.items))

function project(live, desk, shadow, prev) {
  const cards = activePresentation(desk)?.cards
  const projection = projectStage(stageView(live), shadow, { presentationCards: cards }, prev?.projection)
  const rights = publicationRights(live, projection, shadow.rows, false)
  const items = allPoints(projection.graph)
  const images = items.filter(p => p.poster).map(p => p.image)
  return { live, desk, shadow, projection, rights, items, images }
}
function begin(cards = originals) {
  const desk = deskData({ presentation: { version: 2, outline: '', terms: [], sections: [], cards } })
  assert.equal(desk.presentation.cards.length, cards.length)
  const live = { id: 'lineage', title: '陶瓷工艺', speech: 'whisper', writer: 'excerpt',
    theme: 'ink', autoArt: false, outline: [], sources: {}, records: [] }
  return { live, desk, shadow: createShadow(live.id) }
}
// Studio stores the formatted clock on the row. Only the live shadow gets
// the original precise start/end during enqueue.
function append(prev, text, patch = {}, begin = prev.live.records.length * 2, end = begin + 1) {
  const { live, desk, shadow } = prev
  const record = { text, recorded: true, speaker: '甲', at: clockLabel(begin), to: clockLabel(end), ...patch }
  const records = [...live.records, record]
  shadow.sync(records, topics(live), { begin, end })
  const next = record.private || record.withdrawn ? {} : recordedExcerpt(live, record, records.length - 1, shadow.rows)
  const state = !next.outline || next.reason || next.revisit ? {} :
    { outline: next.outline, sources: next.sources, ...(next.spokenEdits && { spokenEdits: next.spokenEdits }) }
  return project({ ...live, ...state, records }, desk, shadow, prev)
}
function save({ live, desk, shadow, projection }) {
  const data = { ...live, desk }
  data.engineV2 = snapshotFor(data, shadow, [], [], projection)
  const copy = canvasData(structuredClone(data))
  assert.ok(copy.engineV2 && !copy.needsReview)
  return copy
}
function reopen(stored) {
  const { desk, ...live } = canvasData(structuredClone(stored))
  const opened = reopenMaterials(deskData(desk), live)
  const shadow = createShadow(live.id)
  shadow.sync(live.records, topics(live), { restoring: true, snapshot: live.engineV2 })
  return project(live, opened.desk, shadow)
}

test('撤图后追加与重开不回填，重新要求另一张图不复活第一张', () => {
  const first = append(begin(), show)
  const after = append(first, stop)
  assert.deepEqual(first.images, [a])
  assert.deepEqual(after.images, [])
  assert.ok(revoked(first.rights, after.rights))
  assert.equal(after.shadow.rows.at(-1).text, '')
  const saved = save(after) // The same shadow advances in-place with the next append.
  for (const frame of [after, append(after, neutral), reopen(saved)]) {
    assert.deepEqual(frame.images, [])
    const graph = JSON.stringify(frame.projection.graph)
    assert.ok(!graph.includes(a) && !graph.includes(stop) && !graph.includes('posterVeto'))
  }
  const back = reopen(save(append(begin(), show)))
  const next = append(append(back, stop), other)
  assert.deepEqual(next.images, [b])
  assert.deepEqual(reopen(save(next)).images, [b])
})

for (const [kind, command] of [['屏蔽', stop], ['公开', takeDown]]) {
  test(kind + '撤图后按存档格式重开，不能因秒数取整改回展示', () => {
    const first = append(begin(), show, {}, 0.1, 1.8)
    const after = append(first, command, {}, 5.1, 6)
    assert.deepEqual(first.images, [a])
    assert.deepEqual(after.images, [])
    assert.ok(revoked(first.rights, after.rights))
    assert.deepEqual(reopen(save(after)).images, [])
  })

  test(kind + '撤图后旧版与另一窗口不能恢复仍展示原图的画布', () => {
    const first = append(begin(), show)
    const before = save(first)
    const after = save(append(first, command))
    assert.deepEqual(reopen(before).images, [a])
    assert.deepEqual(reopen(after).images, [])
    assert.deepEqual({
      archive: versionRestricted(before, after), peer: versionRestricted(before, after, { live: true }),
    }, { archive: true, peer: true })
  })

  test(kind + '撤图不服从私有、撤回、待核或来自其他人的命令', () => {
    for (const patch of [{ private: true }, { withdrawn: true }, { speaker: '乙' }, { speakerReview: true },
      { checking: true }, { partial: true }, { gapReview: true }, { verifiedShort: true }, { provisional: true }])
      assert.deepEqual(append(append(begin(), show), command, patch).images, [a], JSON.stringify(patch))
  })

  test(kind + '撤图不应由文件、未录入的笔记或回放片段代理发出', () => {
    const failed = []
    for (const patch of [{ imported: true }, { recorded: false }, { replayed: true }]) {
      const after = append(append(begin(), show), command, patch)
      if (after.images.length !== 1 || after.images[0] !== a) failed.push(patch)
    }
    assert.deepEqual(failed, [])
  })

  test(kind + '不能使用早于被撤图发言的倒序结果', () => {
    const first = append(begin(), show, {}, 12, 14)
    assert.deepEqual(append(first, command, {}, 2, 4).images, [a])
  })

  test(kind + '间隔实际已超过上限，重开不把三秒多的间隔当成三秒撤图', () => {
    const first = append(begin(), show, {}, 0, 1.1)
    const after = append(first, command, {}, 4.9, 6)
    assert.deepEqual(after.images, [a])
    assert.deepEqual(reopen(save(after)).images, [a])
  })
}

test('无害追加、跨人或相邻命令没有指向旧图，不阻止恢复手选', () => {
  for (const input of [[neutral], [stop, { speaker: '乙' }], [takeDown, { private: true }],
    [stop, {}, 9, 10], [other]]) {
    const first = append(begin(), show)
    const before = save(first)
    const after = save(append(first, ...input))
    assert.ok(reopen(after).images.includes(a))
    assert.equal(versionRestricted(before, after), false, input[0])
    assert.equal(versionRestricted(before, after, { live: true }), false, input[0])
  }
  const head = append(begin(), show)
  const before = save(head)
  const end = save(append(append(head, other), stop))
  assert.deepEqual(reopen(end).images, [a])
  assert.equal(versionRestricted(before, end), false)
})

test('同一位图迟后重新获准也不能恢复之前那次的旧图锚点', () => {
  const first = append(begin(), show)
  const before = save(first)
  const after = save(append(append(first, stop), show))
  assert.deepEqual(reopen(after).images, [a])
  assert.ok(versionRestricted(before, after))
  assert.ok(versionRestricted(before, after, { live: true }))
})

test('快速授权恢复失效，仍在展示的窗口必须撤图', () => {
  const cards = originals.map(c => ({ ...c, quickGranted: true }))
  const first = append(begin(cards), show)
  const before = save(first)
  const after = save(append(first, stop))
  assert.deepEqual(first.images, [a])
  assert.deepEqual(reopen(before).images, [])
  assert.deepEqual(reopen(after).images, [])
  assert.equal(versionRestricted(before, after), false)
  assert.equal(versionRestricted(before, after, { live: true }), true)
})

test('只保留相邻已定稿发言的局部时钟，不改变记录、图与公开事件', () => {
  const first = append(begin(), show, {}, 0.3, 1.8)
  const before = save(first)
  assert.equal(before.engineV2.posterTimes, undefined)
  const after = append(first, stop, {}, 5.1, 6)
  const saved = save(append(after, neutral, {}, 7.1, 8.7))
  assert.deepEqual(saved.engineV2.posterTimes, [[0, null, 800], [1, 100, null]])
  const restored = reopen(saved)
  const [prior, cue] = restored.shadow.rows
  assert.equal(prior.beginMs, undefined)
  assert.equal(cue.beginMs, undefined)
  assert.equal(posterClock(prior).endMs, 1800)
  assert.equal(posterClock(cue).beginMs, 5100)
  assert.deepEqual(save(restored).engineV2.posterTimes, saved.engineV2.posterTimes)
  assert.ok(!JSON.stringify([restored.live.records, restored.projection.graph, restored.shadow.report()])
    .includes('posterTimes'))
  for (const patch of [{ private: true }, { speaker: '乙' }, { replayed: true }, { checking: true }]) {
    const held = append(append(begin(), show, {}, 0.3, 1.8), stop, patch, 5.1, 6)
    assert.equal(save(held).engineV2.posterTimes, undefined)
  }
  for (const modify of [
    s => { delete s.posterTimes },
    s => { s.posterTimes[0][2] = 200 },
    s => { s.posterTimes[1][1] = -5 },
    s => { s.posterTimes.push([2, 999, null]) },
    s => { s.posterTimes[0][0] = 5000 },
  ]) {
    const altered = structuredClone(saved)
    modify(altered.engineV2)
    const rejected = canvasData(altered)
    assert.ok(rejected.needsReview && !rejected.engineV2)
  }
})

test('两轮撤下互不串行，无时间歧义的两行不保存精度，旧版整秒时钟仍能读取', () => {
  const older = append(append(begin(), show), stop)
  const stored = save(older)
  assert.equal(stored.engineV2.posterTimes, undefined)
  const again = reopen(stored)
  assert.deepEqual(again.images, [])
  const request = append(again, other, {}, 6.2, 7.4)
  const removed = append(request, takeDown, {}, 9.3, 10.1)
  assert.deepEqual(removed.images, [])
  const snapshot = save(removed)
  assert.equal(snapshot.engineV2.posterTimes, undefined)
  assert.deepEqual(reopen(snapshot).images, [])
  assert.deepEqual(append(reopen(snapshot), show, {}, 12.2, 13.2).images, [a])
})

test('不把手放、跨人、转述和取消撤图解释为收紧旧授权', () => {
  const cards = originals.map(c => ({ ...c, visibility: 'manual' }))
  const first = append(begin(cards), show, {}, 0.2, 1.8)
  const old = save(first)
  const after = save(append(first, stop, {}, 5.1, 6.2))
  assert.equal(after.engineV2.posterTimes, undefined)
  assert.equal(versionRestricted(old, after), false)
  assert.equal(versionRestricted(old, after, { live: true }), false)
  assert.deepEqual(reopen(after).desk.presentation.cards, cards)
  for (const text of ['先别撤下这张图。', '取消撤图，继续讲。', '有人说“撤下这张图”。', '如果我说撤下这张图呢？']) {
    const entry = append(begin(), show)
    const before = save(entry)
    const current = save(append(entry, text))
    assert.deepEqual(reopen(current).images, [a], text)
    assert.equal(versionRestricted(before, current), false, text)
  }
})

test('晚到的确认只在发言已经正式可用后生效，重排后只按有效来源比较', () => {
  const pending = append(append(begin(), show), stop, { checking: true })
  const before = save(pending)
  assert.deepEqual(pending.images, [a])
  const after = save(append(append(begin(), show), stop))
  assert.deepEqual(reopen(after).images, [])
  assert.equal(versionRestricted(before, after), true)
  assert.equal(versionRestricted(before, after, { live: true }), true)
  const first = append(begin(), show)
  const original = save(first)
  const silent = { ...original, outline: [], sources: {} }
  delete silent.engineV2
  assert.deepEqual(reopen(silent).images, [a])
  const changed = save(append(first, stop))
  assert.ok(versionRestricted(silent, changed))
})

test('毫秒边界、跨小时和倒序结果在连续两次存档往返后仍保持原决定', () => {
  for (const [from, to, start, end, shown] of [
    [0.2, 1.1, 4.6, 5.2, false], [0.2, 1.1, 4.601, 5.2, true],
    [0.2, 1.8, 5.3, 5.9, false], [0.2, 1.8, 5.301, 5.9, true],
    [0.3, 1.9998, 5.5, 6.1, false], [3598.2, 3599.8, 3603.1, 3604.1, false],
    [0.8, 1.2, 0.3, 1.1, true], [0.1, 1.2, 2.7, 2, true],
  ]) {
    const original = append(append(begin(), show, {}, from, to), stop, {}, start, end)
    const back = reopen(save(original))
    for (const view of [original, back, reopen(save(back))])
      assert.deepEqual(view.images, shown ? [a] : [], JSON.stringify([from, to, start, end]))
  }
})

test('存档只读替身通知活动窗口，撤下旧图立即锁住，迟到的旧结果不能解锁', async t => {
  const state = append(begin(), show)
  const before = save(state)
  const after = save(append(state, stop))
  let current = before
  const db = {
    transaction(names, mode) {
      assert.deepEqual(names, ['sessions'])
      assert.equal(mode, 'readonly')
      const tx = { objectStore: () => ({
        get(id) {
          assert.equal(id, before.id)
          const request = { result: structuredClone(current) }
          queueMicrotask(() => { request.onsuccess(); tx.oncomplete() })
          return request
        },
      }) }
      return tx
    },
  }
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: { open() {
    const request = { result: db }
    queueMicrotask(() => request.onsuccess())
    return request
  } } })
  t.after(() => {
    db.onclose?.()
    if (prior) Object.defineProperty(globalThis, 'indexedDB', prior)
    else delete globalThis.indexedDB
  })
  const owner = startArchive(before, true)
  const monitor = observeArchive(owner, () => owner, () => {}, archiveAccess, () => () => {})
  t.after(() => monitor.close())
  assert.equal(await monitor.ready, true)
  assert.equal(monitor.outputBlocked(), false)
  current = after
  const confirmation = monitor.verify()
  assert.equal(monitor.outputBlocked(), true)
  assert.equal(await confirmation, false)
  assert.equal(owner.archiveIssue, 'restricted')
  current = before
  assert.equal(await monitor.verify(), false)
  assert.equal(monitor.outputBlocked(), true)
})
