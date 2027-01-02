import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { planField } from '../src/engine/plan.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { fieldIllustrations } from '../src/fieldIllustrations.js'
import { motionFocus } from '../src/motionScore.js'
import { spokenType } from '../src/motion/spokenType.js'
import { illustrationCue, spreadDrawing } from '../src/pen/library.js'

function project(...lines) {
  const stream = streamProjector('whisper-speakers')
  let plan
  for (const [i, final] of lines.entries()) {
    const at = i * 6, time = at * 1000 + 3400
    const { graph } = stream.advance({ final, speaker:1, at, to:at+3, time })
    plan = planField(graph, plan, null, { sessionId:'test' }, time)
  }
  return JSON.parse(JSON.stringify(plan.graph))
}

function display(graph) {
  const copy = structuredClone(graph)
  const world = layoutField(stabilizeField(graph), {simpleMotion:true})
  assert.deepEqual(graph, copy)
  return world.nodes.filter(n => n.kind === 'note')
}

test('口述介绍和现场观察保留同一句的实物，地点不能靠顺序赢走重音', () => {
  for (const [line, word, id] of [
    ['今天我来介绍一架天平。','天平','scales'],
    ['我来介绍的是一架无人机。','无人机','drone'],
    ['我来介绍吉他。','吉他','guitar'],
    ['我在厨房里看到一支钢笔。','钢笔','writing'],
    ['在厨房里我发现了一只蜜蜂。','蜜蜂','bee'],
  ]) {
    const graph = project(line)
    const item = graph.branches[0].groups[0].items[0]
    assert.equal(item.performance.picture, 'verse')
    const world = layoutField(stabilizeField(graph), {simpleMotion:true})
    const shot = motionFocus(world), node = shot.node
    assert.equal(node.penKey, id, line)
    assert.equal(node.penWord, word)
    assert.equal(illustrationCue(node)?.id, id)
    assert.equal(shot.parts.join(''), item.text)
    assert.equal(shot.parts[shot.anchor], word)
    // The compact score reserves a column only after these checks.
    assert.ok(node.compact && node.w >= 540 && node.h >= 215 && node.panel)
    assert.ok(!node.image && !node.performance && !shot.featured && !shot.naming && !shot.amounts.length)
    assert.ok(!spokenType(node))
    assert.ok(shot.parts.every(part => Array.from(part).length * 25 <= (node.w - 60) * .55 - 11))
  }
})

test('同一处所换物件、非首句和相邻重复沿用各自的原话及去重', () => {
  for (const [a,b,keys] of [
    ['我们先聊点别的。','我来介绍这支钢笔。',[undefined,'writing']],
    ['我在厨房里看到一支钢笔。','我在厨房里发现了一只蜜蜂。',['writing','bee']],
    ['我来介绍一支钢笔。','我来介绍这支钢笔。',['writing',undefined]],
  ]) assert.deepEqual(display(project(a,b)).map(n => n.penKey), keys)
})

test('并列与无对应图的物件不借背景凑图，介词后的动作保留原画', () => {
  for (const line of ['我带来一支钢笔和一把吉他。','厨房里有一只茶壶和一支钢笔。',
    '我在厨房里看到一只蜗牛。','车间里停着一辆铲车。']) {
    const [n] = display(project(line))
    assert.ok(n.paperBlank && !n.penKey && !spreadDrawing(n.performance), line)
    assert.equal(n.label, line.slice(0,-1))
    assert.equal(fieldIllustrations([n]).size, 0)
  }
  for (const s of ['我看到一位同事和我打招呼。','我看到一只兔子和一只鹦鹉打招呼。'])
    assert.equal(display(project(s))[0].penKey, 'waveHello', s)
  for (const s of ['我来介绍一支钢笔的笔帽。','我来介绍一支钢笔和粉笔。','我来介绍一支钢笔，一把尺子。']) {
    const [first,next] = display(project('我来介绍一架无人机。',s))
    assert.equal(first.penKey, 'drone')
    assert.ok(next.paperBlank && !next.penKey, s)
  }
  const [scene] = display(project('我来介绍一只蝴蝶。'))
  assert.equal(scene.performance.picture, 'garden')
})

test('改口即使不单独成卡，也能否决旧主体；停顿不改图，撤回去掉整卡', () => {
  const line = '我在厨房里看到一支钢笔。'
  for (const before of [true,false]) {
    const pair = s => before ? project(s,line) : project(line,s)
    const graph = pair('刚才说错了，撤回。')
    assert.ok(!JSON.stringify(graph.branches).includes('说错'))
    const [node] = display(graph)
    assert.ok(node.paperBlank && !node.penKey)
    assert.equal(display(pair('嗯。'))[0].penWord, '钢笔')
  }
  const visible = project('我来介绍一架天平。')
  visible.branches[0].groups[0].items.push({id:'next',role:'claim',text:'刚才说错了。'})
  assert.ok(display(visible)[0].paperBlank)
  assert.deepEqual(display(project(line,'上一句撤回。')), [])
})

test('原话残缺、来源或选择有保护时，讲解语气不能让出画位', () => {
  for (const s of ['我来介绍我的打字。','我来介绍这个拥抱。','我来介绍一只老虎钳。','我来介绍一支钢笔的笔帽。','我来介绍这把吉他吗？',
    '如果我来介绍一架天平。','我来介绍的不是一架天平。','他说我来介绍一架天平。'])
    assert.ok(display(project(s)).every(n => !n.penKey), s)
  const base = project('我来介绍一架天平。')
  for (const extra of [{manual:true},{locked:true},{source:'source'},{credit:'source'},{mood:'wow'},
    {withdrawn:true},{private:true},{draft:true},{allowArt:false},{artSlot:{state:'pending'}},
    {detail:'转述，我来介绍一架天平。'},{image:'local',manualPhoto:true},{image:'result',generated:true},
    ...[{manual:true},{owner:'other'},{source:'另一条'},{cover:true},{live:true}].map(shot => ({shot}))]) {
    const graph = structuredClone(base), p = graph.branches[0].groups[0].items[0]
    if (extra.shot) Object.assign(p.performance, extra.shot)
    else Object.assign(p,extra)
    const [node] = display(graph)
    assert.ok(!node.penKey, JSON.stringify(extra))
    if (extra.image) assert.equal(node.image, extra.image)
  }
})
