import test from 'node:test'
import assert from 'node:assert/strict'
import { branchPoints, fieldIndex, indexDestination, indexFocusLine, indexHeading, indexPage } from '../src/fieldIndex.js'
import { fieldOrientation } from '../src/fieldOrientation.js'
import { layoutField } from '../src/fieldLayout.js'

const viewport = { width: 872, height: 365, top: 0 }
const visit = (world, row) => indexDestination({ current: { world, mode: { fit: true } } }, world, row)
function directory(groups, { active = 'end', previous, size = viewport } = {}) {
  const branches = groups.map((lines, i) => ({
    id: 'b' + i, label: '片段 ' + (i + 8), groups: [{ label: '', items: lines.map((text, j) =>
      ({ id: 'p' + i + '-' + j, text, role: 'claim' })) }],
  }))
  branches.push({ id: 'last', label: '记录 37', groups: [{ label: '', items: [
    { id: 'end', text: '排练室已经清空。', role: 'claim' },
  ] }] })
  const world = layoutField({ theme: 'ink', engineVersion: 2, narrated: true, sceneMode: 'auto',
    activeId: active, links: [], branches }, { simpleMotion: true })
  const orientation = fieldOrientation(world, previous)
  const page = () => fieldIndex(world, size, orientation)
  const read = row => {
    const line = indexFocusLine(world, row, orientation)
    return [row.locatorLabel || line.label, visit(world, line)]
  }
  return { world, page, read, orientation }
}

test('口语引子之后只取连续原文，数量的对象、条件、问号、转述和否定不拆开', () => {
  const samples = [
    ['嗯，那个，我们先来说一下，', '落叶堆肥需要遮雨。'],
    ['今天我们来聊一聊，', '木偶的关节怎么修？'],
    ['先说一下，', '如果退潮，渔排才会开放。'],
    ['嗯，', '南库余量是12.5吨，北库是7吨。'],
    ['这个呢，', '听说馆里周五开放，尚未核实。'],
    ['然后呢，', '厂方否认发放过补贴。'],
    ['咱们来看一下，', '比如潮池里的寄居蟹。'],
    ['接下来我们要讲的是', '风力发电机的检修。'],
  ]
  const { world, page, read } = directory(samples.map(parts => [parts.join('')]))
  const labels = world.nodes.map(n => n.label)
  const { rows } = page()
  for (const [i, parts] of samples.entries()) {
    const row = rows[i]
    assert.equal(row.label, parts.join(''))
    assert.deepEqual(read(row), [parts[1], 'p' + i + '-0'])
    assert.ok(world.byId.get(row.locatorId).label.includes(row.locatorLabel))
    assert.equal(row.number, i + 1)
  }
  assert.deepEqual(world.nodes.map(n => n.label), labels)
})

test('同样的开场按组取独有的完整一句，原序、原文、标题与点击各自保留', () => {
  const shared = '大家先看一下。'
  const groups = [
    [shared, '东岸护栏已经装好。', '楼梯已经清理。'],
    [shared, '东岸护栏已经装好！', '雾灯已经更换。'],
    ['那么接下来呢，我们来看一下。', '盐田排水渠已经疏通。'],
    ['旧井已经清淤。', '通信线路恢复了。'],
  ]
  const { world, page, read } = directory(groups)
  world.byId.get('b3').label = '公开纪要'
  const { rows } = page()
  for (const [i, j] of [2, 2, 1].entries()) {
    const row = rows[i]
    assert.deepEqual([row.id, row.mark, row.label], ['p' + i + '-0', 'b' + i, groups[i][0]])
    assert.deepEqual(read(row), [groups[i][j], 'p' + i + '-' + j])
    assert.deepEqual(branchPoints(world, row).map(p => p.label), groups[i])
  }
  assert.deepEqual(read(rows[3]), ['公开纪要', 'b3'])
})

test('不能越过例子、前提、归因和改口，也不把上下文不足的尾句单独提起', () => {
  const groups = [
    ['大家先看一下。', '比如。', '仓库明天开门。'],
    ['大家先看一下。', '如果气温回升。', '明天开放岸线。'],
    ['大家先看一下。', '旧桥已复通。', '我刚才说错了。'],
    ['领队说。', '船票已经售罄。'],
    ['我不认为。', '成本已经下降。'],
    ['我们先聊聊。', '它已经修好了。'],
    ['嗯。', '啊。'],
    ['大家先看一下。', '小屋已经翻新。'],
    ['先看一下。', '水闸已经打开。'],
  ]
  const { world, page, read } = directory(groups)
  world.byId.get('p7-1').role = 'example'
  world.byId.get('p8-1').role = 'reported'
  const { rows } = page()
  for (const [i, [opening]] of groups.entries())
    assert.deepEqual(read(rows[i]), [opening, 'p' + i + '-0'])
})

test('同一公开小组之外和缺失的上下文都不补入，重复或已变的来源使旧按压失效', () => {
  const { world, page } = directory([['大家先看一下。', '车轴已经换新。'], ['班车取消了。']])
  const source = world.byId.get('p0-1')
  const anchor = world.byId.get('p0-0')
  const row = page().rows[0]
  assert.equal(visit(world, row), source.id)
  for (const [node, fields] of [
    [source, { withdrawn: true }], [source, { hidden: true }], [source, { visibility: 'private' }],
    [source, { covered: true }], [source, { unverified: true }], [source, { final: false }],
    [source, { text: '未公开的修订' }], [source, { role: 'example' }], [anchor, { revoked: true }],
    [world.byId.get('b0'), { private: true }], [world, { bridge: {} }],
  ]) {
    const backup = { ...node }
    Object.assign(node, fields)
    assert.equal(visit(world, row), undefined, JSON.stringify(fields))
    for (const k of Object.keys(fields)) if (!(k in backup)) delete node[k]
    Object.assign(node, backup)
  }
  const replacement = { ...source }
  const at = world.nodes.indexOf(source)
  world.nodes[at] = replacement
  world.byId.set(source.id, replacement)
  assert.equal(visit(world, row), undefined)
  world.nodes.push(source)
  assert.equal(page().rows[0].locatorId, undefined)
  world.nodes.pop()
  world.nodes.splice(at, 0, { ...source, id: 'hidden', withdrawn: true })
  assert.equal(page().rows[0].locatorId, undefined)
  world.nodes.splice(at, 1)
  const group = { ...anchor, id: 'other', kind: 'group', inside: 'other', label: '另组' }
  world.nodes.push(group)
  world.byId.set(group.id, group)
  replacement.inside = group.id
  assert.equal(page().rows[0].locatorId, undefined)
})

test('选中的一句、上一句和片段号保持对应，即使另有更短的口语也不换目标', () => {
  const { world, page, read } = directory([
    ['大家先看一下。', '西岸栈道已经完工。', '风停了。'],
    ['呃，然后呢，北坡没有发生滑坡。', '岩石已破碎。'],
  ], { active: 'p1-0', previous: 'p0-1' })
  const [before, now] = page().rows
  assert.deepEqual([before.number, before.previous, before.previousExcerpt], [1, true, '08'])
  assert.deepEqual([now.number, now.current, now.currentExcerpt], [2, true, '09'])
  assert.deepEqual(read(before), ['西岸栈道已经完工。', 'p0-1'])
  assert.deepEqual(read(now), ['北坡没有发生滑坡。', 'p1-0'])
  world.activeId = 'end'
  assert.equal(visit(world, now), undefined)
})

test('改宽度只换能完整放下的定位语，超长敏感句和相同短语保留原文', () => {
  const line = '关于船坞排水系统，维护人员正在沿着防波堤逐段检查所有管线的密封情况。'
  const guarded = '关于船坞排水系统，如果海上风力大于六级，排水泵才会停止工作。'
  const groups = [[line], [guarded], ['大家先看一下，木箱封蜡。'], ['今天我们聊聊木箱封蜡！']]
  const { world, page, read } = directory(groups, { size: { width: 390, height: 330, top: 0 } })
  const full = page()
  for (const layout of [full, indexPage(full, 91)]) {
    assert.deepEqual(read(layout.rows[0]), ['船坞排水系统', 'p0-0'])
    for (const i of [1, 2, 3]) assert.deepEqual(read(layout.rows[i]), [groups[i][0], 'p' + i + '-0'])
  }
  const old = full.rows[0]
  const n = world.byId.get(old.id)
  n.text = n.label = line.replace('正在', '可能')
  assert.equal(visit(world, old), undefined)
})

test('不读详情、旁注或其他正文来修正口误，失配或无独有内容不造词', () => {
  const group = ['嗯，昨天的气侯数据还没有核实。']
  const { world, page, read } = directory([group, ['我们先说一下，'], ['我觉得吧，这个项目可能会延期。']])
  const note = world.byId.get('p0-0')
  for (const name of ['detail', 'transcript', 'caption'])
    Object.defineProperty(note, name, { get() { throw Error(name) } })
  const [first, second, third] = page().rows
  assert.deepEqual(read(first), ['昨天的气侯数据还没有核实。', note.id])
  assert.equal(second.locatorLabel, undefined)
  assert.equal(third.locatorLabel, undefined)
  note.label = '嗯，昨天的气候数据还没有核实。'
  assert.equal(visit(world, first), undefined)
  assert.equal(page().rows[0].locatorId, undefined)
})

test('同一入口让出接入码位置时按实际行数重选，不改变全图或之前的目录', () => {
  const text = '嗯，关于航线调度，码头正在重新安排发船时间。'
  const { page, read } = directory([[text], ['钢架已经焊好。']], {
    size: { width: 390, height: 330, top: 0 },
  })
  const full = page()
  const short = indexPage(full, 254)
  assert.ok(full.line >= 2.65 * full.type && short.line < 2.65 * short.type && !short.hidden)
  assert.deepEqual(read(short.rows[0]), ['航线调度', 'p0-0'])
  assert.deepEqual(read(full.rows[0]), [text.slice(2), 'p0-0'])
  assert.deepEqual(read(indexPage(short).rows[0]), read(full.rows[0]))
  for (const field of ['scale', 'map', 'room', 'width', 'height', 'type']) assert.equal(short[field], full[field])
})

test('旧开场捷径也不能越过反例或后续纠正，缺主语的预估不替换引子', () => {
  const groups = [
    ['然后呢。', '乌龟已经放归了。', '刚才说反了。'],
    ['我想说的是。', '比如海水已经退了。'],
    ['我们先讲讲。', '预计要到下周。'],
    ['大家先看一下。', '储物柜已经打开。'],
    ['我说的是不是南边已经供水了？'],
    ['那个，还没有处理完。'],
    ['我们先讲讲。', '一号机转速是480转，二号机只有260转。'],
  ]
  const { world, page, read } = directory(groups)
  world.byId.get('p3-1').role = 'counterexample'
  const { rows } = page()
  for (const [i, lines] of groups.entries()) {
    const j = i === 6 ? 1 : 0
    assert.deepEqual(read(rows[i]), [lines[j], 'p' + i + '-' + j])
  }
})

test('撤回中间一句不使原本隔开的开头和内容接在一起，失效分组不能借用邻组', () => {
  const { world, page, read } = directory([['然后呢。', '这只是个比方。', '风筝已经飞起来了。']])
  world.byId.get('p0-1').withdrawn = true
  assert.deepEqual(read(page().rows[0]), ['然后呢。', 'p0-0'])
})

test('同名标题原样可点，仅在本组补上有出处的不同原话，不采信例子和已更正的内容', () => {
  const { world, page, read } = directory([
    ['大家先看一下。', '海底隧道已经通车。', '刚才说反了。'],
    ['大家先看一下。', '比赛已经结束。'],
    ['今天我们来聊聊，蜂蜜能长期保存吗？'],
    ['馆内气温已经回升。'],
    ['海滩已经开放。'],
  ])
  for (let i = 0; i < 5; i++) world.byId.get('b' + i).label = '午间播报'
  world.byId.get('p3-0').role = 'example'
  const group = { ...world.byId.get('b4'), kind: 'group', id: 'g', inside: 'g', label: '其他小组' }
  world.nodes.push(group)
  world.byId.set('g', group)
  world.byId.get('p4-0').inside = 'g'
  const rows = page().rows
  for (const row of rows.slice(0, 5)) {
    assert.equal(row.label, '午间播报')
    assert.equal(visit(world, indexHeading(world, row)), row.mark)
  }
  for (const i of [0, 3, 4]) assert.deepEqual(read(rows[i]), ['午间播报', 'b' + i])
  assert.deepEqual(read(rows[1]), ['午间播报 · 比赛已经结束。', 'p1-1'])
  assert.deepEqual(read(rows[2]), ['午间播报 · 蜂蜜能长期保存吗？', 'p2-0'])
  world.byId.get('p1-1').withdrawn = true
  assert.equal(visit(world, rows[1]), undefined)
  assert.deepEqual(read(page().rows[1]), ['午间播报', 'b1'])
})
