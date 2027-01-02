import assert from 'node:assert/strict'
import test from 'node:test'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { identifyTopics } from '../src/topicFlow.js'
import { collect } from '../src/live.js'
import { declaredTopic } from '../src/spokenSubject.js'
import { stageView } from '../src/editorial.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'

const row = text => ({ text, speaker: '主讲', recorded: true })
function talk(...lines) {
  let live = { id: 'new', title: '现场', writer: 'excerpt', records: [], outline: [], sources: {} }
  for (const line of lines) {
    const r = typeof line === 'string' ? row(line) : line
    const next = recordedExcerpt(live, r, live.records.length)
    live = {
      ...live, ...next, outline: identifyTopics(next.outline, live.outline),
      records: [...live.records, r],
    }
  }
  return live
}

for (const [old, line, subject] of [
  ['陶瓷', '接下来讨论陶瓷修补材料。', '陶瓷修补材料'],
  ['车间', '我们今天聊聊车间的排风管道。', '车间的排风管道'],
  ['低温', '今天主要讨论低温种子储藏室。', '低温种子储藏室'],
  ['保存', '再谈谈岩芯样品保存条件这个问题。', '岩芯样品保存条件'],
]) test('另起完整议题，旧标题不能占有新话题中的一部分 ' + subject, () => {
  const lead = '先讨论' + old + '。'
  const { outline, sources, records, active } = talk(lead, line)
  assert.deepEqual(outline.map(b => b.label), [old, subject])
  assert.deepEqual(outline.map(b => b.points), [[lead.slice(0, -1)], [line.slice(0, -1)]])
  assert.deepEqual(sources, { [old]: [0], [subject]: [1] })
  assert.deepEqual(outline[1].pointSources, [1])
  assert.equal(records[1].text, line)
  assert.equal(active, 1)
})

test('同主题后续补充留在原枝，短名和长名独立出现时不二选一', () => {
  const lead = ['讨论车间。', '讨论车间的排风管道。', '讨论货架。']
  const detail = '车间的排风管道已经清理干净了。'
  const same = talk(...lead, detail)
  assert.equal(same.active, 1)
  assert.deepEqual(same.sources, { 车间: [0], 车间的排风管道: [1, 3], 货架: [2] })
  assert.equal(same.outline[1].points.at(-1), detail.slice(0, -1))
  const back = talk(...lead, '回到车间的排风管道，滤网刚换好。')
  assert.equal(back.active, 1)
  assert.equal(back.outline[1].points.at(-1), '滤网刚换好')
  assert.deepEqual(back.outline[1].pointSources, [1, 3])
  const multiple = talk(...lead.slice(0, 2), '车间和车间的排风管道都清理了。')
  assert.deepEqual(multiple.sources.车间, [0])
  assert.deepEqual(multiple.sources.车间的排风管道, [1])
  assert.equal(multiple.outline.at(-1).from, '主讲')
})

test('已有分支时强调指令归原信号处理，不能新开标题或附在同名修饰词上', () => {
  const sample = talk('先讨论自动。', '重点是自动浇灌装置。')
  assert.equal(sample.active, -1)
  assert.deepEqual(sample.outline.map(b => b.label), ['自动'])
  assert.deepEqual(sample.sources.自动, [0])
})

test('已有短名不能截获一条明确命名，保留名字的原句与原始行号', () => {
  const next = talk('讨论星辰。', '我们给这个项目起了个名字，叫星辰列车。')
  assert.deepEqual(next.outline.map(b => b.label), ['星辰', '星辰列车'])
  assert.deepEqual(next.outline[1].points, ['叫星辰列车'])
  assert.deepEqual(next.outline[1].pointSources, [1])
})

test('命名后同句带解释，也交给命名提取，不先被短名占有', () => {
  const name = '这个工具叫做清泉滤网，可以滤去杂质。'
  const live = talk('讨论清泉。', name)
  assert.deepEqual(live.outline.map(b => b.label), ['清泉', '清泉滤网'])
  assert.deepEqual(live.outline[1].points, [name.slice(0, -1)])
})

test('针对同一主体的后续否定照录，不能把否定话题与否定主语混同', () => {
  const detail = '隔音墙没有裂缝。'
  const live = talk('讨论隔音墙。', detail)
  assert.deepEqual(live.sources.隔音墙, [0, 1])
  assert.deepEqual(live.outline[0].points, ['讨论隔音墙', detail.slice(0, -1)])
})

test('十二字以内的明确主题适用录音字数限制，不套用旧幻灯片容量', () => {
  const name = '食品冷链运输温度监测装置'
  const intro = '接下来，我们要讨论一下' + name + '。'
  assert.equal(declaredTopic(intro), name)
  const live = talk(intro)
  assert.deepEqual(live.outline.map(b => b.label), [name])
  assert.equal(live.outline[0].points[0], intro.slice(0, -1))
  assert.equal(declaredTopic('我们要讨论国产' + name + '。'), undefined)
})

test('跨行引述不是回访，旧标题没有依据替引述内容作证', () => {
  const live = talk('讨论花圃的灌水管道。', '他说。', '回到花圃的灌水管道，阀门打开了。')
  assert.deepEqual(live.sources.花圃的灌水管道, [0])
})

test('上句是他人引语、姓名待核或字幕未定稿，不从命名兜底另立专名', () => {
  const title = '我们给这项工艺取名为水纹印染。'
  for (const lines of [
    ['老师说。', title],
    [{ ...row(title), speakerReview: 'short' }],
    [{ ...row(title), provisional: true }],
    [{ ...row(title), captionCheck: true }],
  ]) {
    const live = talk('讨论水纹。', ...lines)
    assert.deepEqual(live.sources.水纹, [0])
    assert.ok(!live.outline.some(b => b.label === '水纹印染'))
  }
})

test('公开图仍能以两条独立主枝找到原句，撤回新话题后不污染前一条', () => {
  const live = talk('讨论园艺。', '我们今天聊聊园艺工具消毒流程。')
  const shadow = createShadow(live.id, () => 0)
  const graph = records => {
    shadow.sync(records)
    return projectStage(stageView({ ...live, records, autoArt: false }), shadow).graph
  }
  const branches = graph(live.records).branches
  assert.deepEqual(branches.map(b => b.label), ['园艺', '园艺工具消毒流程'])
  assert.deepEqual(branches.map(b => b.groups.flatMap(g => g.items.map(p => p.text))),
    [['讨论园艺'], ['我们今天聊聊园艺工具消毒流程']])
  const hidden = graph([live.records[0], { ...live.records[1], withdrawn: true }])
  assert.deepEqual(hidden.branches.map(b => b.label), ['园艺'])
  assert.ok(!JSON.stringify(hidden).includes('消毒流程'))
})

test('否定、转述、跨行、改口、分叉或过长的话不能挪到旧枝或新立主题', () => {
  for (const lines of [
    ['今天不讨论窑炉的温控系统。'],
    ['老师说，今天讨论窑炉的温控系统。'],
    ['他说。', '嗯。', '讨论窑炉的温控系统。'],
    ['讨论窑炉的\n温控系统。'],
    ['讨论窑炉的。', '温控系统。'],
    ['讨论窑炉的温控系统，不对，改成釉色。'],
    ['讨论窑炉的温控系统和釉色。'],
    ['讨论窑炉的温控系统吗？'],
    ['讨论窑炉温控系统怎么安装。'],
    ['讨论窑炉的温控系统，另谈釉色。'],
    ['讨论窑炉内部远程双回路恒温控制系统。'],
  ]) {
    const sample = talk('讨论窑炉。', ...lines)
    assert.deepEqual(sample.sources.窑炉, [0], lines.join('/'))
    assert.deepEqual(sample.outline.filter(b => b.spokenTopic).map(b => b.label), ['窑炉'], lines.join('/'))
  }
})

test('直接摘录的兜底遵循同样归属，不能污染上一次明确命名', () => {
  const start = collect([], row('我们把这项技术叫做留白。'))
  const note = '接下来要讨论留白印花工艺。'
  const change = collect(start, row(note))
  assert.equal(change[0], start[0])
  assert.equal(change[1]?.points[0], note.slice(0, -1))
  const follow = collect(start, row('留白可以保留纸张原有的质感。'))
  assert.equal(follow.length, 1)
  assert.equal(follow[0].points.length, 2)
})

test('短名与旧枝的明确回访不受影响，不能从临时字幕得到标题', () => {
  const old = talk('讨论屋顶。', '讨论屋顶花园。', '回到屋顶，防水层已补好。')
  assert.equal(old.active, 0)
  assert.deepEqual(old.outline[0].points, ['讨论屋顶', '防水层已补好'])
  for (const meta of [{ partial: true }, { final: false }, { private: true }, { withdrawn: true },
      { provisional: true }, { speakerReview: 'hold' }]) {
    const sample = talk({ ...row('讨论旧宅隔热层。'), ...meta })
    assert.ok(!sample.outline.some(b => b.spokenTopic))
  }
})
