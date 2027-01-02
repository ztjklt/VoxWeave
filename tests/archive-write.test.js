import test from 'node:test'
import assert from 'node:assert/strict'
import { archiveStep, scheduleArchive, workingBookmark } from '../src/archiveWrite.js'
import { speakerReview, versionRestricted } from '../src/archiveSafety.js'
import { liveBudget, reserveLive, usedLive, versionBudget } from '../src/liveBudget.js'
import { mockCredential } from './fixtures/privacy.js'
import { correctionUndo } from '../src/corrections.js'
import { canvasData, startArchive } from '../src/sessions.js'

const sample = () => canvasData({
  id: 'hall', title: '工艺记录', writer: 'deepseek', speech: 'aliyun',
  records: [{ text: '工坊每月开放两天。', speaker: '甲', recorded: true }],
  sources: { 开放: [0] },
  outline: [{ topicId: 't1', label: '开放', points: ['工坊每月开放两天'], pointSources: [0] }],
  desk: { notes: '只给讲者看' },
})

test('只读重开和应用初次取景不写库，第一次改动和分段切换立即保存', () => {
  const first = { content: Symbol(), view: null, section: 't1' }
  const view = { focusId: 'v5' }
  const data = sample()
  const cursor = startArchive(data, true)
  assert.equal(archiveStep(cursor, first, view, data), 'opened')
  assert.equal(archiveStep(cursor, { ...first, view }), 'opened')
  assert.equal(archiveStep(cursor, first), 'drag')
  assert.equal(archiveStep(cursor, { ...first, section: 't2' }), 'write')
  assert.equal(archiveStep(cursor, { ...first, section: 't2', view }), 'drag')
  assert.equal(archiveStep(cursor, { ...first, content: Symbol(), section: 't2', view }), 'write')
  assert.equal(archiveStep(startArchive(sample()), first), 'write')
  assert.equal(archiveStep(startArchive(data, true), first, view, { ...data }), 'write')
})

test('拖动马上退出时提前提交同一个请求，取消旧视角，失败仍返回失败', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let count = 0
  const write = async () => ++count
  const earlier = scheduleArchive('drag', write)
  earlier.cancel()
  assert.equal(earlier.flush(), false)
  const latest = scheduleArchive('drag', write)
  t.mock.timers.tick(270)
  assert.equal(count, 0)
  const earlyExit = latest.flush()
  assert.equal(await earlyExit, 1)
  t.mock.timers.tick(600)
  assert.equal(latest.flush(), earlyExit)
  assert.equal(count, 1)
  const failure = scheduleArchive('write', async () => false)
  assert.equal(await failure.flush(), false)
  scheduleArchive('drag', write)
  t.mock.timers.tick(300)
  assert.equal(count, 2)
})

test('未布好画面、临时聚焦、导览沿用同源取景，主动跟随会清除旧焦点', () => {
  const data = { ...sample(), engineV2: { checksum: 'one' } }
  const last = { schema: 1, id: data.id, source: 'one', points: [['t1', 0, 2, 3, 1]],
    primary: 't1', view: { focusId: 't1' } }
  const projection = { sessionId: data.id, publicIds: new Map([['t1', 'v6']]) }
  const graph = { engineVersion: 2, branches: [{ id: 'v6', groups: [] }], slots: { v6: 0 },
    placements: { v6: { x: 4, y: 5, side: 1 } } }
  for (const view of [{ temporary: true }, { tour: true }])
    assert.deepEqual(workingBookmark(data, projection, { projection, graph, view }, last), last)
  assert.deepEqual(workingBookmark(data, projection, null, last), last)
  assert.deepEqual(workingBookmark(data, projection, { projection, graph: null }, last), last)
  assert.equal(workingBookmark({ ...data, id: 'other' }, projection, null, last), undefined)
  assert.equal(workingBookmark({ ...data, engineV2: { checksum: 'two' } }, projection, null, last), undefined)
  assert.equal(workingBookmark({ ...data, needsReview: true }, projection, null, last), undefined)
  const follow = workingBookmark(data, projection, { projection, graph, view: null }, last)
  assert.equal(follow.view, undefined)
  assert.deepEqual(follow.points, [['t1', 0, 4, 5, 1]])
})

test('撤销校对和恢复旧存档都不退还额度。旧版断账、分歧或更换上限不能自动续费', () => {
  const first = reserveLive(liveBudget(25), 'outline')
  const later = reserveLive(first, 'relations')
  const restored = versionBudget(first, later)
  assert.equal(usedLive(restored), 2)
  assert.equal(restored.paused, true)
  assert.equal(restored.invalid, undefined)
  assert.equal(reserveLive(restored, 'outline'), null)
  assert.ok(!('writingBudget' in correctionUndo({ ...sample(), writingBudget: later })))
  assert.deepEqual(versionBudget(undefined, later), restored)
  assert.equal(versionBudget(undefined, undefined), undefined)
  for (const current of [undefined, { ...later, limit: 0 }, first, null, reserveLive(first, 'repair')]) {
    const blocked = versionBudget(later, current)
    assert.ok(blocked.invalid)
    assert.equal(usedLive(blocked), 2)
    assert.equal(reserveLive({ ...blocked, paused: false }, 'repair'), null)
  }
})

test('旧版本不复活后来的撤回、隐名、改口或删除。新发言和讲者备注仍可独立改动', () => {
  const old = sample()
  const row = old.records[0]
  for (const change of [
    { records: [] },
    { records: [{ ...row, withdrawn: true }] },
    { records: [{ ...row, private: true }] },
    { records: [{ ...row, speakerReview: true }] },
    { records: [{ ...row, text: '工坊每月开放三天。' }] },
    { records: [row, { ...row, text: '撤回上一句。' }] },
    { desk: { ...old.desk, hideNames: true } },
    { outline: [{ ...old.outline[0], points: ['工坊每月开放三天'] }] },
  ]) assert.ok(versionRestricted(old, { ...old, ...change }))
  assert.ok(!versionRestricted(old, { ...old, records: [row, { ...row, text: '下个月开设新课程。' }] }))
  assert.ok(!versionRestricted(old, { ...old, desk: { ...old.desk, notes: '新手记' } }))
})

test('原图、局部、同名换图、资料分享和补图撤回互相独立，核对页仅能呈现本机可读历史', () => {
  const src = 'data:image/png;base64,AA=='
  const card = { id: 'clip', src, visibility: 'auto', title: '步骤', region: [0, 0, 0.8, 0.8] }
  const old = sample()
  old.desk.presentation = { cards: [card], sections: [{ id: 'one', text: '共享', share: true }] }
  const next = patch => ({ ...old, desk: { presentation: { ...old.desk.presentation, ...patch } } })
  assert.equal(!!versionRestricted(old, next({})), false)
  for (const patch of [
    { cards: [] }, { cards: [{ ...card, visibility: 'private' }] },
    { cards: [{ ...card, src: 'data:image/png;base64,Ag==' }] },
    { cards: [{ ...card, region: [0.3, 0.3, 0.8, 0.8] }] },
    { sections: [{ id: 'one', text: '共享', share: false }] },
  ]) assert.ok(versionRestricted(old, next(patch)))
  const hints = { ...old, manualHints: '预热，滚筒' }
  assert.ok(versionRestricted(hints, { ...old, manualHints: '滚筒' }))
  assert.ok(!versionRestricted(hints, { ...old, manualHints: '预热，滚筒，清洗' }))
  assert.ok(versionRestricted({ ...old, desk: { ...old.desk, ideas: [
    { id: 'detail', text: '临时投稿', shown: true },
  ] } }, old))
  for (const extra of [
    { photos: { 开放: { src } } }, { cover: src },
    { photoJobs: [{ key: 'test', src }] }, { artJobs: [{ key: 'test', src }] },
  ]) assert.ok(versionRestricted({ ...old, ...extra }, old))
  const local = speakerReview({ ...old, recordNow: true, canvasFill: true, apiKey: mockCredential(),
    photos: { 甲: { src: 'https://invalid.test/file.jpg' }, 乙: { src: 'data:image/svg+xml;base64,AA==' } } })
  assert.deepEqual(local.images, [src])
  assert.equal(local.notes, old.desk.notes)
  assert.match(local.records[0], /开放两天/)
  assert.doesNotMatch(JSON.stringify(local), /canvasFill|apiKey|recordNow|invalid\.test|svg/)
})

test('本机核对能找回提纲、未提交发言和中断草稿，不把草稿当原话或带回授权', () => {
  const source = sample()
  const hidden = mockCredential()
  const review = speakerReview({
    ...source, draft: '补充说明', interruptedDrafts: [
      { at: '00:14', text: '录音中断', internal: hidden }, null, { text: { value: hidden } },
    ],
    desk: { ...source.desk, presentation: {
      outline: '资料首段', cards: [], sections: [
        { title: '首段', text: '资料首段' },
        { title: '图注', text: '本机摘录', share: true, internal: hidden },
      ],
    } },
  })
  assert.equal(review.draft, '补充说明')
  assert.equal(review.outlineDraft, false)
  assert.deepEqual(review.interrupted, ['00:14　录音中断'])
  assert.deepEqual(review.materials, ['资料首段', '图注　本机摘录'])
  assert.deepEqual(review.records, speakerReview(source).records)
  assert.equal(JSON.stringify(review).includes(hidden), false)
  assert.doesNotMatch(JSON.stringify(review), /share|internal/)
  const outline = speakerReview({ ...source, edit: true, draft: '重写提纲' })
  assert.equal(outline.draft, '重写提纲')
  assert.equal(outline.outlineDraft, true)
})
