import test from 'node:test'
import assert from 'node:assert/strict'
import { directWorkflow } from '../src/motion/workflow.js'

const rows = (...lines) =>
  lines.map((line, id) => ({ id, ...(typeof line === 'string' ? { text: line } : line) }))
const run = (...lines) => directWorkflow(rows(...lines))

test('复合名称按实物归类，不给跨对象句子强加关系', () => {
  const subjects = [
    ['打开软件界面', 'software', '软件界面'],
    ['我安装了一个浏览器插件', 'software', '浏览器插件'],
    ['我们部署了一个模型工具', 'software', '模型工具'],
    ['我写了一个程序', 'software', '程序'],
    ['运行手机应用', 'software', '手机应用'],
    ['打开视频剪辑软件', 'software', '视频剪辑软件'],
    ['这是一份评估报告', 'document', '评估报告'],
    ['我们发布了教学资料', 'document', '教学资料'],
    ['我填写了报名表格', 'document', '报名表格'],
    ['播放了一段采访录音', 'media', '采访录音'],
    ['这部电影很长', 'media', '电影'],
    ['我分离了音轨', 'media', '音轨'],
    ['我们添加了字幕', 'media', '字幕'],
    ['我播放了一段视频剪辑', 'media', '视频剪辑'],
  ]
  const input = rows(...subjects.map(([line]) => line))
  const shots = directWorkflow(input)
  assert.deepEqual(
    shots.map((s) => [s.kind, s.label]),
    subjects.map(([, kind, label]) => [kind, label]),
  )
  for (const shot of shots) {
    assert.equal(shot.id, shot.owner)
    assert.equal(shot.action, 'introduce')
    assert.ok(input[shot.id].text.includes(shot.accent))
    assert.ok(input[shot.id].text.includes(shot.label))
    assert.deepEqual(shot.items, [])
  }
  assert.equal(shots[1].accent, '安装')
  for (const line of [
    '我对比了录音和视频',
    '插件打开了表格',
    '播放电影并发布研究报告',
    '我写了两份报告和一本手册',
  ])
    assert.deepEqual(run(line), [], line)
})

test('只凭明确指代续接，新主体开组，明确回访沿用唯一的旧主体', () => {
  const input = rows(
    '这是我的年度报告',
    '我修改了这份报告',
    '我在其中添加一节',
    '我打开了一张销售表格',
    '我对照这张表格',
    '接着我播放了一段视频',
    '我暂停了这段视频',
    '把它保存到本地',
    '回到刚才的报告',
  )
  const shots = directWorkflow(input)
  assert.deepEqual(
    shots.map((s) => s.owner),
    [0, 0, 0, 3, 3, 5, 5, 5, 0],
  )
  assert.deepEqual(
    shots.map((s) => s.action),
    ['introduce', 'revise', 'expand', 'introduce', 'compare', 'introduce', 'inspect', 'focus', 'return'],
  )
  for (let n = 0; n <= input.length; n++)
    assert.deepEqual(directWorkflow(input.slice(0, n)), shots.slice(0, n))
  assert.deepEqual(
    run('第一段视频', '我打开了另一段视频', '回到刚才的视频').map((s) => s.owner),
    [0, 1],
  )
  assert.deepEqual(
    run('播放视频', '放大', '把它保存到本地').map((s) => s.id),
    [0],
  )
})

test('拒绝非公开行且断开跨行指代', () => {
  for (const flag of [
    { private: true },
    { withdrawn: true },
    { draft: true },
    { partial: true },
    { final: false },
    { speakerReview: true },
    { provisional: true },
  ]) {
    const input = rows('展示一份季度报告', { text: '播放视频', ...flag }, '把它放大', '回到刚才的报告')
    assert.deepEqual(directWorkflow(input), directWorkflow(input.slice(0, 1)))
  }
})

test('不把疑问、建议、否定、假设、预告和同形词变成已发生的操作', () => {
  for (const line of [
    '我建议打开这个插件。',
    '如果把视频放大就好了。',
    '能否打开应用。',
    '你播放了录音吗？后面再说。',
    '你要不要安装软件。',
    '也许会写一份报告。',
    '我没有录音。',
    '不要放视频。',
    '请保密这份报告。',
    '我想要做一段剪辑。',
    '希望你提交资料。',
    '表格暂不公开',
    '这段电影片段还没核实。',
    '应该切到软件界面。',
    '应用到实际工作。',
    '程序员在电影院门口。',
    '他正在走审批程序。',
    '报告一下天气。',
    '这是视频会议。',
    '资料。',
    '录音笔。',
  ])
    assert.deepEqual(run(line), [], line)
})
