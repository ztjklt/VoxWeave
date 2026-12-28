import assert from 'node:assert/strict'
import test from 'node:test'
import { publicRecap, publicTown, recapScope, storyCue, startsRecap } from '../src/storyCue.js'
import { storyFrame } from '../src/storyFrame.js'
import { storiesFor } from '../src/fieldStory.js'

const core = { kind: 'core', collection: true, label: '公众参与', id: 'a' }
const railway = { kind: 'note', label: '已规划会建的铁路有十一条', id: 'b' }
const world = {
  activeId: 'b',
  nodes: [core, railway],
  byId: new Map([
    ['a', core],
    ['b', railway],
  ]),
}

test('前后两份政策只预告明确的单位和年月，不能把未完的政策内容当成结论', () => {
  const current = { ...railway, label: '2017年国家海洋局规管全国填海规划' }
  const policy = { ...world, byId: new Map([['b', current]]) }
  const text = '2018年的时候，国务院已经出了一个文件，就会加强对滨海失地'
  const mark = storyCue({ text }, policy)
  assert.deepEqual(mark, {
    kind: 'policy', id: 'b', prior: { year: '2017年', office: '国家海洋局' },
    next: { year: '2018年', office: '国务院' },
  })
  assert.deepEqual(storyCue({ text: '而且，' + text }, policy), mark)
  for (const line of ['2018年的时候', '2018年的时候国务院吗？', '2018年国务院还没有出文件',
    '2018年国务院说2017年', '2018年国务院可能发文', '2017年国务院发文', '2018年某某单位发文',
    '如果' + text, '听说' + text, '更正，' + text]) assert.equal(storyCue({ text: line }, policy), undefined, line)
  assert.equal(storyCue({ text, clipped: true }, policy), undefined)
  assert.equal(storyCue({ text }, world), undefined)
})

test('其中几条穿过老街的正式卡仍有路线，地名或数量本身不构成线路依据', () => {
  const line = '而且其中四条是会穿过像东山口这样的历史文化区域'
  function at(lead = railway.label, text = line, order = ['rail', 'old']) {
    const branches = [
      { id: 'a', label: '旧城', groups: [{ items: [{ id: 'old', text }] }] },
      { id: 'b', label: '规划', groups: [{ items: [{ id: 'rail', text: lead }] }] },
    ]
    return storiesFor({ engineVersion: 2, storyOrder: order, branches }).get('old')
  }
  assert.equal(at().route, true)
  assert.equal(at().phase, 'intact')
  for (const lead of ['城里还有十一条河道', '规划了几条公路', '地铁已经改线', '如果建铁路'])
    assert.ok(!at(lead)?.route, lead)
  for (const line2 of ['其中四条小河会穿过老街', '公路会经过历史街区', '其中三条会穿过老街吗？']) {
    assert.ok(!at(undefined, line2)?.route, line2)
    assert.equal(storyCue({ text: line2 }, world), undefined, line2)
  }
  assert.ok(!at(undefined, line, ['old', 'rail'])?.route)
  assert.ok(!at(undefined, line, ['rail', 'other', 'old'])?.route)
})

test('跨题提示只返回类别，风险不等于已经受损，假设和引语不接管画面', () => {
  const city = '而且其中四条是会穿过像东山口这样的历史文化区域。'
  const trees = '研究发现其实很多老树都可能会给砍了，挺可惜。'
  assert.deepEqual(storyCue({ text: city }, world), { kind: 'town' })
  assert.deepEqual(storyCue({ text: trees, final: true }, world), { kind: 'grove' })
  for (const text of [city, trees]) {
    assert.equal(storyCue({ text, clipped: true }, world), undefined)
    for (const left of ['如果', '假如', '听说', '后来取消了', '「', '没有证据说明'])
      assert.equal(storyCue({ text: left + text }, world), undefined, left)
  }
  for (const text of [
    '老树被砍了',
    '树林里的房屋可能会被砍价',
    '很多老树旁的项目可能要砍预算',
    '小河不会穿过老街',
    '公路会经过历史街区',
    '电缆走线会穿过东山口的历史文化区底下',
    '排水管线路将下穿历史街区',
    '游客路线将穿过东山口历史街区',
    '地铁将穿过老街吗？',
  ])
    assert.equal(storyCue({ text }, world), undefined, text)
})

test('回到已公开街区只借用地名，不从口误、撤回或失去依据的分支推出结论', () => {
  const old = { kind: 'note', id: 'map', label: '线路会穿过东山口的一个历史文化街区' }
  const board = { ...world, nodes: [...world.nodes, old], byId: new Map([...world.byId, [old.id, old]]),
    stories: new Map([[old.id, { subject: 'town', protection: 'risk' }]]) }
  const text = 'OK 高兴回到东山口这个岸'
  const visit = storyCue({ text, final: true }, board)
  assert.deepEqual(visit, { kind: 'town', id: old.id, from: board.activeId, revisit: '东山口' })
  const spokenMove = 'OK 高兴回到东山口之间'
  assert.deepEqual(storyCue({ text: spokenMove, final: true }, board), visit)
  assert.equal(storyCue({ text: spokenMove }, board), undefined)
  assert.equal(storyCue({ text: spokenMove, final: true }, world), undefined)
  for (const phrase of ['回到东山口之间', 'OK 高兴回到东山口和西山口之间', 'OK 高兴回到东山口之间的河涌'])
    assert.equal(storyCue({ text: phrase, final: true }, board), undefined)
  assert.equal(storyCue({text}, board), undefined)
  assert.equal(storyCue({text, final: true, clipped: true}, board), undefined)
  assert.equal(storyCue({text, final: true}, world), undefined)
  for (const word of ['如果回到东山口这个案例', '回到西山口这个案', '回到东山口这个案？', '回到东山这个案'])
    assert.equal(storyCue({text: word, final: true}, board), undefined)
  assert.ok(publicTown(board, visit))
  assert.ok(!publicTown({...board, stories:new Map()}, visit))
  assert.ok(!publicTown({...board, activeId:'a'}, visit))
  assert.ok(!publicTown({...board, byId:world.byId}, visit))
  const spoken = '越秀区图书馆和陈树人纪念馆其实都会保留下来占卜拆迁'
  assert.deepEqual(storyCue({text: spoken, final: true}, board, false, visit), {...visit, venues: true})
  const venue = { ...visit, venues: true }
  const plan = spoken.replace('占卜','暂不')
  for (const text of [plan.slice(0, -2), plan.slice(0, -1), plan, plan + '而且它那个地铁站的规划会重新再规划'])
    assert.deepEqual(storyCue({text}, board, false, venue), venue)
  assert.deepEqual(storyCue({text: plan, final: true}, board, false, visit),
    { ...venue, protection:'keep' })
  for (const text of [plan + '这个说法不对', '如果' + plan, plan + '已经撤销', '更正' + plan])
    assert.equal(storyCue({text}, board, false, venue), undefined)
})

test('听写定稿明确拟保留并暂不拆迁才能切回建筑，不能把暂缓写成永久保留', () => {
  const choice = '越秀区图书馆跟陈树人纪念馆其实都会保留下来暂不拆迁'
  const line = choice + '而且它那个地铁站的规划会重新再规划征求公众意见'
  for (const text of [choice, line, '古建筑将原地保留，暂不拆迁。']) {
    assert.deepEqual(storyCue({ text, final: true }, world), { kind: 'town', protection: 'keep' })
    assert.equal(storyCue({ text, final: false }, world), undefined)
    assert.equal(storyCue({ text, final: true, clipped: true }, world), undefined)
  }
  for (const text of [
    ...['如果', '听说', '建议', '他们没说', '可能', '请问', '假设', '并非', '希望', '有人提出'].map(s => s + choice),
    choice + '吗', choice + '？', choice + '的说法是假的', choice + '但后来又拆了',
    choice.replace('暂不', '暂步'), choice.replace('暂不', '占卜'),
    '图书馆的档案会保留下来暂不拆迁', '古建筑将原地保留意见，暂不拆迁',
    '「纪念馆会保留下来暂不拆迁」', '河涌会保留下来，暂不拆迁',
    '但愿纪念馆会保留下来，暂不拆迁', '希望纪念馆会保留下来，暂不拆迁',
  ]) assert.equal(storyCue({ text, final: true }, world), undefined, text)
})

test('收尾只点亮已有核心，不能从截短字幕生成新结论', () => {
  assert.ok(startsRecap('回到今天的题目，我认为'))
  assert.equal(startsRecap('有人说回到主题'), false)
  const event = { text: '各位街坊。而且通过公众参与，其实我们才能一起讨论。谢谢。', clipped: true }
  assert.equal(storyCue(event, world, false), undefined)
  assert.deepEqual(storyCue(event, world, true), { kind: 'topic', id: core.id })
  assert.equal(storyCue(event, { ...world, nodes: [railway] }, true), undefined)
  assert.equal(storyCue({ text: '通过公众参与，其实我们才能解决吗？' }, world, true), undefined)
  assert.equal(storyCue({ text: '只有公众参与，才不会出现问题。' }, world, true), undefined)
})

test('明确回到题目后跨两次断句，改口或跳题立即退出，不复制字幕里的主张', () => {
  const start = { text: '回到今天的题目有人说这种事情大家不会明白', final: true, serial: 8, expires: 1000 }
  const first = recapScope(null, start, 50)
  const second = { text: '因为', serial: 9, expires: 3000 }
  const following = recapScope(first, second, 1200)
  const confirmed = recapScope(following, { ...second, text: '因为大家了解自己的生活', final: true }, 2250)
  const last = { text: '而且通过公众参与其实我们才能讨论', serial: 10, expires: 5200 }
  assert.deepEqual(publicRecap(start, first, '城市规划与公众参与', 'active'), { kind: 'recap', id: 'active' })
  assert.equal(publicRecap(start, first, '未命名', 'active'), undefined)
  assert.equal(publicRecap(start, first, '', 'active'), undefined)
  assert.equal(publicRecap(start, first, '标题'.repeat(16), 'active'), undefined)
  assert.ok(recapScope(confirmed, last, 3500))
  assert.deepEqual(storyCue(last, world, true), { kind: 'topic', id: core.id })
  for (const event of [{ ...second, serial: 11 }, { ...second, clipped: true }, { ...second, text: '因为我说错了' },
    { ...second, text: '接下来讨论学校' }, { ...second, text: '今天的天气' }, { ...second, clear: true }])
    assert.equal(recapScope(first, event, 1500), undefined)
  assert.equal(recapScope(first, { ...second, expires: 9100 }, 7400), undefined)
  assert.equal(recapScope(null, { ...start, text: '有人说回到今天的题目' }, 50), undefined)
  assert.equal(recapScope(first, { ...start, text: '回到上一站' }, 500), undefined)
})

test('没有手动取景时，风险和结语用正式节点就地排版，改组不能改变结语位置', () => {
  const topic = { id: 'g', kind: 'group', label: '公园开发', owner: 'a' }
  const note = {
    ...railway,
    label: '研究发现很多老树可能会被砍',
    inside: 'g',
    owner: 'a',
    x: 21,
    y: 12,
    w: 480,
    h: 160,
    font: 37,
  }
  const w = {
    activeId: 'b',
    nodes: [core, topic, note],
    byId: new Map([
      ['a', core],
      ['g', topic],
      ['b', note],
    ]),
    stories: storiesFor({
      engineVersion: 2,
      branches: [{ id: core.id, groups: [{ ...topic, items: [{ id: 'b', text: note.label }] }] }],
    }),
  }
  const frame = (mode) => storyFrame(w, mode, 1440, 756, null, null, 144)
  assert.equal(frame(null).story.signal, 'risk')
  assert.deepEqual(
    frame(null).reading.boxes.map((b) => b.id),
    ['g', 'b'],
  )
  assert.ok(!frame({ focusId: 'b' }).reading)
  Object.assign(note, { sceneLabel: '结论', label: '公众参与能带来改变' })
  const ending = frame(null)
  assert.ok(ending.ending && !ending.gutter)
  Object.assign(note, { x: 1235, y: 795, h: 220 })
  assert.deepEqual(frame(null).reading, ending.reading)
  assert.equal(frame({ fit: true }), null)
})
