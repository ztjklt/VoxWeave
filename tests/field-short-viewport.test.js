import test from 'node:test'
import assert from 'node:assert/strict'
import { enclose, layoutField } from '../src/fieldLayout.js'
import { continuousScale } from '../src/continuousCanvas.js'
import { fieldFocus, frameView, insideFrame, narrationView, resolveFieldView } from '../src/fieldCamera.js'

function board(texts, label = '片段 1') {
  const items = texts.map((text, i) => ({ id: 'p' + i, role: 'claim', ...(typeof text === 'string' ? { text } : text) }))
  return layoutField({
    engineVersion: 2, sceneMode: 'talk', theme: 'ink', narrated: true, revision: 1,
    activeId: items.at(-1).id, links: [], branches: [{ id: 'topic', label, groups: [{ label: '', items }] }],
  }, { simpleMotion: true })
}
const poster = { text: '请看展厅疏散示意图。', image: 'data:image/png;base64,QQ==', poster: true }
const long = [
  '我把桌上的玻璃杯端起来递给门口刚到的小朋友，然后又拿了一只干净的杯子。',
  '我把写满笔记的书翻到了最后一页，仔细对照墙上的日历检查每一条日期。',
]
const pixels = (n, view, w, h) => n.font * continuousScale(view, w, h)

test('资料之后的长句在矮屏和宽矮屏保留整卡与能同框的父节点，原图取景不变', () => {
  const world = board([poster, ...long])
  const current = world.byId.get('p2')
  const original = world.byId.get('p0')
  assert.ok(original.poster)
  for (const w of [872, 1840]) {
    const h = 357 // Camera area after reserving the caption lane.
    const view = resolveFieldView(world, null, w, h)
    assert.ok(insideFrame(current, view, w, h))
    assert.ok(pixels(current, view, w, h) >= 16 - 1e-8, String(pixels(current, view, w, h)))
    assert.ok(insideFrame(world.byId.get('topic'), view, w, h))
    const fitted = narrationView(world, w, h, view, 'p1', 25)
    assert.ok(insideFrame(current, fitted, w, h))
    assert.ok(25 * continuousScale(fitted, w, h) >= 16 - 1e-8)
    assert.ok(fitted.k <= 2.12)
    assert.deepEqual(narrationView({ ...world, activeId: original.id }, w, h), fieldFocus(world, original.id, w, h, true))
  }
})

test('较大字号横跨窄屏，不为保留侧边标题缩小当前句；保留前句和手动全图', () => {
  const world = board(['落叶飘进水里。', '石桥露出了桥洞。', '候鸟沿河向南飞。'])
  const before = structuredClone(world.nodes)
  const w = 390, h = 650
  const view = narrationView(world, w, h, null, 'p1')
  const current = world.byId.get('p2')
  assert.ok(insideFrame(current, view, w, h) && insideFrame(world.byId.get('p1'), view, w, h))
  assert.ok(pixels(current, view, w, h) >= 16 - 1e-8, String(pixels(current, view, w, h)))
  // A larger hand-lettered phrase already fits with the heading.
  const larger = narrationView(world, w, h, null, 'p1', 44)
  assert.ok(44 * continuousScale(larger, w, h) >= 16)
  assert.ok(insideFrame(world.byId.get('topic'), larger, w, h) && insideFrame(current, larger, w, h))
  const manual = { x: 1, y: 2, k: 0.7 }
  assert.deepEqual(resolveFieldView(world, manual, w, h), manual)
  assert.deepEqual(resolveFieldView(world, { fit: true }, w, h), frameView(world.extent, w, h, 1, Infinity))
  assert.deepEqual(world.nodes, before)
})

test('插画与文字保持同一坐标，低矮窗口不牺牲当前卡来收远处的标题', () => {
  const world = board([
    '傍晚队员们回到码头。', '有人把桨靠在船边晾干。', '长桌上摆好了干毛巾。',
    '守夜人沿着防波堤向东走去。', '最后一批救生衣也已经归还。',
    '我们把沾着水汽的碗摊开晾干，第二天再按大小收进柜子。',
  ], '码头值班')
  const current = world.byId.get(world.activeId)
  assert.ok(current.penKey)
  for (const [w, h] of [[872, 525], [1840, 525], [1440, 783], [3840, 1920]]) {
    const view = narrationView(world, w, h)
    assert.ok(insideFrame(current, view, w, h))
    const target = Math.min(w / 52, h / 30, 32 * Math.max(1, Math.min(w / 1920, h / 1080)))
    assert.ok(pixels(current, view, w, h) >= target - 1e-8, String(pixels(current, view, w, h)))
    assert.deepEqual(narrationView(world, w, h, view), view)
  }
})

test('当前句原来可读时不借用边距拉远镜头；旧的小字取景也不能跨过下限', () => {
  const world = board([
    '社区食堂换了一口浅锅，周末准备再试一次。',
    '开门前我们沿着玻璃窗摆了两排椅子，中间给轮椅留出了一条通道。',
    '晚饭过后，孩子们拿着画好的菜单去门口招呼街坊。',
  ])
  const w = 872, h = 370
  const current = world.byId.get('p2')
  const pair = frameView(enclose([world.byId.get('topic'), current]), w, h, 0.86, 2.12)
  assert.ok(pixels(current, pair, w, h) > 16)
  assert.deepEqual(narrationView(world, w, h), pair)
  const next = board([poster, ...long])
  const view = narrationView(next, w, 357)
  const old = { ...view, k: view.k * 0.98 }
  assert.deepEqual(narrationView(next, w, 357, old), view)
  const tiny = narrationView(next, w, 260, null, 'p1', 25)
  assert.ok(insideFrame(next.byId.get('p2'), tiny, w, 260))
  assert.equal(tiny.k, 2.12)
})
