import test from 'node:test'
import assert from 'node:assert/strict'
import { storiesFor, storyLegend, storyAccent, previewCity, initialStory, railIntroduction, routeOnTown } from '../src/fieldStory.js'
import { storyFrame } from '../src/storyFrame.js'
import { captionChannel } from '../src/fieldVoice.js'
import { drafts } from '../src/listen.js'

const route = '线路会穿过历史文化街区'
const works = '在街区旁建地铁站需拆迁部分房子'
const scope = '拆迁范围包括纪念馆和图书馆'
const choice = '图书馆和纪念馆将保留，暂不拆迁'
test('街区已有图时，上一句指明地铁，下一句明确穿过，才在同一幅图上画线', () => {
  const label = '东山口其实是我们广州其中一个跟越秀区齐名的老城区了'
  const lead = '这件事情其实是来源于广州要建10号线的地铁路线'
  const line = '这个路线刚好会穿过东山口的一个历史文化街区'
  assert.equal(railIntroduction(lead), true)
  for (const prefix of ['听说', '取消', '如果', '据称', '也许', '公交线路和'])
    assert.equal(railIntroduction(prefix + lead), false, prefix)
  const town = { subject: 'town', phase: 'intact' }
  assert.equal(routeOnTown(line, label), false)
  const accent = storyAccent(line, town, true, { label, recentRail: true })
  assert.equal(accent?.kind, 'route')
  assert.equal(previewCity(town, accent).route, true)
  assert.equal(town.route, undefined)
  assert.equal(routeOnTown('地铁线路会经过一个历史文化街区', label), true)
  for (const text of [
    '地铁会穿过另一个历史街区', '公交线路会穿过东山口历史街区', '我们会穿过东山口历史街区',
    '这条线路将穿过平江路历史街区', '地铁会穿过东山口历史街区吗', '地铁不会穿过这里的历史街区',
    '据称地铁会穿过东山口历史街区', '地铁可能会穿过东山口历史街区', '取消线路会穿过东山口历史街区',
  ]) assert.equal(routeOnTown(text, label, true), false, text)
})
function project(label, lines) {
  const items = lines.map((line, i) => ({
    id: 'n' + i,
    cue: i,
    ...(typeof line === 'string' ? { text: line } : line),
  }))
  const branches = [{ id: 'b', collection: true, label, groups: [{ id: 'g', label, items }] }]
  return storiesFor({ engineVersion: 2, branches })
}
test('回访拆迁主题以已公开街区为准，湿地旁例不抢位置，拟保留时建筑完好', () => {
  const label = '老城拆迁'
  const intro = [route, works, scope, '提前发现可能影响滨海湿地的工程']
  const initial = project(label, intro)
  const city = initial.get('b')
  assert.equal(initial.get('n3').subject, 'wetland')
  assert.equal(city.subject, 'town')
  assert.equal(city.route, true)
  assert.equal(city.protection, 'risk')
  assert.deepEqual(city.rows, ['n1', 'n2'])
  assert.equal(city.phase, 'intact')
  const held = project(label, [...intro, { text: choice, private: true }])
  assert.equal(held.get('b').protection, 'risk')
  assert.equal(held.has('n4'), false)
  const kept = project(label, [...intro, choice])
  assert.equal(kept.get('b').protection, 'keep')
  assert.deepEqual(kept.get('b').rows, ['n2', 'n4'])
  assert.equal(kept.get('n2').protection, 'risk')
  assert.equal(storyLegend(kept.get('b')), '拟保留建筑')
  const main = {
    kind: 'core',
    id: 'b',
    label,
    owner: 'b',
    collection: true,
    font: 46,
    w: 360,
    h: 162,
    x: 0,
    y: 0,
  }
  const byId = new Map([['b', main]])
  for (const [id, text] of [
    ['n2', scope],
    ['n4', choice],
  ])
    byId.set(id, { ...main, kind: 'note', label: text, id, inside: 'g', collection: false })
  const world = { stories: kept, activeId: 'b', byId, nodes: [...byId.values()] }
  const frame = storyFrame(world, null, 1280, 670, null, null, 115)
  assert.deepEqual(
    frame.reading.boxes.map((b) => b.id),
    ['b', 'n2', 'n4'],
  )
  assert.equal(storyFrame(world, { fit: true }, 1280, 670), null)
  assert.equal(project('展览', intro).has('b'), false)
})

test('拟保留和潜在风险仅叠加提示，不能改动原有建筑与树木的状态', () => {
  const city = initialStory('town')
  const news = '地铁方面公布了，图书馆跟纪念馆其实就会保留下来，暂不拆迁'
  assert.equal(storyAccent(news, city, true), null)
  const mark = storyAccent(news, city)
  assert.deepEqual(
    mark.items.map((v) => v.label),
    ['拟保留建筑', '暂不拆迁'],
  )
  assert.equal(previewCity(city, mark).protection, 'keep')
  assert.equal(previewCity(city, mark).phase, 'intact')
  for (const text of [
    '要不要保留街区？',
    '假如图书馆将保留。',
    '我保留意见',
    '图书馆可能会保留',
    '我听说纪念馆会保留',
  ]) {
    assert.equal(previewCity(city, storyAccent(text, city, true)).protection, undefined, text)
  }
  assert.equal(city.protection, undefined)
  const grove = project('开发讨论', ['研究发现很多老树可能会被砍']).get('n0')
  assert.equal(grove.subject, 'grove')
  assert.equal(grove.phase, 'intact')
  assert.equal(grove.signal, 'risk')
  assert.equal(project('开发讨论', ['门前一棵老树可能被砍']).has('n0'), false)
})

test('切换到政策对照时淡出计划标记，回访原要点仍保留计划', () => {
  const index = project('滨海湿地', [
    '沿岸的红树被砍了',
    '部门答应以后补种700亩红树',
    '我们也想讨论规划的过程',
  ])
  assert.equal(index.get('n1').plan, 'plant')
  assert.equal(index.get('n2').trees, 'damaged')
  assert.equal(index.get('n2').plan, undefined)
  assert.equal(index.get('n2').signal, 'fact')
})

test('换到另一处线路规划时只标线路，回看原街区仍呈现保留决定', () => {
  const index = project('老城拆迁', [route, scope, choice, '讨论集中在走线也会穿过的大学中轴线'])
  assert.equal(index.get('n3').route, true)
  assert.equal(storyLegend(index.get('n3')), '线路规划')
  assert.equal(index.get('n3').protection, undefined)
  assert.equal(index.get('b').protection, 'keep')
  assert.equal(index.get('n2').protection, 'keep')
})

test('保留资料和意见不会在听写预览和已发布画面里标出建筑或生态保护', () => {
  for (const line of [
    '图书馆方面将保留意见',
    '图书馆将保留维修记录',
    '老街将保留原有名称',
    '纪念馆将保留拆迁档案',
  ]) {
    assert.equal(storyAccent(line, initialStory('town'), true), null, line)
    assert.equal(project('老城拆迁', [route, scope, line]).get('b').protection, 'risk', line)
  }
  for (const line of ['河涌治理后会保留电子记录', '将保留对砍伐红树的追责权利']) {
    assert.equal(storyAccent(line, initialStory('wetland'), true), null, line)
    assert.equal(project('湿地', ['红树被砍了', line]).get('n1').plan, undefined, line)
  }
  assert.equal(project('老城拆迁', [route, scope, '街区将保留档案馆']).get('b').protection, 'keep')
  assert.equal(storyAccent('图书馆将保留，资料转移', initialStory('town'), true).action, 'keep')
})

test('只有同一发言且截去的前文逐字不变才传递延续标志，投影不接收前文', () => {
  const calls = []
  const remote = captionChannel()
  remote.subscribe((event) => calls.push(event))
  const channel = captionChannel((event) => remote.receive(event))
  channel.configure('x', true)
  channel.connect(true)
  const live = { records: [], outline: [] }
  const merge = drafts(channel, () => live)
  const prefix = '此前，' + '重复说明'.repeat(18)
  const line = prefix + '，图书馆和纪念馆将保留，暂不拆迁。'
  const longer = line + '我们继续讨论后续的设计与规划。'
  merge({ id: 1, partial: line, replace: true })
  merge({ id: 1, partial: longer, replace: true })
  assert.equal(calls.at(-1).continued, true)
  assert.equal(calls.at(-1).clipped, true)
  assert.ok(!JSON.stringify(calls.at(-1)).includes('此前'))
  merge({ id: 1, partial: '假设' + longer, replace: true })
  assert.equal(calls.at(-1).continued, undefined)
  merge({ id: 2, partial: longer, replace: true })
  assert.equal(calls.at(-1).continued, undefined)
})
