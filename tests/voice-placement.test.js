import assert from 'node:assert/strict'
import test from 'node:test'
import { voiceLines, voiceOverlap, voicePosition } from '../src/fieldVoice.js'
import { bookOpening } from '../src/fieldIllustrations.js'

function camera(overrides = {}) {
  const nodes = [
    { x: -230, y: 0, w: 260, h: 110, id: 'a' },
    { x: 230, y: 0, w: 260, h: 110, id: 'b' },
  ]
  return {
    width: 1280,
    height: 540,
    captionHeight: 82,
    view: { x: 0, y: 0 },
    settled: true,
    scale: 1,
    world: { nodes, wires: [], activeId: 'b' },
    ...overrides,
  }
}

test('底部有空间时仍优先贴近当前节点，临时回访不改动正式焦点', () => {
  for (const scale of [0.55, 1, 1.35]) {
    const info = camera({ scale })
    const b = voicePosition(info)
    const a = voicePosition({ ...info, focusId: 'a' })
    assert.equal(b.side, 'below')
    assert.equal(a.side, 'below')
    assert.ok(!a.docked && !b.docked)
    assert.ok(Math.abs(b.x - a.x - 460 * scale) < 0.001)
    assert.equal(info.world.activeId, 'b')
    assert.ok(!voiceOverlap(info, a))
    assert.ok(!voiceOverlap(info, b))
    assert.ok(a.font >= 16 && a.lines === 2)
  }
})

test('未标注的路径、带标签的关系线和悬浮窗都能让字幕换边', () => {
  const info = camera()
  const original = voicePosition(info)
  info.world.wires = [
    {
      points: [
        { x: 230, y: 55 },
        { x: 230, y: 250 },
      ],
    },
  ]
  assert.notEqual(voicePosition(info).side, 'below')
  info.world.wires = [{ caption: { x: 230, y: 100, w: 58, h: 33 } }]
  assert.notEqual(voicePosition(info).side, 'below')
  info.world.wires = []
  assert.notEqual(voicePosition(info, [original]).side, 'below')
})

test('场景按屏幕上的提纲排字，避开插画和其他面板', () => {
  const bounds = { x: 362, y: 250, w: 568, h: 162 }
  const info = camera({
    scene: { reading: { bounds }, gutter: { x: 1000, y: 270, w: 535, h: 540 } },
  })
  const line = voicePosition(info)
  assert.equal(line.x - line.w / 2, bounds.x - bounds.w / 2)
  assert.ok(line.y - line.h / 2 > bounds.y + bounds.h / 2)
  assert.ok(!voiceOverlap(info, line))
  const parked = voicePosition(info, [{ x: 640, y: 270, w: 1280, h: 540 }])
  assert.ok(parked.docked && !voiceOverlap(info, parked))
})

test('转场、手动移动和总览保留安全行，落稳后回到原位', () => {
  const info = camera()
  for (const state of [
    { settled: false },
    { covered: true },
    { mode: { fit: true } },
    { mode: { x: 1, y: 2, k: 1 } },
    { mode: { anchor: { primaryId: 'a' } } },
  ]) {
    const b = voicePosition({ ...info, ...state })
    assert.ok(b.docked && !voiceOverlap(info, b))
    assert.equal(b.lines, 2)
  }
  assert.equal(voicePosition(info).side, 'below')
})

test('开场首字已有位置，窄投影可读，书页不挤占自带封面或长标题', () => {
  const title = { opening: true, id: 'root', label: '春日书展', x: 0, y: 0, w: 940, h: 234 }
  assert.ok(bookOpening(title))
  assert.ok(!bookOpening({ ...title, image: 'cover' }))
  assert.ok(!bookOpening({ ...title, label: '今年最值得关注的春日书展' }))
  assert.ok(!bookOpening({ ...title, label: '月牙湾湿地' }))
  for (const width of [320, 390, 1024, 1440, 1920]) {
    const info = camera({ width, scale: width / 1200, world: { nodes: [title], wires: [] } })
    const box = voicePosition(info)
    assert.ok(box.opening && box.font >= 16 && !voiceOverlap(info, box))
    assert.equal(box.x, width / 2)
  }
})

test('否定词和状态同一行强调，改口后强调最终数值与单位', () => {
  for (const phrase of ['并非取消', '没有取消', '暂不拆迁', '还没确定', '未能通过']) {
    const cue = voiceLines('刚收到通知，' + phrase + '。', 9)
    assert.equal(cue.accent.word, phrase)
  }
  assert.equal(voiceLines('可用座位只有 260 个。', 10).accent.word, '260 个')
})
