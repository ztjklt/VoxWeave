import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { analysisInput } from '../src/meetingGraph.js'
import { localCard, localDictationText, localTurnBoundary, judgeTurn, liveWait, splitLiveTurn, repairPool, localTurnReady, localDamageList } from '../src/engine/liveTurns.js'
import { mergeTopics } from '../src/topicFlow.js'
import { storiesFor, wetlandBackdrop } from '../src/fieldStory.js'
import { clauseScope } from '../server/shortClauses.js'
import { prepareFocus } from '../src/engine/shortFocus.js'
import { dictatedDelta } from '../src/engine/dictated.js'
import { projectStage } from '../src/engine/project.js'
import { layoutField } from '../src/fieldLayout.js'
import { storyFrame } from '../src/storyFrame.js'

test('本机长段定稿可提前整理，短句、未完问答、文件和其他提供方沿用原批次', () => {
  const session = { writer: 'qwen', speech: 'whisper-speakers' }
  const one = { recorded: true, text: '这个地区上面我们就评估过当时是有八条原生态的河涌' }
  const two = { recorded: true, text: '大概一千多亩的红树上面生态价值挺好的' }
  assert.equal(localTurnReady(session, [one]), false)
  assert.equal(localTurnReady(session, [one, two]), true)
  const joined = { ...one, text: one.text + two.text }
  assert.equal(localTurnReady(session, [joined]), true)
  for (const tail of ['，', '吗', '？', '但是', '以及', '大概'])
    assert.equal(localTurnReady(session, [{ ...joined, text: joined.text + tail }]), false)
  assert.equal(localTurnReady(session, [{ ...joined, imported: true }]), false)
  assert.equal(localTurnReady(session, [{ text: joined.text }]), false)
  assert.equal(localTurnReady({ ...session, writer: 'deepseek' }, [joined]), false)
  assert.equal(localTurnReady({ ...session, speech: 'ali' }, [joined]), false)
  const open = { ...one, text: '他们口头承诺三条河涌原地保留两岸的300多亩红树也会保留下来而且最重要就是他们答应之后这个地方重建完以后' }
  assert.equal(localTurnReady(session, [open]), false)
  assert.equal(localTurnReady(session, [open, { ...one, text: '会补种七百亩红树' }]), true)
})

const shore = [
  '好可怜我们发现的时候其实它已经把那个地方大概推平了。',
  '有五条河涌基本给填埋',
  '上面有大概七百亩的红树给砍了。',
]
function shorelineSession(parts) {
  const records = ['可是去到2017年的时候变成这样。', ...parts].map((text, i) => ({
    text, recorded: true, speaker: '发言人3', at: '06:' + (20 + i * 7), to: '06:' + (27 + i * 7),
  }))
  return { id: 'shore', writer: 'qwen', speech: 'whisper-speakers', title: '城市规划', records, outline: [], sources: {} }
}

test('面积已经说全就铺开原状，不等十几秒后的河涌调查，也不提前加入受损动作', () => {
  const area = '珠三角其中一个滨海湿地大概有300多公顷'
  const live = shorelineSession(['就拿一个我们机构的案例来说吧', '这个是' + area])
  const card = localCard(live, [2])
  assert.deepEqual(card, { label: '湿地原状', points: [area], pointSources: [2] })
  assert.deepEqual(localTurnBoundary(live, [1], 2), { ready: true, flush: true })
  Object.assign(live, mergeTopics(live, [card], [2]))
  const shadow = createShadow(live.id)
  shadow.sync(live.records)
  const { graph } = projectStage(live, shadow)
  const scene = storiesFor(graph).get(graph.activeId)
  assert.equal(scene?.subject, 'wetland')
  assert.equal(scene.phase, 'intact')
  assert.equal(scene.plan, undefined)
  assert.deepEqual([scene.site, scene.water, scene.trees], ['intact', 'intact', 'intact'])
  for (const text of ['这个是' + area + '吗？', '这个是' + area + '的两倍', '有人说这是' + area,
    '这个是珠三角其中一个滨海湿地大概有三百分钟', '这是一片湿地大概有300多',
    '这不是一片湿地有300多亩', '这是一片湿地有300百多亩', '这是另一个地区一处湿地约300亩'])
    assert.equal(localCard(shorelineSession([text]), [1]), undefined, text)
  live.records[1].text = '请问是否'
  assert.equal(localCard(live, [2])?.label, '现场提问')
  live.records[2].private = true
  assert.equal(localCard(live, [2]), undefined)
})

const metroPlan = '这件事情其实是来源于广州要建10号线的地铁路线'
const crossesTown = '这个路线刚好会穿过东山口的一个历史文化街区'

test('拟建地铁穿过历史街区在第二条定稿即出正式卡，并只绘制线路规划', () => {
  for (const [lead, point, label] of [
    [metroPlan, crossesTown, '东山口'],
    ['苏州市计划建设地铁三号线。', '这条线路将穿过苏州市平江路历史文化街区。', '平江路'],
  ]) {
    const live = shorelineSession([lead, point])
    assert.equal(localCard(live, [1]), undefined)
    assert.deepEqual(localTurnBoundary(live, [1], 2), { flush: true, ready: true })
    assert.deepEqual(localTurnBoundary(live, [], 2), { flush: false, ready: true })
    const card = localCard(live, [2])
    assert.deepEqual(card, { label, points: [point.replace(/。$/u, '')], pointSources: [2] })
    Object.assign(live, mergeTopics(live, [card], [2]))
    assert.deepEqual(live.sources[label], [1, 2])
    const shadow = createShadow(live.id)
    shadow.sync(live.records)
    const { graph } = projectStage(live, shadow)
    const story = storiesFor(graph).get(graph.activeId)
    assert.deepEqual([story?.subject, story?.route, story?.phase, story?.protection],
      ['town', true, 'intact', undefined])
    live.records[1].withdrawn = true
    shadow.sync(live.records)
    assert.ok(!JSON.stringify(projectStage(live, shadow).graph).includes(card.points[0]))
  }
})

test('地铁过街区须有同人公开的拟建依据与完整穿越动作，三段式传闻不出卡', () => {
  const card = (a, b) => localCard(shorelineSession([a, b]), [2])
  for (const lead of ['广州公布了新的交通规划', '广州要建10号线的公交路线', '广州要建一条公路',
    '也许广州要建地铁10号线', '好像要建地铁10号线', '听说广州要建地铁10号线', '有人预测要建地铁10号线',
    '广州要建地铁10号线吗？', '广州不再建地铁10号线', metroPlan + '，我刚才说错了'])
    assert.equal(card(lead, crossesTown), undefined, lead)
  for (const line of ['东山口的一个历史文化街区', '这个路线已经穿过东山口的一个历史文化街区',
    '这个路线可能会穿过东山口的一个历史文化街区', crossesTown + '吗？', crossesTown + '不过我收回',
    crossesTown.replace('这个路线', '公交线路'), crossesTown.replace('穿过', '绕过'),
    crossesTown.replace('东山口', '北京市南门'), crossesTown.replace('东山口', '杭州南门'),
    crossesTown.replace('东山口', '东山口附近'),
    crossesTown.replace('这个路线', '另一条路线'), crossesTown + '旁边的公路'])
    assert.equal(card(metroPlan, line), undefined, line)
  assert.equal(card('城西要建地铁10号线', '这条线路将穿过城东北门的历史文化街区'), undefined)
  const live = shorelineSession([metroPlan, crossesTown])
  for (const text of ['我想确认一下是不是', '这是未经核实的传闻，原话是']) {
    live.records[0].text = text
    assert.equal(localCard(live, [2]), undefined)
    assert.equal(localDictationText(live, 2), '')
  }
  for (const patch of [{ speaker: '另一位' }, { private: true }, { withdrawn: true }, { partial: true },
    { speakerReview: '待核' }, { to: '06:01' }]) {
    const session = shorelineSession([metroPlan, crossesTown])
    Object.assign(session.records[1], patch)
    assert.equal(localCard(session, [2]), undefined)
  }
})

const publicNotice = '广州地铁的官方微博就公布了'
test('部门公开材料与邀请意见按原句分行，时间点需要相邻同一讲者的确认', () => {
  const points = ['在这个时间点部门是必须把他相关的文件、地图、数据公开', '而且得邀请公众去给意见', '他也一定会回馈']
  const live = shorelineSession(['就是法律规定里面公众参与的时间点', points.join('')])
  const card = localCard(live, [2])
  assert.deepEqual(card, { label: '公众参与时间点', points, pointSources: [2, 2, 2] })
  assert.deepEqual(localTurnBoundary(live, [1], 2), { flush: true, ready: true })
  Object.assign(live, mergeTopics(live, [card], [2]))
  const shadow = createShadow(live.id)
  shadow.sync(live.records)
  const { graph } = projectStage(live, shadow)
  const nodes = graph.branches[0].groups[0].items
  assert.deepEqual(nodes.map(n => n.text), points)
  assert.deepEqual(nodes.at(-1).readTogether, nodes.map(n => n.id))
  const world = layoutField(graph)
  world.stories = storiesFor(graph)
  for (const [w, h] of [[1440, 900], [782, 510], [440, 710]]) {
    const shot = storyFrame(world, null, w, h, null, null, 72)
    assert.deepEqual(shot?.reading?.boxes.slice(1).map(b => b.ordinal), [1, 2, 3])
    assert.deepEqual(shot.reading.boxes.slice(1).map(b => world.byId.get(b.id).label), points)
    assert.equal(storyFrame(world, { focusId: graph.activeId }, w, h, null, null), null)
  }
  live.records[1].private = true
  assert.equal(localCard(live, [2]), undefined)
  assert.ok(!JSON.stringify(projectStage(live, shadow).graph).includes('readTogether'))
})
const planningTurn = '越秀区图书馆跟陈树人纪念馆其实都会保留下来占卜拆迁而且它那个地铁站的规划会重新再规划征求公众意见'

test('跨定稿的环评条件只取当句证据，撤回环节名要同步撤回依赖它的条件', () => {
  const step = '走完这个流程去到底大家看一下那个就是环境影响评价的那个部分'
  const condition = '做完这个部分才可以动工的'
  const live = shorelineSession([step, condition])
  const card = localCard(live, [2])
  assert.deepEqual(card, { label: '流程中的环评', points: [condition], pointSources: [2] })
  Object.assign(live, mergeTopics(live, [card], [2]))
  const shadow = createShadow(live.id)
  shadow.sync(live.records)
  const published = projectStage(live, shadow)
  assert.ok(JSON.stringify(published.graph).includes(condition))
  live.records[1].withdrawn = true
  shadow.sync(live.records)
  assert.ok(!JSON.stringify(projectStage(live, shadow, {}, published).graph).includes(condition))
  assert.equal(localCard(live, [2]), undefined)
})

const noticePairs = [
  ['就是法律规定里面公众参与的时间点', '在这个时间点部门必须公开文件、地图和数据，并征求公众意见'],
  [publicNotice, '地铁站的规划会重新再规划征求公众意见'],
]

test('发布后前句转私密或撤回会收回整卡，逐字要点仍只引用结果定稿', () => {
  for (const pair of noticePairs) {
    const live = shorelineSession(pair)
    const card = localCard(live, [2])
    Object.assign(live, mergeTopics(live, [card], [2]))
    assert.deepEqual(live.sources[card.label], [1, 2])
    assert.deepEqual(live.outline[0].pointSources, card.points.map(() => 2))
    const shadow = createShadow(live.id)
    shadow.sync(live.records)
    const published = projectStage(live, shadow)
    const visible = JSON.stringify(published.graph)
    assert.ok(visible.includes(card.points[0]))
    assert.ok(!visible.includes(pair[0]))
    for (const flag of ['private', 'withdrawn']) {
      live.records[1][flag] = true
      shadow.sync(live.records)
      const hidden = JSON.stringify(projectStage(live, shadow, {}, published).graph)
      assert.ok(!hidden.includes(card.label))
      assert.ok(card.points.every(point => !hidden.includes(point)))
      delete live.records[1][flag]
    }
    const copy = JSON.parse(JSON.stringify(card))
    Object.assign(copy, { sourceRefs: [0], contextRefs: [1], pointSources: [1] })
    const merged = mergeTopics(shorelineSession(pair), [copy], [2])
    assert.deepEqual(merged.sources[card.label], [2])
    assert.ok(merged.outline[0].pointSources.every(ref => ref === null))
    const stale = shorelineSession(pair)
    const beforeEdit = localCard(stale, [2])
    stale.records[1].text = '刚才的公告是传闻'
    assert.deepEqual(mergeTopics(stale, [beforeEdit], [2]).outline, [])
  }
})

test('三段式质疑、传闻或错误示范不经本机卡或单句摘录发布，同人独立陈述与换人后可恢复', () => {
  for (const pair of noticePairs) {
    const live = shorelineSession(pair)
    for (const frame of ['我想确认一下是不是', '下面这个说法是真的吗？', '这是还没有核实的传闻，原话是',
      '下面我要复述的是一个错误示范', '接下来的说法尚待核实', '有人说', '这只是一个传闻']) {
      live.records[0].text = frame
      assert.equal(localCard(live, [2]), undefined, frame)
      assert.deepEqual(localTurnBoundary(live, [1], 2), { flush: true, ready: true })
      assert.equal(localDictationText(live, 2), '', frame)
      assert.equal(live.records[2].text, pair[1])
    }
    live.records[0].speaker = '另一位讲者'
    assert.ok(localCard(live, [2]))
    live.records[0].speaker = live.records[1].speaker
    live.records[0].text = '先前的传闻已经澄清。下面讲核实过的消息。'
    assert.ok(localCard(live, [2]))
    live.records.push({ ...live.records[2], text: '检测报告昨天已经公布。' })
    assert.equal(localDictationText(live, 3), live.records[3].text)
  }
})

test('公开公告后的程序安排逐字绑定结果定稿，保留未来时和完整主语', () => {
  const live = shorelineSession([publicNotice, planningTurn])
  const card = localCard(live, [2])
  assert.deepEqual(card, {
    label: '地铁站的规划', points: ['它那个地铁站的规划会重新再规划征求公众意见'], pointSources: [2],
  })
  assert.deepEqual(localTurnBoundary(live, [1], 2), { flush: true, ready: true })
  assert.equal(localCard(live, [1, 2]), undefined)
  Object.assign(live, mergeTopics(live, [card], [2]))
  assert.deepEqual(live.sources[card.label], [1, 2])
  assert.equal(live.records[2].text, planningTurn)
  const shadow = createShadow(live.id)
  shadow.sync(live.records)
  const node = projectStage(live, shadow).graph.branches[0].groups[0].items[0]
  assert.equal(node.text, card.points[0])
  assert.equal(node.detail, planningTurn)
  for (const pause of ['暂不拆迁', '，暂不拆迁']) {
    live.records[2].text = planningTurn.replace('占卜拆迁', pause)
    assert.deepEqual(localCard(live, [2]), card)
    live.records[2].text = live.records[2].text.replace('会重新', '不会重新')
    assert.equal(localCard(live, [2]), undefined)
  }
  const preface = '其实东山口这个案去到这个月的月初在广州市民一片反对声音当中'
  live.records[1].text = preface + publicNotice
  live.records[2].text = planningTurn.replace('占卜', '暂不')
  assert.deepEqual(localCard(live, [2]), card)
  live.records[1].text = '听说' + preface + publicNotice
  assert.equal(localCard(live, [2]), undefined)
  live.records[1].text = publicNotice
  const simple = '公园的设计方案将重新调整，并征求居民意见'
  live.records[2].text = simple
  assert.deepEqual(localCard(live, [2]), { label: '公园的设计方案', points: [simple], pointSources: [2] })
  live.records[1].text = '规划局的官网发布了'
  live.records[2].text = '水厂与泵站都会保留，而且' + simple
  assert.equal(localCard(live, [2]).points[0], simple)
})

test('程序摘录拒绝转述、假设、否定、问句、私密来源、换人和不完整的程序', () => {
  const live = shorelineSession([publicNotice, planningTurn])
  const plan = '地铁站的规划会重新再规划征求公众意见'
  for (const text of [
    '代表希望' + planningTurn, '假如' + planningTurn, '据称' + planningTurn, '原话是“' + plan + '”',
    '我想知道' + planningTurn, planningTurn + '吗', planningTurn + '但这只是设想', planningTurn + '。刚才我说错了',
    plan.replace('会重新', '不会重新'), plan.replace('会重新', '可能重新'), '规划会重新再规划征求公众意见',
    '其他事项已经获批，而且' + plan, plan + '之后才决定是否批准', plan.replace('会', '已'),
    '超出常规长度的多个不同地区联合交通枢纽地铁站的规划会重新再规划征求公众意见',
  ]) {
    live.records[2].text = text
    assert.equal(localCard(live, [2]), undefined, text)
  }
  live.records[2].text = planningTurn
  for (const text of ['没有任何公告', '如果' + publicNotice, '有人说' + publicNotice, '有人预测' + publicNotice, '我想请问是不是']) {
    live.records[1].text = text
    assert.equal(localCard(live, [2]), undefined, text)
  }
  live.records[1].text = publicNotice
  for (const ref of [1, 2]) {
    for (const flag of ['private', 'withdrawn', 'draft', 'speakerReview', 'partial']) {
      live.records[ref][flag] = true
      assert.equal(localCard(live, [2]), undefined, flag)
      delete live.records[ref][flag]
    }
  }
  live.records[2].speaker = '其他人'
  assert.equal(localCard(live, [2]), undefined)
})

test('否定句在硬切处分离后听写重启谓语，不能将后半句当作独立肯定', () => {
  const lead = '可是只是推占而已就没有法律的'
  const tail = '有强制性要求。'
  const next = '报告已经送交市政府。'
  const live = shorelineSession([lead, tail, next])
  for (const queued of [[], [1]]) {
    assert.deepEqual(localTurnBoundary(live, queued, 2), { flush: false, ready: true })
    assert.equal(localDictationText(live, 2), '')
    assert.equal(localCard(live, [...queued, 2]), undefined)
  }
  assert.equal(live.records[2].text, tail)
  live.records[2].text = tail + next
  assert.equal(localDictationText(live, 2), next)
  live.records[2].speaker = '发言人4'
  assert.equal(localDictationText(live, 2), tail + next)
  live.records[2].speaker = live.records[1].speaker
  for (const text of ['新规' + tail, '有强制性要求吗？', '有强制性要求？', '换个话题，' + tail]) {
    live.records[2].text = text
    assert.equal(localDictationText(live, 2), text)
  }
  live.records[2].text = tail
  live.records[1].text = '此前没有。'
  assert.equal(localDictationText(live, 2), tail)
})

test('否定前缀等下一条同人定稿，分批也能拦下宾语，后续独立原话照常整理', () => {
  const lead = '可是大家留意一下这个文件的文号是GBT的这个其实就是它是国家标准可是只是推占而已就没有法律的'
  const tail = '抢击性要求。'
  const next = '报告已经送交市政府。'
  const live = shorelineSession([lead, tail, next])
  assert.equal(localTurnReady(live, [live.records[1]]), false)
  assert.deepEqual(localTurnBoundary(live, [0], 1), { flush: true, ready: false })
  for (const queued of [[1], []]) {
    assert.deepEqual(localTurnBoundary(live, queued, 2), { flush: false, ready: true })
    assert.equal(localDictationText(live, 2), '')
    assert.equal(localCard(live, [...queued, 2]), undefined)
  }
  assert.equal(live.records[2].text, tail)
  assert.equal(localDictationText(live, 3), next)
  for (const text of [next, '换个话题，' + next, '学校调整入学条件。']) {
    live.records[2].text = text
    assert.deepEqual(localTurnBoundary(live, [1], 2), { flush: true })
    assert.equal(localDictationText(live, 2), text)
  }
  live.records[1].text = '目前并不具备'
  live.records[2].text = '独立履约能力。' + next
  assert.equal(localDictationText(live, 2), next)
  live.records[2].speaker = '发言人4'
  assert.equal(localDictationText(live, 2), live.records[2].text)
  live.records[2].speaker = live.records[1].speaker
  live.records[1].private = true
  assert.equal(localDictationText(live, 2), live.records[2].text)
})

test('同一人未完的提问约束下一条定稿，即使问句前半已离开队列', () => {
  const lead = '我想向现场同事确认一下是不是'
  const tail = '还有三条原生态的河涌还活着'
  const live = shorelineSession([lead, tail, '当时有八条原生态的河涌'])
  assert.deepEqual(localTurnBoundary(live, [0], 1), { flush: true, ready: false })
  assert.deepEqual(localTurnBoundary(live, [1], 2), { flush: false, ready: true })
  for (const refs of [[1, 2], [2]]) {
    assert.deepEqual(localCard(live, refs), { label: '现场提问', points: [tail + '？'], pointSources: [2] })
  }
  assert.equal(localCard(live, [3]).label, '湿地原状')
  live.records[2].speaker = '发言人4'
  assert.deepEqual(localTurnBoundary(live, [1], 2), { flush: true, ready: true })
  assert.equal(localCard(live, [2]).label, '湿地幸存')
  live.records[2] = { ...live.records[1], text: '换个话题，我们先谈审批' }
  assert.deepEqual(localTurnBoundary(live, [1], 2), { flush: true })
  assert.equal(localCard(live, [3]).label, '湿地原状')
})

test('听写断句每种组合都只生成一次受损卡，三行逐条绑定，正式接手仍有树桩和填土', () => {
  const [grade, water, cut] = shore
  for (const [parts, owners] of [
    [[grade + water + cut], [1, 1, 1]],
    [[grade, water + cut], [1, 2, 2]],
    [[grade + water, cut], [1, 1, 2]],
    [shore, [1, 2, 3]],
  ]) {
    const live = shorelineSession(parts)
    const refs = parts.map((_, i) => i + 1)
    for (const [i, ref] of refs.entries()) {
      const boundary = localTurnBoundary(live, i ? refs.slice(0, i) : [0], ref)
      assert.deepEqual(boundary, { flush: i === 0, ready: i === parts.length - 1 })
    }
    const list = localDamageList(live, refs)
    assert.deepEqual(list.points, ['岸地大致被推平', '五条河涌基本被填埋', '大概七百亩红树被砍伐'])
    assert.deepEqual(list.pointSources, owners)
    Object.assign(live, mergeTopics(live, [list], refs))
    assert.deepEqual(live.sources.湿地受损, refs)
    assert.equal(live.outline.length, 1)
    assert.deepEqual(live.outline[0].pointSources, owners)
    const shadow = createShadow(live.id)
    shadow.sync(live.records)
    const graph = () => projectStage(live, shadow, { playable: () => false }).graph
    const projection = graph()
    const state = storiesFor(projection)
    assert.equal(projection.storyOrder.length, 3)
    const last = state.get(projection.storyOrder.at(-1))
    for (const part of ['site', 'trees', 'water']) assert.equal(last[part], 'damaged')
    assert.equal(wetlandBackdrop(state).area, '700')
    live.records.at(-1).withdrawn = true
    assert.equal(wetlandBackdrop(storiesFor(graph())), undefined)
  }
})

test('红树基本被砍保留原话的程度，不能按整片面积认定后面的补种就在这里', () => {
  for (const extent of ['基本给', '基本上已经被']) {
    const live = shorelineSession([shore[0], shore[1] + '上面有700亩的红树' + extent + '砍了'])
    const list = localDamageList(live, [1, 2])
    assert.equal(list.points[2], '700亩红树基本被砍伐')
    Object.assign(live, mergeTopics(live, [list], [1, 2]))
    const shadow = createShadow(live.id)
    shadow.sync(live.records)
    const { graph } = projectStage(live, shadow, { playable: () => false })
    const story = storiesFor(graph)
    assert.equal(story.get(graph.storyOrder.at(-1)).trees, 'damaged')
    assert.equal(wetlandBackdrop(story), undefined)
  }
})

test('相邻断句不跨越发言人、改口、私密、长停顿或其他场地，不从历史卡中追回依据', () => {
  for (const change of [
    { private: true }, { speaker: '其他人' }, { speakerReview: 'unknown' }, { draft: true },
    { partial: true }, { final: false }, { imported: true }, { recorded: false }, { withdrawn: true },
    { at: '07:09' }, { at: '06:00' }, { at: '' }, { text: '如果' + shore[1] },
    { text: '我说错了' + shore[1] }, { text: '另一个地方' + shore[1] }, { text: shore[1] + '，不要上屏' },
  ]) {
    const live = shorelineSession(shore)
    Object.assign(live.records[2], change)
    assert.equal(localDamageList(live, [1, 2, 3]), undefined, JSON.stringify(change))
    assert.deepEqual(localTurnBoundary(live, [1], 2), { flush: true })
  }
  const live = shorelineSession([shore[0], '走向另一个地区', shore.slice(1).join('')])
  assert.equal(localDamageList(live, [1, 3]), undefined)
  assert.equal(localDamageList(live, [3]), undefined)
  for (const flag of [{ needsReview: true }, { summaryReview: '待审' }, { writer: 'deepseek' }, { speech: 'ali' }])
    assert.equal(localDamageList({ ...shorelineSession(shore), ...flag }, [1, 2, 3]), undefined)
})

test('政策时间线逐次确认年份、部门和对象，保留每一行自己的原话', () => {
  const rule = '等到2017年的时候居然来了一个新的变化就是当时的国家海洋局就推出了一个对于全国的填海规划的一个规管'
  const note = '2018年的时候国务院已经出了一个文件就会加强对滨海湿地的保护'
  const live = shorelineSession([rule, note])
  for (const ref of [1, 2]) {
    assert.deepEqual(localTurnBoundary(live, [ref - 1], ref), { flush: true, ready: true })
    const row = localCard(live, [ref])
    Object.assign(live, mergeTopics(live, [row], [ref]))
  }
  assert.equal(live.outline.length, 1)
  assert.deepEqual(live.outline[0].points, ['2017年国家海洋局规管全国填海规划', '2018年国务院发文加强滨海湿地保护'])
  assert.deepEqual(live.outline[0].pointSources, [1, 2])
  assert.deepEqual(live.sources.政策变化, [1, 2])
  assert.deepEqual(localCard(shorelineSession([rule, '而且' + note]), [2]), localCard(live, [2]))
  assert.equal(localCard(shorelineSession([rule, '而且如果' + note]), [2]), undefined)
  const sample = '2023年，市政府发文加强对河道的管理。'
  assert.equal(localCard(shorelineSession([sample]), [1]).points[0], '2023年市政府发文加强河道管理')
  for (const text of ['如果' + rule, rule + '吗？', rule + '后来又撤销了', note.replace('已经', '拟'),
    note + '。后来有人说没有发文。', note.replace('国务院', ''), rule.replace('2017', '那'), '据说' + sample])
    assert.equal(localCard(shorelineSession([text]), [1]), undefined)
  live.records[2].private = true
  assert.equal(localCard(live, [2]), undefined)
  assert.equal(splitLiveTurn({ text: rule }, { text: '口误，刚才不是五条，是三条' }), true)
})

test('湿地原貌与现场留存分别发布，原状和剩余数量都有出处，不能修复树桩', () => {
  const live = shorelineSession([
    '这个地区上面我们就评估过当时是有八条原生态的河涌',
    '大概一千多亩的红树上面生态价值挺好的',
    shore.join(''),
    '发现还是剩下一点点东西可以保护的上面还有三条原生态的河涌还活着然后沿岸有300多亩的红树也还行而且我们把刚才说的法规上面',
  ])
  for (const ref of [1, 2, 3, 4]) {
    const card = localCard(live, [ref])
    assert.ok(card)
    Object.assign(live, mergeTopics(live, [card], [ref]))
  }
  assert.deepEqual(live.outline.map((b) => b.pointSources), [[1, 2], [3, 3, 3], [4, 4]])
  const shadow = createShadow(live.id)
  shadow.sync(live.records)
  const { graph } = projectStage(live, shadow, { playable: () => false })
  const index = storiesFor(graph)
  const current = index.get(graph.storyOrder.at(-1))
  assert.equal(current.signal, 'survivor')
  assert.equal(current.impact, 'trees')
  assert.equal(current.alsoWater, true)
  assert.equal(current.trees, 'damaged')
  assert.equal(current.water, 'damaged')
  for (const tag of ['draft', 'withdrawn', 'private', 'imported', 'speakerReview']) {
    live.records[4][tag] = true
    assert.equal(localCard(live, [4]), undefined)
    delete live.records[4][tag]
  }
})

test('口头承诺与来电分开整理，两次定稿在正式投影接为三行且保留来源', () => {
  const phone = '之后我们终于等到了部门的电话'
  const water = '他们就口头承诺三条河涌原地保留'
  const trees = '两岸的300多亩红树也会保留下来而且最重要就是他们答应之后这个地方重建完以后就会补种700亩红树'
  const live = shorelineSession([phone, water, trees])
  assert.equal(localCard(live, [1]), undefined)
  assert.deepEqual(localTurnBoundary(live, [1], 2), { flush: true, ready: true })
  for (const ref of [2, 3]) {
    const card = localCard(live, [ref])
    assert.equal(card.label, '湿地保护承诺')
    Object.assign(live, mergeTopics(live, [card], [ref]))
  }
  assert.deepEqual(live.sources.湿地保护承诺, [2, 3])
  assert.deepEqual(live.outline[0].pointSources, [2, 3, 3])
  const shadow = createShadow(live.id)
  shadow.sync(live.records)
  const { graph } = projectStage(live, shadow, { playable: () => false })
  const frame = storiesFor(graph).get(graph.storyOrder.at(-1))
  assert.deepEqual(frame.rows, graph.storyOrder)
  assert.equal(frame.rows.length, 3)
  assert.equal(frame.plan, 'plant')
  for (const verb of ['重建、补种', '重建，补种', '重建补种']) {
    const text = trees.replace('之后这个地方重建完以后就会补种', verb)
    assert.equal(localCard(shorelineSession([text]), [1]), undefined, text)
  }
  for (const text of ['据说' + water, '取消' + trees, trees + '吗？', water + '但后来撤回了', trees.replace('700亩', '')])
    assert.equal(localCard(shorelineSession([text]), [1]), undefined, text)
})

function fixture(text = '签名已经核实，随后同事已领取材料。') {
  const live = {
    id: 'm',
    title: '复盘',
    theme: 'ink',
    writer: 'deepseek',
    outline: [{ label: '资料清单', topicId: 't1', points: ['准备会议资料'] }],
    sources: {},
    records: [{ recorded: true, text, begin: 1, end: 8 }],
  }
  const shadow = createShadow(live.id),
    refs = [0]
  shadow.sync(live.records, [{ label: '资料清单', id: 't1' }])
  const context = analysisInput(live, refs)
  const result = {
    outline: [{ label: '签名', points: ['签名已经核实'] }],
    events: [],
    proposals: [],
    audit: {
      accepted: [{ ref: 0, start: 0, end: 6 }],
      coverage: [
        { ref: 0, start: 0, end: 6, status: 'covered' },
        { ref: 0, start: 7, end: text.length - 1, status: 'missing' },
      ],
    },
  }
  return { live, context, shadow, ticket: shadow.batch(refs), refs, result, previous: [] }
}
test('口述的标准与规定注明发言归属，保留词形与原声，不把书面或问题改成断言', () => {
  const view = (text, recorded = true) => {
    const { live, shadow } = fixture(text)
    if (!recorded) live.records = [{ text }]
    live.outline = [{ label: '文件效力', topicId: 't1', points: [text], pointSources: [0] }]
    live.sources = { 文件效力: [0] }
    shadow.sync(live.records, live.outline)
    const { graph } = projectStage(live, shadow)
    assert.equal(live.outline[0].points[0], text)
    return graph.branches[0].groups[0].items[0]
  }
  const line = '该文件是国家标准但没有法律强制性要求'
  assert.equal(view(line).text, '讲者称，' + line)
  assert.equal(view(line).cue, 1)
  assert.equal(view(line, false).text, line)
  assert.equal(view('这个国家标准是否适用？').text, '这个国家标准是否适用？')
  assert.equal(view('讲者称，' + line).text, '讲者称，' + line)
})
test('实时窗口随说话人、句子闭合、队列和撤回变化', () => {
  assert.equal(liveWait('这批样品已发出。'), 100)
  assert.equal(liveWait('这批样品已发出。', true), 240)
  assert.equal(liveWait('这次实验如果'), 500)
  assert.equal(liveWait('请撤回上一句'), 0)
  const first = { text: '我支持这个建议', speaker: '甲' }
  assert.equal(splitLiveTurn(first, { ...first, speaker: '乙' }), true)
  assert.equal(splitLiveTurn(first, { ...first, text: '不过还有一个前提' }), true)
  assert.equal(splitLiveTurn(first, { ...first, text: '先查数据' }), false)
})
test('即使短窗逐字一致也继承长前缀的引述和条件，任何分类都不将草稿变成新观点', () => {
  for (const [prefix, scope] of [
    ['有人说，', 'reported'],
    ['只有先验收，', 'qualified'],
    ['这个内容保密，', 'restricted'],
    ['大学方面，', 'sensitive'],
    ['', 'closed'],
  ]) {
    const text = '项目预算已经公布'
    const phrase = { text, start: prefix.length, end: prefix.length + text.length, key: 3 }
    const kind = clauseScope(prefix + text + '。随后', phrase)
    assert.equal(kind, scope)
    const graph = { revision: 1, branches: [{ id: 'v1', label: '项目预算', groups: [] }] }
    const hit = prepareFocus(graph, { outline: [] }, { ...phrase, scope: kind })
    if (kind === 'closed') assert.equal(hit.nodeId, 'v1')
    else assert.equal(hit, null)
    assert.equal(graph.branches.length, 1)
  }
})
test('空提纲能处理独立回访，改动引用或撤回后旧建议不复活', () => {
  const args = fixture('回到资料清单。')
  args.result = {
    outline: [],
    proposals: [{ op: 'resume', ref: 0, target: 't1', quote: '回到资料清单。' }],
    audit: { coverage: [{ ref: 0, status: 'revisit' }] },
  }
  const first = judgeTurn(args)
  assert.ok(first.relationOnly)
  assert.equal(first.change, null)
  assert.equal(first.extras.suggestions[0].target, 't1')
  assert.equal(first.notices.size, 0)
  args.shadow.sync([{ text: '刚才的发言撤回。' }])
  assert.equal(judgeTurn(args).stale, true)
})
test('模型把回访复述成新观点时，不再加分。包含新信息的后续句正常整理', () => {
  const base = '再拿虹桥这个个案继续说一下'
  for (const tail of ['。', '。虹桥的单价已降低。']) {
    const args = fixture(base + tail)
    args.result = {
      outline: [
        { label: '虹桥', points: [tail.length === 1 ? '发言者提出继续讨论虹桥个案' : '虹桥的单价已降低'] },
      ],
      audit: { accepted: [{ ref: 0, start: 0, end: base.length + tail.length }] },
    }
    const result = judgeTurn(args)
    assert.equal(result.relationOnly, tail.length === 1)
    assert.equal(!!result.change, tail.length > 1)
  }
})
test('部分漏报即使有摘要也会留下提示，补提只绑定缺口且不更换其他关系', () => {
  const pool = repairPool(),
    args = fixture()
  const result = judgeTurn(args)
  assert.match(result.notices.get(0), /部分已整理/u)
  Object.assign(args.live, result.change)
  for (let i = 0; i < 9; i++) pool.count()
  assert.equal(pool.take(result, args.live, args.shadow), undefined)
  pool.count()
  const request = pool.take(result, args.live, args.shadow)
  assert.ok(request)
  assert.deepEqual(request.input.topicIndex, [])
  assert.deepEqual(request.input.previous, [])
  assert.equal(request.input.repair.start, 7)
  assert.equal(judgeTurn({ ...args, ...request }).change, null)
  const response = {
    outline: [{ label: '材料领取', points: ['同事已领取材料'] }],
    audit: { accepted: [request.focus] },
    proposals: [{ op: 'resume', target: 't1', ref: 0, quote: args.live.records[0].text }],
  }
  const second = judgeTurn({ ...args, ...request, result: response })
  assert.ok(second.change)
  assert.deepEqual(second.extras, {})
  assert.deepEqual(second.outline[0].pointSources, [0])
  assert.equal(pool.take(result, args.live, args.shadow), undefined)
})
test('涉及隐私、撤回、待核和未定稿的内容不能参加后台补提', () => {
  for (const flag of ['private', 'withdrawn', 'speakerReview', 'partial']) {
    const args = fixture()
    const turn = judgeTurn(args)
    const pool = repairPool()
    for (let i = 0; i < 10; i++) pool.count()
    args.live.records[0][flag] = true
    assert.equal(judgeTurn(args).stale, true)
    assert.equal(pool.take(turn, args.live, args.shadow), undefined)
  }
})
test('旧主题不成立时让两条独立证据共同命名新话题，不能强行挂回旧分支', () => {
  const points = ['海棠湾位于城区东部', '地铁线路经过海棠湾']
  const branches = dictatedDelta(
    [{ label: '建筑施工评估', points }],
    [],
    points.join('。'),
    { accepted: [{ ref: 4 }, { ref: 4 }] },
    [{ label: '建筑施工评估', points: ['讨论施工方案'] }],
  )
  assert.deepEqual(branches, [{ label: '海棠湾', points, pointSources: [4, 4] }])
})

test('配图只读取定稿对应要点中的原词，不能跨行、跨引文或从模型附带字段取字', () => {
  const args = fixture()
  const cue = { index: 0, start: 0, end: 2, picture: 'scroll', layout: 'left', word: '伪造', emotion: 'joy' }
  const resolve = (item, audit = args.result.audit, source = args) =>
    judgeTurn({ ...source, result: { ...source.result, audit, visualCues: [item] } }).extras?.motionCues
  const row = args.shadow.rows[0]
  const matched = resolve(cue)
  assert.deepEqual(matched.get(row).get('签名已经核实').direction, {
    word: '签名', picture: 'scroll', layout: 'left',
  })
  for (const patch of [
    { index: 1 }, { index: '0' }, { start: -1 }, { end: 0 }, { end: 7 },
    { picture: 'constructor' }, { picture: '__proto__' }, { picture: 'https://example.invalid' },
  ]) assert.equal(resolve({ ...cue, ...patch }), undefined)
  for (const accepted of [
    [], [{ ref: 1, start: 0, end: 6 }], [{ ref: 0, start: 7, end: 14 }], [{ ref: 0, start: 0, end: 99 }],
  ]) assert.equal(resolve(cue, { accepted }), undefined)
  const repeated = fixture('签名已经核实，第二次签名也已核实。')
  assert.equal(resolve(cue, { accepted: [{ ref: 0, start: 0, end: 14 }] }, repeated), undefined)
  args.shadow.sync([{ recorded: true, text: row.text }])
  assert.equal(resolve(cue), undefined)
  assert.equal(matched.has(args.shadow.rows[0]), false)
})

test('用 UTF-16 位置定位原词，跳过被丢弃的历史复述，补提保留同一行旧配图', () => {
  const first = '𠮷野典籍已归档', second = '我感到开心'
  const args = fixture(first + '，' + second + '。')
  const gap = { ref: 0, start: first.length + 1, end: first.length + 1 + second.length }
  const result = {
    outline: [{ label: '资料清单', points: ['准备会议资料'] }, { label: '典籍', points: [first] }],
    audit: { accepted: [{ ref: 0, start: 0, end: 2 }, { ref: 0, start: 0, end: first.length }] },
    visualCues: [
      { index: 0, start: 0, end: 2, picture: 'scroll' },
      { index: 1, start: 3, end: 5, picture: 'book' },
    ],
  }
  const turn = judgeTurn({ ...args, result })
  const row = args.shadow.rows[0]
  const bound = turn.extras.motionCues.get(row)
  assert.deepEqual([...bound.keys()], [first])
  assert.equal(bound.get(first).direction.word, '典籍')
  result.visualCues[1] = { index: 1, start: 1, end: 5, picture: 'book' }
  assert.equal(judgeTurn({ ...args, result }).extras.motionCues, undefined)
  Object.assign(args.live, turn.change, turn.extras)
  const repair = judgeTurn({ ...args, focus: gap, result: {
    outline: [{ label: '心情', points: [second] }],
    audit: { accepted: [gap] },
    visualCues: [{ index: 0, start: 3, end: 5, picture: 'none', emotion: 'joy' }],
  } })
  const added = repair.extras.motionCues.get(row)
  assert.deepEqual([...added.keys()], [first, second])
  assert.equal(added.get(second).direction.emotion, 'joy')
  assert.equal(bound.has(second), false)
})
