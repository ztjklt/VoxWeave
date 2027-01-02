import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { paintPerformance } from '../src/motion/painting.js'
import { report, frozen } from './fixtures/motion-audit29.js'
import { directSpeech } from '../src/motion/director.js'
import { directWorkflow } from '../src/motion/workflow.js'
import { stagePerformances, previewIntent } from '../src/motion/score.js'
import { livingDetail, pictureFor, illustrateRows } from '../src/motion/album.js'
import { layoutField } from '../src/fieldLayout.js'
import { accentByVoice } from '../src/motion/cadence.js'
import { voiceLines, voiceBeats, voiceMotionChange } from '../src/fieldVoice.js'
import { fieldIllustrations } from '../src/fieldIllustrations.js'
import { motionPoint } from '../src/motionScore.js'

const entries = (...lines) =>
  lines.map((line, id) => ({
    id: 'e' + id,
    role: 'claim',
    ...(typeof line === 'string' ? { text: line } : line),
  }))
const direct = (...lines) => directSpeech(entries(...lines))
function project(...lines) {
  const items = entries(...lines)
  const graph = {
    theme: 'ink',
    sceneMode: 'talk',
    narrated: true,
    engineVersion: 2,
    activeId: items.at(-1).id,
    branches: [{ id: 'b', label: '片段 1', groups: [{ id: 'g', label: '', items }] }],
  }
  stagePerformances(graph)
  return graph
}
const onStage = (graph) => graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items))
const live = (text) => livingDetail({ serial: 3, text }, { serial: 3, text })
const picture = (text) => live(text)?.picture

test('29 合成回归，六组各二十句，三题逐句，十组各五对，三遍几何、转写与模拟回复', (t) => {
  frozen()
  const result = report()
  t.diagnostic(JSON.stringify(result))
  const { map, stories, variants, proposals, runs } = result
  assert.deepEqual(result.vocabularyErrors, [])
  for (const channel of ['album', 'live', 'full']) assert.deepEqual(map[channel].errors, [], channel)
  assert.deepEqual(map.wrongAction, [])
  assert.deepEqual(map.compactFallback, [])
  assert.deepEqual(map.ornamental, [])
  assert.equal(map.compact.blankInsert + map.compact.linkInsert + map.compact.wrong, 0)
  assert.ok(map.compact.correct / 60 >= 0.95)
  for (const section of Object.values(result.upstream)) {
    assert.equal(section.turns.expected, 9)
    assert.equal(section.turns.falseMoves, 0)
    assert.deepEqual(section.falsePreviews, [])
  }
  assert.deepEqual(runs, { shown: 12, blank: 12, repeated: 0, errors: [] })
  for (const story of Object.values(stories))
    for (const route of Object.values(story)) {
      assert.equal(route.expected, 9)
      assert.deepEqual(route.errors, [])
    }
  for (const [type, failures] of Object.entries(variants)) assert.deepEqual(failures, [], type)
  for (const [got, want] of proposals) assert.equal(got, want)
})

test('被引用、待定和否定的动作不能从简短标签、建议图或强调词绕过', () => {
  for (const [detail, text, word, image] of [
    ['负责人说打开网盘只是演练指令', '打开网盘', '网盘', 'cloud'],
    ['“播放这段电影”是台词', '播放这段电影', '电影', 'cinema'],
    ['刚才没有实际安装客户端', '安装客户端', '客户端', 'engine'],
    ['假使检查无误，再打印账单', '打印账单', '账单', 'ledger'],
    ['那份报告只是转述，尚待核实', '那份报告', '报告', 'book'],
    ['不要再放那张照片', '照片', '照片', 'camera'],
  ]) {
    const rows = entries(text),
      shots = []
    illustrateRows(rows, entries(detail), shots, new Map(), new Map([['e0', { word, picture: image }]]))
    assert.deepEqual(shots, [], detail)
    const shot = onStage(project({ text, detail }))[0].performance
    assert.ok(!shot || shot.picture === 'verse', detail)
  }
  for (const text of ['有人说付款64元', '引文写着“总价38元”', '“收据52元”只是例句']) {
    const shot = motionPoint({ kind: 'note', label: text, panel: true }, { label: '摘录' })
    assert.equal(shot.featured, null)
    assert.equal(shot.parts.join(''), text)
    assert.equal(shot.anchor, -1)
  }
})

test('实物标题不提供操作依据，命名作品仍能执行外层的真实操作', () => {
  assert.deepEqual(direct('播放《小票上的故事》这段影片'), [])
  assert.equal(directWorkflow(entries('播放《小票上的故事》这段影片'))[0]?.kind, 'media')
  assert.equal(directWorkflow(entries('打开“编辑插件”表格'))[0]?.kind, 'document')
  assert.equal(pictureFor('我在书店买了《湖畔回信》')?.picture, 'book')
  assert.equal(pictureFor('《湖畔回信》'), undefined)
  assert.equal(pictureFor('他在码头检查相机')?.word, '相机')
})

test('稳定后的新肯定对象可入画，裁短、条件、未授权和双重否定不能借转折逃逸', () => {
  assert.equal(picture('这不是胶片，而是邮票'), 'mail')
  assert.equal(picture('我们没去山村，只在书店读书'), 'book')
  for (const text of [
    '假如不是山村，而是湖面',
    '没有获得授权，只在花园拍照',
    '不是湖边，而是还没去过的花园',
    '没去花园，是因为不想拍照',
    '并非听说的星球，而是照片',
    '不是邮箱，而是手机吗？',
    '这段不上屏。不是照片，而是山谷',
  ])
    assert.equal(picture(text), undefined, text)
  const cut = { text: '这不是胶片，而是邮票', clipped: true, continued: true, serial: 3, final: false }
  assert.equal(livingDetail(cut, cut), undefined)
  const old = { serial: 3, text: '这里看到一条河流' }
  assert.equal(livingDetail(old, { ...old, text: '我并未看到河流' }, live(old.text), 10), undefined)
})

test('插话只承接明确部件。新物、含混回指和非公开行均不能把动作转给旧物', () => {
  for (const pause of [
    { text: '我把它合上', private: true },
    { text: '这句取消', withdrawn: true },
    { text: '试图继续', final: false },
    '不要再公开',
    '转去说另一件事',
  ]) {
    assert.equal(direct('这是购物小票', pause, '第一笔37元').length, 1)
  }
  for (const line of ['回到家里', '核对住址', '查找文档', '查询天气预报'])
    assert.equal(direct('先看这张发票', line).length, 1, line)
  for (const line of ['翻开这本手册', '背景音乐变轻了', '放大浏览器窗口'])
    assert.equal(direct('这是一幅版画', line).length, 1, line)
  const shown = direct('这是海报', '第一层底色', '第二层线稿', '把线稿改成水印')
  assert.deepEqual(
    shown.at(-1).items.map((x) => x.value),
    ['底色', '水印'],
  )
  assert.equal(shown.at(-1).action, 'revise')
  assert.equal(direct('这张发票', '第一笔', '插一句，稍等一下', '40元').length, 2)
})

test('否认、转述或多个目标不改原行，金额明确更正保留原单位与主体', () => {
  const start = ['这张小票', '第一笔11元', '第二笔26元']
  for (const text of [
    '朋友说第一笔改到19元',
    '他说过把第一笔改成36元',
    '你别改第一笔为31元',
    '不是要把第一笔改成9元',
    '把第一笔和第二笔改为5元',
    '第一笔改为41元还是31元',
    '第一笔改成8元，这个数没有核实',
    '我刚才只是假设第一笔改为42元',
  ]) {
    assert.equal(direct(...start, text).length, 3, text)
  }
  const shot = direct(...start, '第二笔不是26元，是27元').at(-1)
  assert.equal(shot.owner, 'e0')
  assert.deepEqual(
    shot.items.map((x) => [x.value, x.unit]),
    [
      ['11', '元'],
      ['27', '元'],
    ],
  )
})

test('简洁和详细都保留图和原句，进入工具操作后仍按原身份工作', () => {
  const text = '我装好了一个绘图插件'
  const graph = project(text)
  for (const simpleMotion of [true, false]) {
    const point = layoutField(graph, { simpleMotion }).byId.get('e0')
    assert.equal(point.performance?.picture, 'module')
    assert.equal(point.label, text)
  }
  const [first, next] = onStage(project(text, '我在这个插件里导入素材'))
  assert.equal(first.performance.owner, 'e0')
  assert.equal(first.performance.action, 'expand')
  assert.equal(next.actorId, 'e0')
  for (const text of ['只是引用“核对明细”', '请勿翻到背面', '计划稍后打开', '如果要预览视频', '别再搜索'])
    for (const kind of ['receipt', 'print', 'software', 'media'])
      assert.equal(previewIntent(kind, text, text + '。'), '')
  assert.equal(previewIntent('receipt', '核对明细', '核对明细中'), 'inspect')
  assert.equal(previewIntent('receipt', '核对软件版本', '核对软件版本号'), '')
})

test('预览去重看当前公开动作，重复后仍能接续，标题不同和同句的独立短标签不合并', () => {
  assert.equal(previewIntent('print', '第二层', '第二层是线稿。', '第二层是线稿'), '')
  assert.equal(previewIntent('print', '第二层', '第二层是线稿', '第二层是文字'), 'expand')
  assert.equal(previewIntent('print', '把各层', '把各层合起来'), '')
  const [origin, skipped, control] = onStage(project('打开绘图软件', '打开绘图软件。', '把它放大'))
  assert.equal(origin.performance.action, 'inspect')
  assert.equal(control.actorId, 'e0')
  assert.equal(skipped.performance, undefined)
  assert.equal(onStage(project('播放《风声》视频', '播放《海风》视频'))[1].performance?.id, 'e1')
  const detail = '我来到花园，朋友翻开书籍'
  const nodes = onStage(project({ text: '我来到花园', detail }, { text: '朋友翻开书籍', detail }))
  assert.deepEqual(
    nodes.map((p) => p.performance?.picture),
    ['garden', 'book'],
  )
  for (const detail of ['如果批准，播放视频', '一旦通过，播放视频', '计划明天播放视频']) {
    const shot = onStage(project({ text: '播放视频', detail }))[0].performance
    assert.equal(shot, undefined, detail)
  }
})

test('临时字幕的原话始终保留，引用不能独立强调金额，否定不能只强调对象', () => {
  const cue = (text) => {
    const change = voiceMotionChange(null, { text, serial: 3 })
    const words = accentByVoice(voiceLines(text, 30, 2, change), change, 1, true)
    const row = voiceBeats(words, change, false).flat()
    assert.equal(row.map((v) => v.glyph).join(''), text)
    return row
      .filter((v) => v.emphasis)
      .map((v) => v.glyph)
      .join('')
  }
  for (const text of ['她说第一笔改为97元', '读到“核对账目”', '原话是合计六元', '别把第三层改成标题'])
    assert.equal(cue(text), '', text)
  assert.equal(cue('并未购买零食'), '并未')
  assert.equal(cue('这张发票合计23元'), '23元')
  assert.equal(cue('第一笔不是22元，而是23元'), '23元')
})

test('改口必须有被肯定的新内容，换题后不能沿用上一张印件', () => {
  const bill = ['我手里是发票', '第一笔12元']
  assert.equal(direct(...bill, '第一笔不是12元，是按次计费').length, 2)
  assert.equal(direct(...bill, '不是要把第一笔改成17元，而是核对单价').length, 2)
  const art = ['印这张海报', '第一层底图']
  assert.equal(direct(...art, '第一层不是底图，是色块').at(-1).items[0].value, '色块')
  assert.equal(direct(...art, '开始播放视频', '第二层线稿').length, 2)
  assert.equal(direct(...art, '各位跟我动手试一下', '第二层线稿').at(-1).id, 'e3')
  assert.equal(direct(...art, '各位一起看视频', '第二层线稿').length, 2)
  const speech = direct('我的看法是轮休', '我的看法不是轮休，是缩短班次')
  assert.equal(speech.at(-1).label, '缩短班次')
  assert.equal(speech.at(-1).owner, 'e0')
})

test('简洁的文本布局不把被否认或引述的文句降级为实物贴图，不改变作者的原图与行宽', () => {
  const parent = { label: '片段 1' }
  const point = {
    id: 'p',
    kind: 'note',
    panel: true,
    w: 560,
    role: 'claim',
    label: '付款四十元',
    detail: '引述“付款四十元”',
  }
  const shot = motionPoint(point, parent)
  assert.equal(shot.featured, null)
  assert.equal(shot.node.label, point.label)
  assert.equal(shot.node.w, point.w)
  assert.equal(point.panel, true)
  assert.equal(fieldIllustrations([shot.node]).size, 0)
  const image = { ...point, image: 'user' }
  assert.equal(motionPoint(image, parent).node, image)
  const actual = { ...point, detail: '' }
  assert.equal(fieldIllustrations([motionPoint(actual, parent).node]).get('p').kind, 'receipt')
  assert.equal(direct('当时我正在核对这张发票').length, 1)
  assert.equal(direct('正在核对这张发票合计31元').length, 0)
})

test('详细演讲的纯引言和问句不另起动景，仍能完整读到原句', () => {
  const g = createCanvas(800, 424).getContext('2d')
  const lines = []
  const fill = g.fillText.bind(g)
  g.fillText = (s, ...args) => {
    lines.push(s)
    fill(s, ...args)
  }
  for (const text of ['他说“寄一封信”', '大家拿到了通知吗？']) {
    const shot = layoutField(project(text), { simpleMotion: false }).byId.get('e0').performance
    assert.equal(shot.phrase, text)
    const draw = (age) => {
      lines.length = 0
      paintPerformance(g, shot, { age, time: age, level: age / 5, landscape: true })
      assert.ok(lines.join('').includes(text))
      return Buffer.from(g.getImageData(0, 0, 800, 424).data)
    }
    assert.ok(draw(0.1).equals(draw(4)))
  }
})
