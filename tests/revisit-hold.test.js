import assert from 'node:assert/strict'
import test from 'node:test'
import { createShadow } from '../src/engine/adapters.js'
import { planField } from '../src/engine/plan.js'
import { projectStage } from '../src/engine/project.js'

function lecture() {
  const town = '东山口'
  const trees = '红树补种'
  const documents = '东山口的图书馆属于这一片老街。'
  const survey = '我们以前也在东山口做过走访。'
  const promise = '红树补种要等重建完成，部门答应补种七百亩。'
  const delayed = '河岸上的红树也将原地保留。'
  const update = '越秀区图书馆与陈树人纪念馆暂缓拆迁。'
  const live = {
    id: 'return-test', title: '城市规划', writer: 'deepseek',
    records: [documents, survey, promise, delayed].map(text => ({ text, recorded: true })),
    outline: [
      { topicId: 't1', label: town, points: [documents, survey], pointSources: [0, 1] },
      { topicId: 't2', label: trees, points: [promise], pointSources: [2] },
    ],
    sources: { [town]: [0, 1], [trees]: [2] },
  }
  const shadow = createShadow(live.id)
  let previous
  function project() {
    shadow.sync(live.records)
    previous = projectStage(live, shadow, {}, previous)
    return previous.graph
  }
  function say(text) {
    live.records.push({ text, recorded: true })
    return project()
  }
  function publish(topic, index) {
    live.sources[topic.label].push(index)
    topic.points.push(live.records[index].text)
    topic.pointSources.push(index)
    return project()
  }
  return { live, project, say, publish, town, trees, promise, delayed, update }
}

function selected(graph) {
  for (const b of graph.branches) {
    if (b.id === graph.activeId) return b.label
    for (const g of b.groups) {
      const p = g.items.find(p => p.id === graph.activeId)
      if (p) return p.text
    }
  }
}

test('回访后在提炼空档保持焦点，早先发言迟到上屏也不抢镜，新发言的要点正常接替', () => {
  const f = lecture()
  assert.equal(selected(f.project()), f.promise)
  const back = f.say('回到东山口这个案。')
  assert.equal(selected(back), f.town)
  const waiting = f.say(f.update)
  assert.equal(waiting.activeId, back.activeId)
  const late = f.publish(f.live.outline[1], 3)
  assert.ok(late.branches.flatMap(b => b.groups.flatMap(g => g.items)).some(p => p.text === f.delayed))
  assert.equal(late.activeId, back.activeId)
  const follow = planField(late, planField(back), null, {}, 30000)
  assert.equal(follow.targetId, back.activeId)
  assert.equal(follow.pending, null)
  const fresh = f.publish(f.live.outline[0], 5)
  assert.equal(selected(fresh), f.update)
  const queued = planField(fresh, follow, null, {}, 36000)
  assert.equal(planField(fresh, queued, null, {}, queued.nextAt).targetId, fresh.activeId)
})

test('重开同一场记录时按发言顺序重建回访焦点', () => {
  const f = lecture()
  f.say('回到东山口这个案。')
  f.say(f.update)
  f.publish(f.live.outline[1], 3)
  const shadow = createShadow(f.live.id)
  shadow.sync(f.live.records)
  assert.equal(selected(projectStage(f.live, shadow).graph), f.town)
})

test('反向明确回访立即生效，手动锁定时保留选定视角，恢复跟随后转到新目标', () => {
  const f = lecture()
  f.project()
  const back = f.say('回到东山口这个案。')
  const current = planField(back)
  const reverse = f.say('回到红树补种这个话题。')
  assert.equal(selected(reverse), f.trees)
  assert.equal(selected(f.say('下面把事情的经过讲清楚。')), f.trees)
  assert.equal(planField(reverse, current, null, {}, 100).targetId, reverse.activeId)
  for (const lock of ['manual', 'held']) {
    const frozen = planField(reverse, current, null, { [lock]: true }, 100)
    assert.equal(frozen.targetId, back.activeId)
    assert.equal(frozen.pending, null)
    assert.equal(planField(reverse, frozen, null, {}, 200).targetId, reverse.activeId)
  }
})

test('回访指令撤回、脱敏或更正后释放焦点，原文与来源身份不进入公开图', () => {
  for (const patch of [{ withdrawn: true }, { private: true }, { text: '我们接着往下讲。' }]) {
    const f = lecture()
    f.project()
    f.say('回到东山口这个案。')
    assert.equal(selected(f.say(f.update)), f.town)
    f.live.records[4] = { ...f.live.records[4], ...patch }
    const graph = f.project()
    assert.equal(selected(graph), f.promise)
    assert.doesNotMatch(JSON.stringify(graph), /回到东山口这个案|sourceId|pointSources/)
  }
})

test('回访目标失去公开依据时，同一条指令不能继续把镜头留在该目标', () => {
  const f = lecture()
  f.project()
  const back = f.say('回到东山口这个案。')
  assert.equal(selected(f.say(f.update)), f.town)
  f.live.records[0] = { ...f.live.records[0], private: true }
  const graph = f.project()
  assert.equal(selected(graph), f.promise)
  assert.ok(!graph.branches.some(b => b.id === back.activeId))
  assert.doesNotMatch(JSON.stringify(graph), /图书馆属于这一片老街/)
})

test('明确换重点后下一句解释仍跟随新重点，较晚发布的旧提炼不能抢回焦点', () => {
  const f = lecture()
  const back = f.say('回到东山口这个案。')
  const emphasis = f.say('现在重点是红树补种。')
  assert.equal(selected(emphasis), f.trees)
  const explanation = '树苗的成活率还要跟踪三年。'
  const held = f.say(explanation)
  assert.equal(held.activeId, emphasis.activeId)
  const frozen = planField(held, planField(back), null, { manual: true }, 4000)
  assert.equal(frozen.targetId, back.activeId)
  assert.equal(planField(held, frozen, null, {}, 4100).targetId, emphasis.activeId)
  assert.equal(f.publish(f.live.outline[1], 3).activeId, emphasis.activeId)
  const shadow = createShadow(f.live.id)
  shadow.sync(f.live.records)
  assert.equal(selected(projectStage(f.live, shadow).graph), f.trees)
  assert.equal(selected(f.publish(f.live.outline[1], 6)), explanation)
  assert.equal(selected(f.say('回到东山口这个案。')), f.town)
})

test('否定、引述和提问不会接替已确认的回访；被撤回、修改或隐藏的重点不会续用', () => {
  for (const text of ['现在重点不是红树补种。', '他说“现在重点是红树补种”。', '现在重点是红树补种吗？']) {
    const f = lecture()
    f.say('回到东山口这个案。')
    f.say(text)
    assert.equal(selected(f.say('我们继续把事情讲清楚。')), f.town, text)
  }
  for (const patch of [{ private: true }, { withdrawn: true }, { text: '现在重点不是红树补种。' }]) {
    const f = lecture()
    f.say('回到东山口这个案。')
    f.say('现在重点是红树补种。')
    assert.equal(selected(f.say('树苗的成活率还要跟踪三年。')), f.trees)
    f.live.records[5] = { ...f.live.records[5], ...patch }
    assert.equal(selected(f.project()), f.town)
  }
  const f = lecture()
  f.say('回到东山口这个案。')
  f.say('现在重点是红树补种。')
  f.say('我收回红树补种这个重点。')
  assert.equal(selected(f.say('让我们继续。')), f.town)
})

test('已经定位到旧主题的接续指令也能接替回访；目标被移出公开画布后停止沿用', () => {
  const f = lecture()
  f.say('回到东山口这个案。')
  const next = f.say('接着说红树补种。')
  assert.equal(selected(next), f.trees)
  assert.equal(f.say('树苗的成活率还要跟踪三年。').activeId, next.activeId)
  const shadow = createShadow(f.live.id)
  shadow.sync(f.live.records)
  const rows = shadow.rows.map((row) => row.decision.action === 'resume'
    ? { ...row, decision: { ...row.decision, ref: { ...row.decision.ref, revision: row.revision + 1 } } }
    : row)
  assert.equal(selected(projectStage(f.live, { rows }).graph), f.town)
  f.live.records[2] = { ...f.live.records[2], private: true }
  const updated = f.project()
  assert.equal(selected(updated), f.town)
  assert.ok(!updated.branches.some(b => b.id === next.activeId))
  assert.doesNotMatch(JSON.stringify(updated), /接着说红树补种|sourceId|pointSources/)
})
