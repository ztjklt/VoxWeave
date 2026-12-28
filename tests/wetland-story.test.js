import test from 'node:test'
import assert from 'node:assert/strict'
import {
  advanceStory,
  initialStory,
  storiesFor,
  storyNode,
  storyAccent,
  storyLegend,
  previewWetland,
} from '../src/fieldStory.js'
import { captionChannel, captionDraft, voiceOverlap, voicePosition, voiceLines } from '../src/fieldVoice.js'
import { sceneEvidenceSteps, interruptsPreview } from '../src/sceneEvidence.js'
import { storyFrame } from '../src/storyFrame.js'

const ground = '我们发现的时候，其实他已经把那个地方大概推平了'
const river = ground + '，有五条河冲基本给填埋'
const trees = river + '，上面有大概700亩的红树给砍了'

function sequence(lines) {
  const items = lines.map((text, cue) => ({ id: 'n' + cue, text, cue }))
  const g = {
    engineVersion: 2,
    branches: [{ id: 'b', label: '滨海湿地', groups: [{ id: 'g', label: '湿地', items }] }],
  }
  return storiesFor(g)
}

test('相邻节点口头改正只收回对应河道，不改变前一时刻的回看或其他受损层', () => {
  const lines = [
    '滨海湿地的岸地已经推平了。',
    '五条河涌都填平了。',
    '不对，河涌一条也没填，实际是岸边的红树给砍了。',
  ]
  const byNode = sequence(lines)
  assert.equal(byNode.get('n1').water, 'damaged')
  for (const s of [
    byNode.get('n2'),
    sequence([lines.join('')]).get('n0'),
    sequence([lines.slice(0, 2).join(''), lines[2]]).get('n1'),
  ]) {
    assert.deepEqual([s.site, s.water, s.trees], ['damaged', 'intact', 'damaged'])
  }
  const prior = sequence(['河涌被填埋了', '五条河涌都填平了。', lines[2]])
  assert.equal(prior.get('n2').water, 'damaged')
})

test('现场观察的幸存高亮不串到后面的沟通，受损地形保留，回访仍可看到原高亮', () => {
  const frames = sequence([trees, '沿岸红树也还行', '我们向部门提交研究报告', '他们口头承诺保留两岸红树'])
  const observed = frames.get('n1')
  assert.equal(observed.signal, 'survivor')
  const waiting = frames.get('n2')
  assert.equal(waiting.signal, 'fact')
  assert.equal(storyLegend(waiting), '湿地受损')
  assert.deepEqual([waiting.site, waiting.water, waiting.trees], ['damaged', 'damaged', 'damaged'])
  assert.equal(frames.get('n3').signal, 'plan')
  assert.equal(storyLegend(observed), '留存的树木')
})

test('单个拉丁字母的临时稿不闪屏，英语词和单字定稿都能出现', () => {
  const out = []
  const channel = captionChannel()
  channel.configure('trial', true)
  channel.subscribe((event) => out.push(event.text))
  const a = {},
    b = {}
  channel.text('I', false, a)
  channel.text('之后', false, a)
  channel.text('之后。', true, a)
  channel.text('A', false, b)
  channel.text('AI', false, b)
  channel.text('A', true, b)
  assert.deepEqual(out, ['之后', '之后。', 'AI', 'A'])
})

test('承诺的验收标准在下一节点延续，不能算作实际完工', () => {
  const intro = '我念一下他们承诺的验收标准。'
  const goals = '五条河涌都修复好了，七百亩红树都补种了。'
  for (const s of [sequence([trees, intro, goals]).get('n2'), sequence([trees, intro + goals]).get('n1')]) {
    assert.equal(s.signal, 'plan')
    assert.equal(s.water, 'damaged')
    assert.equal(s.trees, 'damaged')
  }
  assert.equal(sequence([trees, intro, goals, '现在河涌已经恢复了']).get('n3').water, 'restored')
})

test('临时“填满”先描出水道，补齐为水就不再提示，定稿“河涌被填”才填土', () => {
  const s = initialStory('wetland')
  for (const text of ['五条河涌都被填', '五条河冲基本给填满']) {
    const mark = storyAccent(text, s, true)
    assert.equal(mark.action, 'trace')
    assert.equal(mark.layers, '')
    assert.equal(previewWetland(s, mark).water, 'intact')
  }
  for (const text of [
    '假如五条河涌都被填',
    '河涌被填满了水',
    '没有河涌被填',
    '我问的是五条河涌已经填平了。还是刚准备动工？',
  ])
    assert.equal(storyAccent(text, s, true), null, text)
  const partial = storyAccent(ground + '，有5条河冲基本给填满，上面', s, true)
  assert.equal(partial.layers, 'site')
  assert.equal(partial.kind, 'trace')
  assert.equal(storyAccent('河涌被填', s).action, 'fill')
})

test('临时要点按动作累计，定稿同时包含砍伐和补种承诺时仍留下树桩', () => {
  const s = initialStory('wetland')
  const cut = storyAccent(trees, s, true)
  assert.deepEqual(
    cut.items.map((i) => i.key),
    ['grade-site', 'fill-water', 'cut-trees'],
  )
  assert.match(cut.items[1].label, /五条/u)
  assert.match(cut.items[2].label, /700亩/u)
  const combined = storyAccent(trees + '。他们答应以后会补种700亩红树。', s)
  const finished = previewWetland(s, { ...combined, final: true })
  assert.equal(finished.plan, 'plant')
  assert.equal(finished.trees, 'damaged')
  assert.equal(finished.water, 'damaged')
  assert.equal(s.trees, 'intact')
})

test('两到四个可读节点并入同一张卡，下一句不沿用上一句的编号，字幕不换位', () => {
  const items = Array.from({ length: 4 }, (_, i) => ({ id: 'n' + i, text: '河涌给填平了', cue: 2 }))
  const group = { id: 'g', label: '湿地', items: [...items, { id: 'n4', text: '红树给砍了', cue: 3 }] }
  const stories = storiesFor({
    engineVersion: 2,
    branches: [{ id: 'b', label: '滨海湿地', groups: [group] }],
  })
  const nodes = [
    ...items.map(({ id, text }) => ({ id, label: text, kind: 'note', owner: 'b', inside: 'g' })),
    { id: 'g', label: group.label, kind: 'group', owner: 'b' },
  ].map((n) => ({ ...n, w: 170, h: 60, x: 0, y: 0, font: 28 }))
  const world = { nodes, stories, byId: new Map(nodes.map((n) => [n.id, n])) }
  assert.equal(stories.get('n4').rows, undefined)
  for (const [width, height] of [
    [1440, 900],
    [1008, 725],
    [1920, 1080],
  ]) {
    const coords = new Set()
    for (const k of [1, 2, 3]) {
      world.activeId = 'n' + k
      const scene = storyFrame(world, null, width, height)
      assert.equal(scene.reading.boxes.length, k + 2)
      const info = { world, view: scene.view, width, height, scale: 1, scene }
      const box = voicePosition(info)
      assert.equal(box.lines, 2)
      assert.ok(!voiceOverlap(info, box))
      coords.add([box.x, box.y].join(','))
    }
    assert.equal(coords.size, 1)
  }
  const words = voiceLines('应该补种700亩红树，另外保留300多亩红树', 11, 4)
    .visible.flat()
    .map((p) => p.word)
  assert.ok(words.includes('700亩') && words.includes('300多亩'))
})

test('推平、填河和砍树依照原声分句逐层预览和定稿', () => {
  const initial = initialStory('wetland')
  const frame = (text) => advanceStory(initial, sceneEvidenceSteps(text, '湿地'))
  assert.equal(storyAccent(ground, initial).layers, 'site')
  assert.equal(storyAccent(river, initial).layers, 'site water')
  assert.equal(storyAccent(trees, initial).layers, 'site trees water')
  const bank = frame(ground)
  assert.equal(storyLegend(bank), '岸地受损')
  assert.deepEqual([bank.site, bank.water, bank.trees], ['damaged', 'intact', 'intact'])
  assert.equal(storyAccent(trees, bank).layers, 'trees water')
  assert.equal(storyAccent(trees + '，我刚才说错了', initial), null)
  assert.equal(storyAccent(trees, frame(trees)), null)
  assert.equal(storyAccent('部门承诺原地保留红树', frame(trees)).kind, 'plan')
  assert.equal(storyAccent('部门答应以后补种红树', frame(trees)).kind, 'plant')
})

test('只有明确填埋才画满土，回顾原有面积不能让一片受损的林地提前恢复', () => {
  const s = initialStory('wetland')
  const survey = '当时是有8条原生态的河冲，大概1,000多亩的红树。'
  const mark = storyAccent(survey, s, true)
  assert.deepEqual(
    mark.items.map((i) => i.label),
    ['8条原生态河涌', '大概1000多亩红树'],
  )
  assert.equal(storyAccent('如果' + survey, s, true), null)
  assert.equal(previewWetland(s, storyAccent(river, s, true)).water, 'damaged')
  assert.equal(previewWetland(s, storyAccent(trees, s, true)).trees, 'intact')
  assert.equal(storyAccent(survey, sequence([trees]).get('n0'), true), null)
  const partial = storyAccent('七百亩的红树里只有靠路边的那一小片给砍了。', s, true)
  assert.equal(partial.items[0].label, '部分红树被砍伐')
  assert.ok(interruptsPreview('刚才那句作废'))
  assert.ok(interruptsPreview('下面我们讲老街'))
})

test('库存介绍只改标题，填河范围与水道名称在两阶段一致，原始文字保留', () => {
  const s = initialStory('wetland')
  const counting = storyAccent('我们就评估过，当时是有8条', s, true)
  assert.equal(counting.count, '8条')
  assert.deepEqual(counting.items, [])
  assert.equal(previewWetland(s, counting), s)
  assert.equal(storyAccent('当时是有8条', s, true), null)
  assert.equal(storyAccent('我们就评估过，当时是有8条意见', s, true), null)
  assert.equal(storyAccent('我们就评估过，当时是有8条', s, false), null)
  for (const text of ['当时是有8条原生态', '当时是有8条原生态的合冲']) {
    const mark = storyAccent(text, s, true)
    assert.equal(mark.kind, 'inventory')
    assert.deepEqual(mark.items, [])
    assert.equal(previewWetland(s, mark), s)
    assert.equal(storyAccent('如果' + text, s, true), null)
    assert.equal(storyAccent(text, s), null)
  }
  assert.equal(storyAccent('当时是有8条原生态的河冲', s, true).kind, 'survey')
  const mark = storyAccent(river, s, true)
  const node = { kind: 'note', label: '五条河冲基本给填埋' }
  assert.deepEqual(
    mark.items.map((i) => i.label),
    ['岸地大致被推平', '五条河涌基本被填埋'],
  )
  assert.equal(storyNode(node, s).label, mark.items[1].label)
  assert.equal(node.label, '五条河冲基本给填埋')
  assert.equal(storyNode(node, initialStory('town')), node)
  for (const label of ['黄河冲积平原', '两条河冲走了堤岸', '三条河冲刷河床']) {
    assert.equal(storyNode({ ...node, label }, s).label, label)
  }
})

test('自动讲述中的单独要点和同组编号列表可占用阅读区，保留手动查看全图', () => {
  const base = { owner: 'b', inside: 'g', w: 230, h: 70, x: 0, y: 0, font: 26 }
  const nodes = [
    { ...base, id: 'g', kind: 'group', label: '部门愿谈', listPart: 'heading' },
    { ...base, id: 'a', kind: 'note', label: '部门愿意去谈', listPart: 'line' },
    { ...base, id: 'b2', kind: 'note', label: '规划早期发现问题', listPart: 'last' },
  ]
  const single = { ...initialStory('wetland'), key: 'b/wetland' }
  const world = {
    activeId: 'a', nodes, byId: new Map(nodes.map((n) => [n.id, n])),
    stories: new Map([['a', single], ['b2', { ...single, rows: ['a', 'b2'] }]]),
  }
  const frame = (mode = null) => storyFrame(world, mode, 1440, 756, null, null, 144)
  assert.deepEqual(frame().reading.boxes.map((b) => b.id), ['g', 'a'])
  world.activeId = 'b2'
  const reading = frame().reading
  assert.deepEqual(reading.boxes.map((b) => b.id), ['g', 'a', 'b2'])
  assert.ok(reading.available > 10.58 * reading.boxes[1].font)
  assert.equal(frame({ focusId: 'b2' }).reading, undefined)
  assert.equal(frame({ fit: true }), null)
})

test('听到承诺先换话题，等保留和数量说全才揭示所指，取消后不沿用', () => {
  const s = sequence([trees]).get('n0')
  const lead = '之后，我们终于等到了部门的电话，他们就口头承诺'
  for (const part of ['', '三', '三条河冲', '三条河冲原地']) {
    const mark = storyAccent(lead + part, s, true)
    assert.equal(mark.kind, 'agenda')
    assert.equal(previewWetland(s, mark), s)
    assert.ok(mark.items.every((i) => !i.label.includes('保留')))
  }
  assert.equal(storyAccent('假如' + lead, s, true), null)
  assert.equal(storyAccent(lead + '三条河冲原地保留', s, true).action, 'keep')
  assert.equal(captionDraft('原地保留两岸的300百多红树'), '原地保留两岸的')
  assert.equal(captionDraft('两岸的300多亩红树'), '两岸的300多亩红树')
  assert.equal(captionDraft('答应补种7'), '答应补种')
  assert.equal(captionDraft('一个滨海湿地大概有三百分钟'), '一个滨海湿地大概有')
  for (const text of ['一个滨海湿地大概有300多公顷', '在湿地停留了三百分钟', '从这里到湿地大概还要三十分钟'])
    assert.equal(captionDraft(text), text)
  const channel = captionChannel()
  let latest
  channel.subscribe((e) => (latest = e))
  channel.configure('test', true)
  const token = {}
  channel.text('答应补种7', false, token)
  assert.equal(latest.text, '答应补种')
  assert.ok(!latest.clipped)
  channel.text('答应补种700亩红树', true, token)
  assert.equal(latest.text, '答应补种700亩红树')
})

test('暂时悬空的数量级等量词说完，前面的填埋事实照常上屏，真实金额定稿不改写', () => {
  const prefix = '有五条河涌基本给填埋上面有大概'
  assert.equal(captionDraft(prefix + '700亿'), prefix)
  assert.equal(captionDraft(prefix + '700亩的红树'), prefix + '700亩的红树')
  assert.equal(captionDraft('湿地面积1,500.25万'), '湿地面积')
  assert.equal(captionDraft('预算有2.3亿元'), '预算有2.3亿元')
  assert.equal(captionDraft('年产值700亿。'), '年产值700亿。')
  const channel = captionChannel()
  const seen = [], token = {}
  channel.subscribe((event) => seen.push(event.text))
  channel.configure('money', true)
  channel.text('全年总产值700亿', false, token)
  channel.text('全年总产值700亿', true, token)
  assert.deepEqual(seen, ['全年总产值', '全年总产值700亿'])
})

test('空间数量暂听成块时保留前句，完整地块、报价以及原定稿不改写', () => {
  const lead = '有五条河涌基本给填埋上面有大概'
  for (const text of ['七百块', '700块', '1,200块']) {
    assert.equal(captionDraft(lead + text), lead)
    assert.equal(captionDraft(lead + text + '地'), lead + text + '地')
  }
  for (const text of ['报价七百块', '这里有补助700块', '每亩补偿700块', '两岸有三百多亩红树', '这里有三块。'])
    assert.equal(captionDraft(text), text)
  const channel = captionChannel(), token = {}, seen = []
  channel.subscribe((event) => seen.push(event.text))
  channel.configure('location', true)
  channel.text(lead + '七百块', false, token)
  channel.text(lead + '七百块', true, token)
  assert.deepEqual(seen, [lead, lead + '七百块'])
})

test('同枝回访只显示该时刻已出现的变化，撤回单项后重算场景', () => {
  const group = {
    id: 'g',
    label: '湿地',
    items: [
      { id: 'start', text: '原来有一片湿地', cue: 0 },
      { id: 'end', text: '红树给砍了', cue: 3 },
      { id: 'river', text: '河涌给填埋了', cue: 2 },
      { id: 'bank', text: ground, cue: 1 },
    ],
  }
  const graph = { engineVersion: 2, branches: [{ id: 'b', label: '滨海湿地', groups: [group] }] }
  let stories = storiesFor(graph)
  assert.equal(stories.get('bank').water, 'intact')
  assert.equal(stories.get('river').trees, 'intact')
  assert.equal(stories.get('g').trees, 'damaged')
  group.items[2].withdrawn = true
  stories = storiesFor(graph)
  assert.equal(stories.get('end').water, 'intact')
  assert.equal(stories.has('river'), false)
})

test('长条件句的截短字幕不能独立触发场景', () => {
  let outbound, received
  const channel = captionChannel(
    (e) => {
      outbound = e
    },
    () => 0,
  )
  channel.configure('talk', true)
  channel.connect(true)
  channel.text('如果' + '很久以前，'.repeat(24) + '河涌被填平了', false, {})
  assert.equal(outbound.clipped, true)
  assert.ok(!outbound.text.includes('如果'))
  const projector = captionChannel(null, () => 0)
  projector.subscribe((e) => {
    received = e
  })
  projector.receive(outbound)
  assert.equal(received.clipped, true)
  assert.equal(received.text, outbound.text)
})

test('同组下一句在原取景内可读时镜头停留，超出时重新取景', () => {
  const a = { id: 'a', x: 0, y: 0, w: 240, h: 60, font: 30, inside: 'g' }
  const b = { ...a, id: 'b', y: 120 }
  const story = { key: 'b/wetland' }
  const world = {
    activeId: 'a',
    byId: new Map([
      ['a', a],
      ['b', b],
    ]),
    stories: new Map([
      ['a', story],
      ['b', story],
    ]),
    nodes: [a, b],
  }
  const first = storyFrame(world, null, 1280, 800)
  world.activeId = 'b'
  assert.equal(storyFrame(world, null, 1280, 800, first, first.view).view, first.view)
  b.y += 1200
  assert.notDeepEqual(storyFrame(world, null, 1280, 800, first, first.view).view, first.view)
})
