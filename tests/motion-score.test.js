import test from 'node:test'
import assert from 'node:assert/strict'
import { motionFocus } from '../src/motionScore.js'
import { excerptHeading, publicMap } from '../src/publicMap.js'
import { projectStage } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'
import { createShadow } from '../src/engine/adapters.js'
function shot(label, detail, props = {}) {
  const parent = { id: 'v2', label: '片段 2', kind: 'core' }
  const note = { id: 'v3', owner: 'v2', kind: 'note', label, panel: true, detail, ...props }
  const nodes = [parent, note]
  return motionFocus({ nodes, activeId: 'v3', byId: new Map(nodes.map((n) => [n.id, n])) })
}
test('close-up never rounds or computes a total; amounts require explicit speech', () => {
  assert.equal(shot('我的账单有一笔26.35元的交易').featured, '26.35元')
  for (const label of [
    '有50块砖',
    '合计大约23元',
    '不是23元',
    '价格23元左右',
    '支付23元还是25元？',
    '报销-120元',
    '付款30元、餐费50元',
    '汇报99美元',
    '一共有13个元素',
    '未确认价格33元',
  ]) {
    const scene = shot(label)
    assert.ok(!scene.featured, label)
    assert.equal(scene.parts.join(''), label)
  }
  const pair = shot('第一笔30元', '第一笔30元，第二笔15元。')
  assert.equal(pair.text, '第一笔30元，第二笔15元。')
  assert.ok(!pair.featured)
  assert.equal(shot('支付12元', '如果支付12元就能买到。').featured, null)
})
test('no secondary scene for a chart, unrelated formula, or resource', () => {
  for (const feature of ['formula', 'mark', 'variable', 'hasNotes'])
    assert.equal(shot('保持原图', '', { [feature]: {} }), null)
})
test('private earlier rows cannot renumber later public branches', () => {
  const records = ['喝一杯咖啡', '今天会场开门'].map((text, i) => ({
    recorded: true,
    text,
    speaker: '人员' + i,
  }))
  const outline = records.map((r, i) => ({
    topicId: 't' + (i + 5),
    label: r.speaker + '·' + (i + 1),
    from: r.speaker,
    points: [r.text],
    pointSources: [i],
  }))
  const live = {
    id: 'test',
    title: '现场',
    writer: 'excerpt',
    speech: 'whisper',
    outline,
    sources: { [outline[0].label]: [0], [outline[1].label]: [1] },
    records,
    photos: {},
  }
  const shadow = createShadow(live.id, () => 0)
  shadow.sync(records)
  const first = projectStage(stageView(live), shadow)
  assert.ok(first.graph.narrated)
  const later = { ...live, records: [{ ...records[0], private: true }, records[1]] }
  shadow.sync(later.records)
  const next = projectStage(stageView(later), shadow, { hidden: true }, first)
  assert.deepEqual(
    next.graph.branches.map((b) => b.label),
    ['片段 6'],
  )
  assert.equal(next.graph.branches[0].id, first.graph.branches.at(-1).id)
  assert.equal(publicMap({ ...later, outline: [outline[1]] }, true).outline[0].label, '片段 6')
  assert.equal(excerptHeading({ topicId: 'someone' }, 1), '片段 2')
  assert.doesNotMatch(JSON.stringify(next.graph), /咖啡|人员/)
})

test('标题与原话有差异时保留限定，不把区间端点放成独立金额', () => {
  for (const [label, detail] of [
    ['会员价格100至300元'],
    ['价格100元 到 300元'],
    ['价格40块钱或是60块钱'],
    ['收费40元', '按次数收费，预计花四十元。'],
    ['费用12元', '费用12元？'],
    ['价格26元', '口误，价格26元。'],
  ]) {
    const scene = shot(label, detail)
    assert.equal(scene.featured, null)
    assert.deepEqual(scene.amounts, [])
    assert.doesNotMatch(scene.parts[scene.anchor] || '', /\d/)
  }
})

test('命名节点仅取同句可见引导语，原文与标题保留，不改写其他组合节点', () => {
  const parent = { id: 'name', label: '海风计划', kind: 'core' }
  const note = {
    id: 'name1',
    owner: 'name',
    label: '叫海风计划',
    detail: '我给它取了个名字，叫海风计划。',
    composition: 'single',
    panel: true,
    kind: 'note',
  }
  const present = (n) =>
    motionFocus({
      activeId: n.id,
      byId: new Map([
        [parent.id, parent],
        [n.id, n],
      ]),
    })
  const view = present(note)
  assert.equal(view.text, '我给它取了个名字')
  assert.equal(view.parent.label, '海风计划')
  assert.equal(view.node.detail, '我给它取了个名字，叫海风计划。')
  assert.equal(present({ ...note, detail: '难道我们要叫海风计划？' }), null)
  assert.equal(present({ ...note, composition: 'compare' }), null)
})

import { objectArt } from '../src/fieldIllustrations.js'
test('界面、资料与字幕动画需要明确的公开对象，不从私有或否定的描述中取材', () => {
  const kind = (label) => objectArt({ label, panel: true })?.kind
  assert.equal(kind('我打开了聊天窗口'), 'dialogue')
  assert.equal(kind('导入字幕文件'), 'captions')
  assert.equal(kind('将内容保存到云盘'), 'workspace')
  for (const s of ['不会制作字幕', '没有聊天窗口', '另一个普通的例子', '今晚大家一起聊天'])
    assert.equal(kind(s), undefined)
})
test('明确转折分拍保留原话，只重读后半句', () => {
  const text = '我原本以为是灯坏了。没想到，其实是电源出了问题'
  const result = shot(text)
  assert.ok(result.turn > 0)
  assert.equal(result.parts.slice(0, result.turn).join(''), '我原本以为是灯坏了。')
  assert.ok(result.anchor >= result.turn)
  assert.equal(result.parts.join(''), text)
  assert.equal(shot('只是回顾了上次会议。今天继续。').turn, -1)
})
