import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { headingRisk } from '../src/engine/claimChecks.js'
import { projectStage } from '../src/engine/project.js'
import { legacyProjection, modelSource, presenterSourceNotes } from '../src/legacyPublication.js'
import { publicReport } from '../src/publicReport.js'
import { stageView } from '../src/editorial.js'

test('只把有明确指称的完整名称作为题名，保留整句中真正的语法主语', () => {
  for (const [topic, text] of [
    ['映像拼合', '我们把这种技术称作映像拼合'],
    ['速读分析', '我把这个流程称为速读分析'],
    ['河道维护', '河道维护要收集沿线群众建议'],
    ['引导服务', '引导服务还需要听取各方反馈'],
    ['备用材料', '备用材料还有数量待确认'],
    ['春季活动2', '春季活动2还有时间待定'],
  ]) {
    for (const saved of [false, true])
      assert.equal(headingRisk(topic, text, text + '。', saved), undefined, topic)
  }
})

test('命名、建议和待定不能放行独立的结论，单独否定或引用不丢限定', () => {
  for (const [topic, text] of [
    ['映像拼合', '有人说我们把这种技术称作映像拼合'],
    ['速读分析', '我们并没有把这个流程称为速读分析'],
    ['月光', '我们打算把设备称作月光'],
    ['调整课表', '有人提议调整课表'],
    ['交通恢复', '交通恢复还有时间待确定'],
    ['园区开放', '园区开放还需要收集各方建议'],
    ['比赛延期', '比赛延期还有日期待定'],
    ['线路开通', '线路开通要等技术部门反馈'],
    ['退票', '退票要等通知，这还没有得到证实'],
    ['车站迁移', '车站迁移仍未得到证实'],
    ['路口封闭', '路口封闭是否属实？'],
  ]) for (const saved of [false, true])
    assert.equal(headingRisk(topic, text, text + '。', saved), 'scope', topic)
  assert.equal(headingRisk('食堂改造', '征求大家建议', '食堂改造要征求大家建议。', true), 'scope')
})

const subject = '远程协作'
const first = '远程协作适合跨城团队'
const response = '我们不同意，距离并非障碍'
const point = '借助远程协作，制作人员一起绘制展板'
const normal = '而且借助远程协作，其实我们制作人员一起来绘制展板。'
function example(text, body = point) {
  return {
    id: 'joined', title: '现场发言', speech: 'aliyun', writer: 'deepseek',
    records: [
      { recorded: true, speaker: '主讲', text: first + '。' },
      { recorded: true, speaker: '主讲', text: '有人说异地团队配合很难。' + response + '。' + text },
    ],
    outline: [
      { label: subject, points: [first, body], pointSources: [0, 1], topicId: 't1' },
      { label: '现场反馈', points: [response], pointSources: [1], topicId: 't2' },
    ],
    sources: { [subject]: [0, 1], 现场反馈: [1] },
  }
}
function read(live) {
  const adapter = createShadow(live.id)
  adapter.sync(live.records)
  const p = projectStage(stageView(live), adapter, { editorProjection: legacyProjection })
  const items = p.graph.branches.flatMap(b => b.groups.flatMap(g => g.items.map(item => item.text)))
  return { p, items, exits: [p.graph, p.editor.fallback.outline, publicReport(live).outline, modelSource(live).outline] }
}

test('同一条定稿前面另有转述时，完整、独立、有同一名称来源的后句仍可回看', () => {
  const live = example(normal)
  const previous = structuredClone(live)
  const { items, p } = read(live)
  for (const text of [first, response, point]) assert.ok(items.includes(text), text)
  assert.deepEqual(p.fallback.sources[subject], [0, 1])
  assert.deepEqual(live, previous)
  for (const change of [{ withdrawn: true }, { private: true }, { speakerReview: 'short' }, { draft: true }]) {
    const copy = structuredClone(live)
    Object.assign(copy.records[1], change)
    for (const v of read(copy).exits) assert.ok(!JSON.stringify(v).includes(point))
  }
  for (const change of [{ speaker: '他人' }, { imported: true }, { private: true }, { text: '另一个话题。' }]) {
    const copy = structuredClone(live)
    Object.assign(copy.records[0], change)
    assert.ok(!read(copy).items.includes(point))
  }
})

test('不匹配的末句不占用旧题名、图片或其他要点的来源，讲者能定位复核', () => {
  for (const sentence of [
    '不认为' + normal.replace('而且', ''),
    '可能' + normal.replace('而且', ''),
    normal.replace('展板。', '展板吗？'),
    normal.replace('绘制', '拆掉'),
    '有人说。' + normal,
    '另有发言补充了前面的建议。' + normal,
    normal + '这句话不对。',
  ]) {
    const live = example(sentence)
    live.photos = { [subject]: { src: 'old-asset-marker' } }
    live.title = point
    const { items, exits, p } = read(live)
    assert.ok(items.includes(first) && items.includes(response), sentence)
    assert.deepEqual(p.fallback.sources[subject], [0])
    for (const v of exits) {
      assert.ok(!JSON.stringify(v).includes(point), sentence)
      assert.ok(!JSON.stringify(v).includes('old-asset-marker'))
    }
    assert.notEqual(p.fallback.title, point)
    const notes = presenterSourceNotes(live.records, p.editor.pendingClaims)
    assert.match(notes.get(live.records[1]).reason, /提纲/)
  }
})
