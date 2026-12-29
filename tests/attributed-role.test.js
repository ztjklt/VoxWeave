import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { headingRisk } from '../src/engine/claimChecks.js'
import { judgeTurn } from '../src/engine/liveTurns.js'
import { writerContext } from '../src/topicFlow.js'
import { analysisInput } from '../src/meetingGraph.js'
import { projectStage } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'

function read(label, entries) {
  const live = { id: 'roles', speech: 'aliyun', writer: 'deepseek', title: '主题', records: [], outline: [], sources: {} }
  const shadow = createShadow(live.id)
  for (const [text, point, author = '乙'] of entries) {
    const i = live.records.push({ text: text + '。', speaker: author, recorded: true }) - 1
    shadow.sync(live.records)
    const result = { outline: [{ label, points: [point] }],
      audit: { accepted: [{ ref: i, start: 0, end: text.length + 1 }] } }
    const review = judgeTurn({ live, shadow, refs: [i], result, ticket: shadow.batch([i]),
      previous: writerContext(live.outline, text), context: analysisInput(live, [i]) })
    if (review.change) Object.assign(live, review.change)
  }
  const stage = () => projectStage(stageView(live), shadow)
  const visible = () => stage().graph.branches.flatMap(b => b.groups.flatMap(g =>
    g.items.map(x => ({ title: g.label || b.label, role: x.role, text: x.text }))))
  return { live, shadow, stage, visible }
}

test('完整主张、示例、反例保有实际主体，限定与反例标记仍在原句', () => {
  for (const [name, body, example, adverse] of [
    ['灯塔','加装避雷设备','山顶布设铜网','海岛仍有漏电'],
    ['温室','缩短换气时间','清晨自动开窗','夜间空气浑浊'],
  ]) {
    const entries = [
      ['主张是，' + name + body, name + body],
      ['举个例子，' + name + example, name + example],
      ['反面的例子是，' + name + adverse, '反面的例子是，' + name + adverse],
    ]
    const s = read(name, entries)
    const fields = s.visible()
    for (const [index, role] of ['claim','example','counterexample'].entries()) {
      const item = fields.find(x => x.role === role)
      assert.ok(item?.title.includes(name), role)
      assert.equal(item.text, entries[index][1])
    }
  }
})

test('一句否定、疑问、转述或含有完整断言的标题不能借“主张”或例子提权', () => {
  for (const [label, body] of [
    ['会场关闭','会场关闭仍未获证实'],
    ['末班车取消','有人说末班车取消'],
    ['学校停课','学校停课只是传言'],
    ['终点站搬迁','终点站搬迁尚未确定'],
    ['商场恢复营业','商场恢复营业是误传'],
    ['港口封闭','港口封闭究竟是真的吗'],
    ['展览延期','展览延期并不属实'],
  ]) for (const lead of ['主张是，','举个例子，','反面的例子是，']) {
    const text = lead + body
    for (const saved of [false,true]) assert.equal(headingRisk(label, text, text + '。', saved), 'scope', label)
  }
})

test('单独看可能误读的反例需要之前同人公开的主张，撤下后不可复用同名', () => {
  const topic = '暖棚', claim = '暖棚缩短灌溉时间'
  const first = ['主张是，' + claim, claim]
  const statement = '反例是，暖棚北区记录有误'
  const s = read(topic, [first, [statement, statement]])
  assert.ok(s.visible().some(x => x.title.includes(topic) && x.role === 'counterexample'))
  assert.ok(!read(topic, [first, [statement, statement, '丙']]).visible()
    .some(x => x.title === topic && x.role === 'counterexample'))
  s.live.records[0].private = true
  s.shadow.sync(s.live.records)
  assert.ok(!s.visible().some(x => x.title === topic && x.role === 'counterexample'))
})
