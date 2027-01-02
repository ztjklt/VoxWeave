import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldIndex } from '../src/fieldIndex.js'
import { branchNotebook } from '../src/pen/branchNotebook.js'

function field(numbers = [1, 3]) {
  const base = { x: 0, y: 0, w: 520, h: 170 }
  const nodes = numbers.flatMap((number, i) => {
    const owner = 'branch' + i
    const notes = i ? ['明天要去看日出。'] : ['雨停了。', '彩虹出现了。']
    return [
      { ...base, id: owner, owner, kind: 'core', label: '片段 ' + number },
      ...notes.map((text, j) => ({
        ...base,
        id: owner + '-' + j,
        owner,
        kind: 'note',
        text,
        label: text,
        role: 'claim',
      })),
    ]
  })
  const current = nodes.at(-1)
  const world = {
    simpleMotion: true,
    narration: true,
    engineVersion: 2,
    activeId: current.id,
    extent: { x: 0, y: 0, w: 6300, h: 7100 },
    nodes,
    byId: new Map(nodes.map((n) => [n.id, n])),
  }
  const orientation = { current }
  const layout = fieldIndex(world, { width: 1440, height: 860, top: 0 }, orientation)
  return { world, layout, orientation }
}

test('连续账页合并后目录保留原片段号，导航顺序仍从一开始', () => {
  const { layout } = field()
  assert.deepEqual(
    layout.rows.map((r) => [r.number, r.chapterNumber]),
    [
      [1, 1],
      [2, 3],
    ],
  )
  assert.equal(layout.rows[1].currentExcerpt, '03')
  for (const numbers of [
    [1, 2],
    [2, 2],
    [3, 1],
    [1, 100],
  ]) {
    assert.ok(field(numbers).layout.rows.every((r) => r.chapterNumber === undefined))
  }
})

test('目录附上本分支的原句，撤回后旧入口失效，空间不足不截断', () => {
  const { world, layout, orientation } = field()
  const book = branchNotebook(world, layout, orientation)
  const lines = book.notes.get(layout.rows[0])
  assert.deepEqual(
    lines.map((n) => n.point.label),
    ['彩虹出现了。'],
  )
  assert.deepEqual(lines[0].target(), { id: 'branch0-1', mark: 'branch0' })
  assert.equal(branchNotebook(world, layout, orientation, layout.height), undefined)
  world.byId.get('branch0-1').revoked = true
  assert.equal(lines[0].target(), undefined)
  assert.equal(branchNotebook(world, layout, orientation), undefined)
})
