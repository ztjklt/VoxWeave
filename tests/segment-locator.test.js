import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { projectStage } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'
import { identifyTopics } from '../src/topicFlow.js'
import { layoutField } from '../src/fieldLayout.js'
import { branchPoints, fieldIndex, indexDestination } from '../src/fieldIndex.js'

const viewport = { width: 872, height: 395, top: 0 }
const visit = (world, row) => indexDestination({ current: { mode: { fit: true }, world } }, world, row)
const directory = world => fieldIndex(world, viewport, {
  current: world.byId.get('note2-0'), previous: world.byId.get('note1-0'),
}).rows
const messages = [['巷口花店周末开放。'], ['值班安排沿用旧表。'], ['渡口今天暂停运营。']]

function grouped(lines = messages) {
  const groups = lines.map((group, i) => ({
    id: 'section' + i, label: '片段 ' + (5 + i),
    items: group.map((text, j) => ({ id: 'note' + i + '-' + j, text, role: 'claim' })),
  }))
  return layoutField({ theme: 'ink', engineVersion: 2, narrated: true, sceneMode: 'talk',
    activeId: 'note2-0', links: [], branches: [
      { id: 'subject', label: '街区动态', role: 'navigation', collection: true, groups },
    ] }, { simpleMotion: true })
}

test('连续分人定稿形成同谈组，撤下无关话题后仍能分别找回各条原句', () => {
  const lines = ['污水处理厂已经封闭。', '污水处理厂需要检修。', '污水处理厂重新投入使用。',
    '展厅外墙已经重新粉刷。', '白鹭栖息地恢复开放。', '迁徙日历昨天交付印刷。',
    '古籍归还日期延长。', '地下车库暂时停运。']
  let live = { id: 'speaking', writer: 'excerpt', speech: 'whisper-speakers', title: '',
    theme: 'ink', records: [], outline: [], sources: {} }
  const shadow = createShadow(live.id, () => 0)
  const topics = () => live.outline.map(b => ({ id: b.topicId, label: b.label }))
  let frame
  function project() {
    shadow.sync(live.records, topics())
    frame = projectStage(stageView(live), shadow, {}, frame)
  }
  for (const [i, text] of lines.entries()) {
    const item = { text, recorded: true, speaker: i % 2 ? '发言人2' : '发言人1' }
    const records = [...live.records, item]
    shadow.sync(records, topics(), { begin: i * 14, end: i * 14 + 12 })
    const next = recordedExcerpt(live, item, i, shadow.rows)
    live = { ...live, records, outline: identifyTopics(next.outline, live.outline), sources: next.sources }
    project()
  }
  assert.ok(frame.graph.branches.length > 1)
  live = { ...live, records: live.records.map((record, i) => i < 3 ? record : { ...record, withdrawn: true }) }
  project()
  assert.equal(frame.graph.branches.length, 1)
  const world = layoutField(frame.graph, { simpleMotion: true })
  const notes = world.nodes.filter(n => n.kind === 'note')
  assert.equal(notes.length, 3)
  const { rows } = fieldIndex(world, viewport, { current: notes[2], previous: notes[1] })
  assert.deepEqual(rows.map(r => r.label), [frame.graph.branches[0].label, '片段 1', '片段 2', '片段 3'])
  for (const [i, note] of notes.entries()) {
    const row = rows[i + 1]
    assert.equal(row.mark, note.inside)
    assert.equal(row.number, i + 2)
    assert.equal(row.current, i === 2)
    assert.equal(row.previous, i === 1)
    assert.equal(row.locatorLabel, row.label + ' · ' + note.label)
    assert.equal(visit(world, row), note.id)
  }
})

test('同一主题的编号各留原位，保留归属、编号、明细和前后项', () => {
  const world = grouped()
  const before = structuredClone(world)
  const [owner, ...rows] = directory(world)
  assert.equal(owner.label, '街区动态')
  assert.equal(owner.locatorLabel, undefined)
  assert.equal(branchPoints(world, owner).length, 3)
  for (const [i, row] of rows.entries()) {
    assert.equal(row.id, 'section' + i)
    assert.equal(row.label, '片段 ' + (i + 5))
    assert.equal(row.locatorLabel, row.label + ' · ' + messages[i][0])
    assert.equal(visit(world, row), 'note' + i + '-0')
    assert.equal(branchPoints(world, row).length, 1)
  }
  assert.equal(rows[2].currentExcerpt, '07')
  assert.equal(rows[1].previousExcerpt, '06')
  assert.deepEqual(structuredClone(world), before)
})

test('同文不借邻组，本组独有句才定位到句而不是组头', () => {
  const [a, b, c] = messages
  const world = grouped([[...a, ...b], a, c])
  const [, first, second] = directory(world)
  assert.equal(first.locatorLabel, '片段 5 · ' + b[0])
  assert.equal(visit(world, first), 'note0-1')
  assert.equal(second.locatorLabel, undefined)
  assert.equal(visit(world, second), 'section1')
})

test('非现场、手选标题、校对、资料和补图都不新添引句，失效的按压不跳转', () => {
  const original = grouped()
  for (const [target, changes] of [
    ['world', [{ bridge: {} }, { narration: false }, { simpleMotion: false }, { imported: true }]],
    ['section0', [{ label: '冬季排班' }, { label: '片段 5 附录' }, { manual: true }, { editing: true }]],
    ['subject', [{ edited: true }, { collection: false }]],
    ['note0-0', [{ imported: true }, { manual: true }, { repair: true }, { dictatedName: true },
      { hasNotes: true }, { image: {} }, { artSlot: {} }, { poster: true }, { draft: true },
      { covered: true }, { gapReview: true }, { provisional: true }, { redacted: true }, { masked: true },
      { withdrawn: true }, { private: true }, { final: false }, { visibility: 'private' },
      { checking: true }, { allowed: false }, { role: 'question' }, { editing: true },
      { inside: 'section1' }, { text: '文字已经改了' }, { label: '标题又变了' }]],
  ]) for (const patch of changes) {
    const world = structuredClone(original)
    const row = directory(world)[1]
    assert.equal(visit(world, row), 'note0-0')
    Object.assign(target === 'world' ? world : world.byId.get(target), patch)
    assert.equal(directory(world)[1].locatorLabel, undefined, JSON.stringify(patch))
    assert.equal(visit(world, row), undefined, JSON.stringify(patch))
  }
})

test('不提炼引语、猜测、问句、含混代词、未完句或须截字的长文', () => {
  for (const phrase of ['有人说湖面结冰了', '听说早班车晚点了。', '如果管道已经修复', '古城墙已经修好了吗',
    '他们已经完成打样', '为了让旅客找到', '新来的船只叫做', '也就是说', '试试这种方案，后面再说',
    '请勿外传本项内容', '两侧通道已经封闭但是东侧小门仍然对行人开放']) {
    const world = grouped([[phrase], messages[1], messages[2]])
    assert.equal(directory(world)[1].locatorLabel, undefined, phrase)
  }
})

test('不能跳过前置范围或丢掉随后纠正，人工标题的同文同样不能当作独有引句', () => {
  const [a, b, c] = messages
  for (const section of [['下面是个反例', ...a], ['这是他人的转述', ...a], [...a, '刚才说错了']]) {
    const world = grouped([section, b, c])
    assert.equal(directory(world)[1].locatorLabel, undefined, section.join(' '))
  }
  const world = grouped([a, [a[0].slice(0, -1)], c])
  world.byId.get('section1').label = '本文第九节'
  const [, first, second] = directory(world)
  assert.equal(second.label, '本文第九节')
  assert.equal(second.locatorLabel, undefined)
  assert.equal(first.locatorLabel, undefined)
})

test('失效原组、重复身份和旧会话不能凭相同序号接管原按压', () => {
  const world = grouped()
  const row = directory(world)[1]
  assert.equal(visit(world, row), 'note0-0')
  const stale = { current: { mode: { fit: true }, world: structuredClone(world) } }
  assert.equal(indexDestination(stale, world, row), undefined)
  world.nodes.push({ ...world.byId.get('note0-0') })
  assert.equal(visit(world, row), undefined)
  assert.equal(directory(world)[1].locatorLabel, undefined)
  world.nodes.pop()
  world.byId.get('section0').private = true
  assert.equal(visit(world, row), undefined)
  assert.ok(!directory(world).some(r => r.locatorId === 'note0-0'))
})
