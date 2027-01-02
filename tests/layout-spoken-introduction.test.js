// Synthetic public excerpts only. Exercise the same per-packet projector
// and the actual paint entry point, without reading recordings or fixtures.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createCanvas } from '@napi-rs/canvas'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { stagePerformances } from '../src/motion/score.js'
import { mapTextPanel } from '../src/motionScore.js'
import { sketchablePlate } from '../src/motion/plateInk.js'
import { paintPerformance } from '../src/motion/painting.js'
import { plainVerse, verseInkDuration } from '../src/motion/spread.js'
import { blankDrawing } from '../src/pen/intent.js'
import { spreadDrawing } from '../src/pen/library.js'

const target = '温室里的种子开始发芽'
const source = '没有风，' + target + '。'
const item = graph => graph.branches[0].groups[0].items.at(-1)
const panel = (graph, simpleMotion = true, scenes = true) =>
  layoutField(stabilizeField(graph), { simpleMotion, scenes }).byId.get(graph.activeId)

function scored(text = target, detail = source, sceneMode = 'talk') {
  const graph = {
    engineVersion: 2, theme: 'ink', narrated: true, sceneMode, activeId: 'p', links: [],
    branches: [{ id: 'b', label: '片段 1', groups: [{ id: 'g', label: '', items: [
      { id: 'p', text, detail, role: 'claim' },
    ] }] }],
  }
  stagePerformances(graph)
  return graph
}

function checkType(graph, text, word) {
  const p = item(graph)
  assert.equal(p.text, text)
  assert.equal(p.performance?.kind, 'spread')
  assert.equal(p.performance.action, 'introduce')
  assert.equal(p.performance.accent, word)
  assert.equal(blankDrawing(p), true)
  const saved = structuredClone(graph)
  for (const compact of [true, false]) {
    const n = panel(graph, compact)
    const shot = mapTextPanel(n).performance
    assert.equal(n.label, text)
    assert.equal(n.paperBlank, true)
    assert.equal(n.paperQuiet, true)
    assert.ok(!n.penKey && !n.paired && !n.image && !n.artSlot)
    assert.equal(shot?.kind, 'spread')
    assert.equal(shot.action, 'introduce')
    assert.equal(shot.id, n.id)
    assert.equal(shot.owner, n.id)
    assert.equal(shot.phrase, text)
    assert.equal(shot.source, text)
    assert.equal(shot.accent, word)
    assert.equal(shot.variant, 'emphasis')
    assert.equal(shot.picture, 'verse')
    assert.equal(shot.layout === 'map', compact)
    assert.equal(plainVerse(shot), true)
    assert.ok(!shot.quotation && !shot.detail && !shot.writeMark)
    assert.ok(!sketchablePlate(shot) && !spreadDrawing(shot))
  }
  assert.deepEqual(graph, saved)
}

test('逐包转写的原词与归属在紧凑地图、整页和重开时一致，禁图仍生效', () => {
  const cases = [
    [source, target, '种子'],
    ['没有雪，工坊里的机器人举起了木板。', '工坊里的机器人举起了木板', '机器人'],
    ['我没坐过轮船，茶室里摆着一台放映机。', '茶室里摆着一台放映机', '放映机'],
    ['没有风，展馆的藏书已经上架。天色渐暗。', '展馆的藏书已经上架', '藏书'],
  ]
  for (const [i, [final, text, word]] of cases.entries()) {
    const stream = streamProjector(i % 2 ? 'whisper-speakers' : 'whisper')
    assert.equal(stream.advance({ time: 120, partial: final.slice(0, 3), replace: true }), undefined)
    const { graph } = stream.advance({ time: 930, at: 0, to: 0.9, final })
    checkType(graph, text, word)
    checkType(stream.opening(), text, word)
    assert.deepEqual(panel(JSON.parse(JSON.stringify(graph))).performance, panel(graph).performance)
  }
})

test('背景否定仅限独立分句，单字碰撞和普通名词不扩大否定范围', () => {
  for (const [lead, text, word] of [
    ['气温不高，岸边没有风，', '渔港里开来一艘帆船', '帆船'],
    ['灰尘还没有散去；', '桌上的硬盘刚换好', '硬盘'],
    ['灯还没有亮，', '假期的第一批蝴蝶飞来了', '蝴蝶'],
    ['清早没有起雾。', '实验室的电脑采集了数据', '电脑'],
    ['没有雾，', '观测站的数据已经传回', '数据'],
  ]) checkType(scored(text, lead + text + '。'), text, word)
})

test('改口、否认、条件、许可、提及词名、保留原件都不能借旧动作恢复', () => {
  const graph = scored()
  const p = item(graph)
  assert.ok(p.performance)
  for (const detail of [
    '我没有说，' + target, '我没有看到' + target, '没有人知道，' + target,
    '没有证据表明，' + target, '我并没有同意，' + target, '没有授权，' + target,
    '我没打算，' + target, '我没有提过，' + target, '如果没有风，' + target,
    '没有人确认，' + target, '没有风，“' + target + '”。', '没有风，' + target + '吗？',
    '没有风，' + target + '的故事只是设想。', '没有风，' + target + '，我不同意。',
    source + '我说错了。', source + '那句话是错的。', source + '只是举例。',
    source + '请保留原图。', source + '请不要配图。', source + '这段内容私密。',
    source + '这是演示词名。', source + '我在读台词。', source + '这是假设。',
    source + '这是一条预告。', source + '计划明天再试。', source + '工费12元。',
    source + '这句话不属实。', source + '刚才那句撤回。', source + '有人受伤。',
    source + target + '。', '我没有买种子，' + target, '前面没有风' + target,
  ]) {
    p.detail = detail
    for (const compact of [true, false]) {
      const n = panel(graph, compact)
      assert.ok(!n.performance && !n.penKey && !n.image, detail)
    }
  }
})

test('不把不完整、过期、手选、外部归属或存盘标志升级为新权限', () => {
  const graph = scored()
  const p = item(graph)
  assert.ok(p.performance)
  const before = structuredClone(p)
  for (const fields of [
    { private: true }, { speakerReview: true }, { provisional: true }, { draft: true },
    { withdrawn: true }, { public: false }, { final: false }, { allowed: false },
    { manual: true }, { edited: true }, { role: 'question' }, { actorId: 'elsewhere' },
    { paperBlank: true }, { paperQuiet: true }, { paperProof: true }, { paperSober: true },
    { allowArt: false }, { hasNotes: true }, { text: target + '了' },
    { artSlot: { state: 'pending' } }, { image: 'manual:kept', manualPhoto: true },
    ...[{ id: 'old' }, { owner: 'old' }, { source: '旧句' }, { phrase: '旧句' },
      { action: 'revise' }, { manual: true }, { live: true }, { cover: true },
      { label: '温室' }, { accent: '' }, { items: [{ label: '明细' }] },
      { picture: 'verse', variant: 'emphasis' }, { picture: 'unknown' }, { private: true },
    ].map(changes => ({ performance: { ...before.performance, ...changes } })),
  ]) {
    const copy = structuredClone(graph)
    Object.assign(item(copy), fields)
    const n = panel(copy)
    assert.notEqual(n.performance?.variant, 'emphasis')
    if (fields.image) assert.equal(n.image, fields.image)
    if (fields.artSlot) assert.deepEqual(n.artSlot, fields.artSlot)
  }
  for (const text of ['请保留这组原始照片。', '昨天发生了事故。']) {
    const copy = structuredClone(graph)
    copy.branches[0].groups[0].items.unshift({ id: 'earlier', role: 'claim', text })
    assert.equal(panel(copy).performance, undefined)
  }
  assert.equal(panel(graph, true, false).performance, undefined)
  assert.deepEqual(p, before)
})

test('原本可画的具体物件、引文和手选图保持原路径', () => {
  const direct = scored(target, target)
  assert.equal(panel(direct).performance.picture, item(direct).performance.picture)
  assert.notEqual(panel(direct).performance.variant, 'emphasis')
  const quoted = scored('双方各有侧重', '双方各有侧重')
  assert.notEqual(panel(quoted).performance?.variant, 'emphasis')
  const selected = scored()
  Object.assign(item(selected), { image: 'manual:kept', manualPhoto: true })
  assert.equal(panel(selected).image, 'manual:kept')
})

test('实际画布从首帧到静帧逐字保留原句，仅重音换色，无装饰、替代图或额外标题', () => {
  const s = panel(scored()).performance
  assert.ok(s)
  const duration = verseInkDuration(s)
  assert.ok(duration > 0 && duration < 1)
  const ctx = createCanvas(800, 424).getContext('2d')
  const paint = ctx.fillText.bind(ctx)
  const runs = []
  ctx.fillText = (ch, ...args) => {
    runs.push([ch, ctx.fillStyle])
    paint(ch, ...args)
  }
  for (const op of ['drawImage', 'fill', 'stroke', 'fillRect', 'strokeRect', 'strokeText'])
    ctx[op] = () => assert.fail(op)
  const colors = []
  for (const t of [0, duration / 2, duration, 8]) {
    runs.length = 0
    paintPerformance(ctx, s, { age: t, time: t, pictureTime: t, still: t === 8, level: 1 })
    assert.equal(runs.map(r => r[0]).join(''), target)
    const focus = runs.filter(r => r[1] !== runs[0][1]).map(r => r[0]).join('')
    assert.equal(focus, t === 0 ? '' : '种子')
    colors.push(runs[target.indexOf('种子')][1])
  }
  assert.equal(new Set(colors).size, 3)
  assert.equal(colors[2], colors[3])
})

test('整页重排也重新检查上文的原件和严肃语境，不信任存盘的排版结果', () => {
  const graph = scored()
  for (const text of ['请保留这组原始照片。', '昨天发生了事故。']) {
    const copy = structuredClone(graph)
    copy.branches[0].groups[0].items.unshift({ id: 'earlier', role: 'claim', text })
    for (const compact of [true, false]) {
      const n = panel(copy, compact)
      assert.ok(!n.performance && !n.penKey && !n.image)
    }
  }
  const stale = structuredClone(graph)
  item(stale).performance = { ...panel(graph).performance }
  item(stale).detail = source + '这句要撤回。'
  for (const compact of [true, false]) {
    const n = panel(stale, compact)
    assert.ok(!n.performance && !n.penKey && !n.image)
  }
})
