import { syntheticMobile } from './fixtures/privacy.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { correctionPatch, correctionUndo, retainPointSources } from '../src/corrections.js'
import { outlineCorrection, correctionTarget } from '../src/outlineCorrection.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'

function meeting(raw, points, extra = {}) {
  const rows = [raw].flat()
  return {
    id: 'correction',
    title: '说明会',
    writer: 'deepseek',
    speech: 'aliyun',
    page: 0,
    theme: 'ink',
    autoArt: false,
    records: rows.map((text, i) => ({ speaker: '讲者', begin: 12 + i, recorded: true, text })),
    sources: { 计划: rows.map((_, i) => i) },
    outline: [{ topicId: 't1', label: '计划', points }],
    ...extra,
  }
}
const draft = (text, options = {}) => ({ index: 0, speaker: '讲者', text, ...options })
const items = ({ graph }) =>
  graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items.map((i) => [i.id, i.text])))
const project = (session, shadow, prior) => {
  shadow.sync(session.records)
  return projectStage(stageView(session), shadow, {}, prior)
}

test('校对原话后两专业同为120，只更新来源相符的原节点，保留可撤销的依据和镜头目标', () => {
  const before = meeting(['今年经济学专业计划招收120人。', '今年金融学专业计划招收120人。'], [], {
    outline: [
      { topicId: 't1', label: '经济学', points: ['计划招收120人'], pointSources: [0] },
      { topicId: 't2', label: '金融学', points: ['计划招收120人'], pointSources: [1] },
    ],
    sources: { 经济学: [0], 金融学: [1] },
    photos: { 经济学: null },
    aiReport: { stamp: 1 },
    pendingBatches: [[1]],
  })
  const shadow = createShadow(before.id)
  const first = project(before, shadow)
  const proposal = draft('今年经济学专业计划招收150人。')
  assert.equal(outlineCorrection(before, proposal).entries.length, 1)
  const after = { ...before, ...correctionPatch(before, proposal) }
  const next = project(after, shadow, first)
  const [[id], second] = items(first)
  assert.deepEqual(items(next), [[id, '计划招收150人'], second])
  assert.equal(correctionTarget(next.graph, next, shadow.rows[0], new Set(['计划招收150人'])), id)
  assert.equal(
    correctionTarget(next.graph, next, { ...shadow.rows[0], revision: 1 }, new Set(['计划招收150人'])),
    null,
  )
  assert.equal(after.needsReview, false)
  assert.equal(after.aiReport, undefined)
  assert.deepEqual(after.pendingBatches, [[1]])
  assert.deepEqual(after.outline[0].pointSources, [0])
  assert.equal(after.outline[1], before.outline[1])
  assert.equal(after.sources, before.sources)
  const restored = { ...after, ...correctionUndo(before) }
  assert.deepEqual(items(project(restored, shadow, next)), items(first))
  assert.equal(restored.aiReport, before.aiReport)
})

test('同一句相同数量按有上下文的原话区分，保留未改部分', () => {
  const data = meeting('甲班30人，乙班30人。', ['甲班30人', '乙班30人'])
  const edit = draft('甲班35人，乙班30人。')
  assert.deepEqual(
    outlineCorrection(data, edit).entries.map((e) => e.value),
    ['甲班35人'],
  )
  assert.deepEqual(correctionPatch(data, edit).outline[0].points, ['甲班35人', '乙班30人'])
})

test('来源有歧义时不猜测，手动核对后才联动，并重新校验隐私和重复', () => {
  const data = meeting('甲班30人，乙班30人。', ['30人', '乙班30人'])
  const edit = draft('甲班35人，乙班30人。')
  assert.equal(outlineCorrection(data, edit).review, true)
  assert.equal(correctionPatch(data, edit).needsReview, true)
  const apply = (value) => correctionPatch(data, { ...edit, checked: true, overrides: { '0-0': value } })
  assert.deepEqual(apply('甲班35人').outline[0].points, ['甲班35人', '乙班30人'])
  assert.throws(() => apply('私密数据'), /非公开/)
  assert.throws(() => apply('乙班30人'), /重复/)
  assert.throws(() => apply(' '), /填写/)
})

test('转述要点保留句式、空格、计量单位，支持中文数字、全角、比例和小数', () => {
  for (const [old, text, point, result] of [
    ['人数为一百二十人', '人数为一百五十人', '拟招 120 名学生', '拟招 150 名学生'],
    ['成本为１２.５元。', '成本为９.５元。', '单价 12.5 元', '单价 9.5 元'],
    ['增幅是12.5%。', '增幅是13.8%。', '同比 +12.5%', '同比 +13.8%'],
    ['预计有30人，预算30元', '预计有35人，预算30元', '30人参加，30元预算', '35人参加，30元预算'],
    ['本次在北馆展出。', '本次在东馆展出。', '北馆展出', '东馆展出'],
  ]) {
    const session = meeting(old, [point])
    assert.deepEqual(correctionPatch(session, draft(text)).outline[0].points, [result], point)
  }
})

test('同批次不同发言、手动编辑过的转述、数字的局部命中都不能靠相同数字自动改', () => {
  const edit = draft('今年拟招收150人。')
  for (const session of [
    meeting(['今年拟招收120人。', '隔壁招120人。'], ['学生120人']),
    meeting('今年拟招收120人。', ['学生120人'], { corrected: true }),
    meeting('今年拟招收120人。', ['20人']),
  ])
    assert.equal(outlineCorrection(session, edit)?.entries[0].value, null)
  const bound = meeting(['今年拟招收120人。', '隔壁招120人。'], [])
  bound.outline = [{ label: '计划', points: ['学生120人', '另招120人'], pointSources: [0, 1] }]
  assert.deepEqual(correctionPatch(bound, edit).outline[0].points, ['学生150人', '另招120人'])
})

test('手工整理时随要点保留准确来源，不把删除的来源转给新内容', () => {
  const old = [{ label: '计划', points: ['甲', '乙', '丙'], pointSources: [1, 3, 5] }]
  const [revised] = retainPointSources([{ label: '计划', points: ['丙', '丁', '甲'] }], old)
  assert.deepEqual(revised.pointSources, [5, null, 1])
})

test('原本有其他核对任务时不代为解除，私密、待核对、撤回、拆句及不公开的原话不联动', () => {
  const data = meeting('今年拟招收120人。', ['拟招收120人'], { needsReview: true })
  const edit = draft('今年拟招收150人。')
  assert.equal(correctionPatch(data, edit).needsReview, true)
  for (const flag of ['private', 'withdrawn', 'speakerReview', 'draft', 'partial']) {
    const s = { ...data, records: [{ ...data.records[0], [flag]: true }] }
    assert.equal(outlineCorrection(s, edit), null)
  }
  for (const text of [
    '收回，改为150人',
    '请保密，今年拟招收150人。',
    '口误，更正为150人',
    '联系方式' + syntheticMobile,
    '今年讲者拟招收150人。',
  ]) {
    assert.equal(outlineCorrection(data, draft(text)), null)
  }
  assert.equal(outlineCorrection(data, { ...edit, second: '补充' }), null)
})

test('数字标题同步改名，保留话题和图片位置，撤销恢复原键，不合并同名分支', () => {
  const old = '114分钟',
    next = '116分钟'
  const source = meeting('每天锻炼114分钟。', [], {
    outline: [{ topicId: 't1', label: old, points: ['每天锻炼114分钟'], pointSources: [0] }],
    sources: { [old]: [0] },
    photos: { [old]: { src: 'local', anchor: '每天锻炼114分钟' } },
  })
  const edit = draft('每天锻炼116分钟。')
  const plan = outlineCorrection(source, edit)
  assert.deepEqual(
    plan.entries.map((e) => e.value),
    [next, '每天锻炼116分钟'],
  )
  const patch = correctionPatch(source, edit)
  assert.deepEqual(patch.outline, [
    { topicId: 't1', label: next, points: ['每天锻炼116分钟'], pointSources: [0] },
  ])
  assert.deepEqual(patch.photos, { [next]: { src: 'local', anchor: '每天锻炼116分钟' } })
  assert.deepEqual(patch.sources, { [next]: [0] })
  assert.equal(correctionUndo(source).photos[old].anchor, '每天锻炼114分钟')
  const collision = { ...source, photos: { ...source.photos, [next]: null } }
  assert.ok(outlineCorrection(collision, edit).review)
  assert.throws(
    () => correctionPatch(collision, { ...edit, checked: true, overrides: { '0-heading': next } }),
    /重复/,
  )
})

test('未写入提纲的数字不移除已核实的原话要点', () => {
  const source = meeting('今年招收120人，报名地点在北馆。', ['报名地点在北馆'])
  const patch = correctionPatch(source, draft('今年招收150人，报名地点在北馆。'))
  assert.equal(patch.needsReview, false)
  assert.equal(patch.outline, source.outline)
})

test('已提炼的对照图直接更新旧柱和差值，改为私密后不再上屏', () => {
  const source = meeting('手机使用时间从120分钟降至114分钟。', ['手机时长从120分钟降至114分钟'])
  const shadow = createShadow(source.id)
  const first = project(source, shadow)
  const patch = correctionPatch(source, draft('手机使用时间从120分钟降至116分钟。'))
  const after = { ...source, ...patch }
  const second = project(after, shadow, first)
  const [[id]] = items(first)
  const visible = second.graph.branches
    .flatMap((b) => b.groups.flatMap((g) => g.items))
    .find((i) => i.id === id)
  assert.deepEqual(visible?.mark, { kind: 'pair', a: 120, b: 116, unit: '分钟' })
  assert.equal(visible.deltaLabel, '减少4分钟')
  assert.deepEqual(after.outline[0].points, ['手机时长从120分钟降至116分钟'])
  const hidden = { ...after, ...correctionPatch(after, draft('请保密，手机使用时间从120分钟降至117分钟。')) }
  const third = project(hidden, shadow, second)
  assert.doesNotMatch(JSON.stringify(third.graph), /手机使用时间|114分钟|116分钟|117分钟/)
})

test('校对后的引用保留英文词界，保留同一出处和邻句边界，撤销后回原名', () => {
  for (const [before, correction, point, expected] of [
    ['今天讲的工具名为。', '今天讲的工具名为 North Brook。', '今天讲的工具名为', '今天讲的工具名为 North Brook'],
    ['请试 WindSet。', '请试 Wind Set。', '请试 WindSet', '请试 Wind Set'],
    ['前文，请打开 Oak，后续。', '前文，请打开 Oak Leaf，后续。', '请打开 Oak', '请打开 Oak Leaf'],
    ['打开 Fine Tree。', '打开 New    Pine Tree。', '打开 Fine Tree', '打开 New Pine Tree'],
  ]) {
    const session = meeting(before, [point], { writer: 'excerpt' })
    const s = createShadow(session.id)
    const prior = project(session, s)
    const next = { ...session, ...correctionPatch(session, draft(correction)) }
    const current = project(next, s, prior)
    assert.equal(next.records[0].text, correction)
    assert.equal(next.outline[0].points[0], expected)
    assert.deepEqual(items(current).map(([, text]) => text), [expected])
    const restored = { ...next, ...correctionUndo(session) }
    assert.deepEqual(items(project(restored, s, current)).map(([, text]) => text), [point])
  }
})
