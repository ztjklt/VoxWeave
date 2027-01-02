import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { mapTextPanel } from '../src/motionScore.js'
import { paintPerformance } from '../src/motion/painting.js'
import { plainVerse, verseInkDuration } from '../src/motion/spread.js'
import { sketchablePlate } from '../src/motion/plateInk.js'
import { blankDrawing } from '../src/pen/intent.js'
import { spreadDrawing } from '../src/pen/library.js'

// Newly composed public speech. Check the upstream decision before the
// layout assertions, so a lost summary or an empty word cannot count.
const examples = [
  ['后来呢，隧道里没有信号，巡检用的电脑都已经装箱了。天也亮了。', '巡检用的电脑都已经装箱了', '电脑'],
  ['所以呢，管它有没有电，车间的机器人已经搬到了楼上。门也关了。', '车间的机器人已经搬到了楼上', '机器人'],
  ['眼下呢，河湾没有浪，码头的帆船已经停稳了。天色还早。', '码头的帆船已经停稳了', '帆船'],
  ['不管下不下雪，路上没有车，邮局的包裹我都已经寄出去了。天也黑了。', '邮局的包裹我都已经寄出去了', '包裹'],
  ['管它热不热，车里没有空调，演出用的相机已经提前送到了。大家散了。', '演出用的相机已经提前送到了', '相机'],
  ['那时候呢，屋里没有风，露台上的花朵都已经开了。天色很亮。', '露台上的花朵都已经开了', '花朵'],
  ['其实呢，没有潮气，工作间的键盘我都已经装好了。太阳也出来了。', '工作间的键盘我都已经装好了', '键盘'],
  ['那么呢，棚里没有暖气，值班室的电脑我全都搬进库房。门也锁了。', '值班室的电脑我全都搬进库房', '电脑'],
]
const point = graph => graph.branches[0].groups[0].items.at(-1)
const panel = (graph, simpleMotion = true, scenes = true) =>
  layoutField(stabilizeField(graph), { simpleMotion, scenes }).byId.get(graph.activeId)

function spoken(final, provider = 'whisper-speakers') {
  const stream = streamProjector(provider)
  assert.equal(stream.advance({ time: 100, partial: final.slice(0, 6) }), undefined)
  const { graph } = stream.advance({ final, speaker: 1, at: 0, to: 5, time: 5100 })
  return { graph, stream }
}

function check(graph, [detail, text, word]) {
  const p = point(graph)
  assert.deepEqual([p.role, p.text, p.detail], ['claim', text, detail], detail)
  const lead = p.performance
  assert.deepEqual([lead?.kind, lead?.action, lead?.id, lead?.owner, lead?.word, lead?.label, lead?.accent],
    ['spread', 'introduce', p.id, p.id, word, word, word], detail)
  assert.equal(blankDrawing(p), true)
  const saved = structuredClone(graph)
  for (const compact of [true, false]) {
    const n = panel(graph, compact)
    assert.deepEqual([n.label, n.detail, n.paperBlank, n.paperQuiet], [text, detail, true, true])
    assert.ok(!n.penKey && !n.penWord && !n.paired && !n.image && !n.artSlot)
    const s = mapTextPanel(n).performance
    assert.equal(s?.variant, 'emphasis', detail)
    assert.equal(s, n.performance)
    assert.deepEqual([s.kind, s.action, s.id, s.owner, s.phrase, s.source, s.accent],
      ['spread', 'introduce', p.id, p.id, text, text, word])
    assert.equal(s.layout === 'map', compact)
    assert.ok(plainVerse(s) && !s.quotation && !s.detail && !s.writeMark)
    assert.ok(!sketchablePlate(s) && !spreadDrawing(s))
  }
  assert.deepEqual(graph, saved)
}

test('口语衔接、让步和独立背景只保留当前主张的原有重音', () => {
  for (const [i, row] of examples.entries()) {
    const { graph, stream } = spoken(row[0], i % 2 ? 'whisper' : 'whisper-speakers')
    check(graph, row)
    if (!i) {
      check(stream.opening(), row)
      check(JSON.parse(JSON.stringify(graph)), row)
      assert.equal(panel(graph, true, false).performance, undefined)
    }
  }
})

function noEmphasis(graph, why) {
  for (const compact of [true, false])
    assert.notEqual(panel(graph, compact)?.performance?.variant, 'emphasis', why)
}

test('完整定稿仍能否决原决定，疑问、许可、指令和相邻改口不能被截去', () => {
  const [detail, text] = examples[0]
  const { graph } = spoken(detail)
  const p = point(graph)
  const background = '隧道里没有信号，'
  for (const lead of [
    '为什么呢，', '你呢，', '请问呢，', '我想问呢，', '如果呢，', '也许呢，',
    '记者说，后来呢，', '采用原片，后来呢，', '管它真不真，', '我问通不通车，',
    '不管批不批准，', '哪怕下不下雪，', '后来呢，请你画一下，', '后来呢，可能，',
  ]) {
    p.detail = lead + background + text + '。'
    noEmphasis(graph, p.detail)
  }
  for (const before of ['我没有宣布', '大家没有同意', '门口没有电脑', '如果没有信号', '管它有没有许可',
    '没有人知道', '还没有核实', '这不是预告', '没有证据', '公司没有批准']) {
    p.detail = '后来呢，' + before + '，' + text + '。'
    noEmphasis(graph, p.detail)
  }
  for (const rest of [
    '吗？', '的样子。', '，其实还没装。', '。那句话有误。', '。请不要播出。', '。这段保密。',
    '。前一句撤回。', '。这只是例句。', '。请保留原件。', '。这是演示词。', '。有人受伤。',
    '。来一张插图。', '。此处留白。', '。这是私事。', '。那是个预案。',
    '。我不同意。', '。先画出来。', '。请原样展示。', '。费用十八元。', '。' + text + '。',
  ]) {
    p.detail = '后来呢，' + background + text + rest
    noEmphasis(graph, p.detail)
  }
})

test('原词仍在也不能给虚构场景、提问和命令补重音', () => {
  for (const text of ['这出戏里电脑已经装好了', '这台电脑也该搬走了',
    '你确定电脑已经装箱了', '把电脑都给我装好了', '电脑已经搬出去了才怪']) {
    const { graph } = spoken(examples[0][0])
    const p = point(graph)
    p.text = text
    p.detail = '所以呢，楼下没有风，' + text + '。'
    p.performance.source = p.performance.phrase = text
    noEmphasis(graph, text)
  }
})

test('动作已经保存也必须排除不明许可、近似完成和对听众的后置指令', () => {
  const { graph } = spoken(examples[0][0])
  const p = point(graph)
  const original = p.text
  for (const setting of ['管它有没有权利', '现场没有凭据', '没有定夺', '管它有没有禁令']) {
    p.detail = '所以呢，' + setting + '，' + original + '。'
    noEmphasis(graph, p.detail)
  }
  for (const tail of ['大家先停一下', '大家删了它', '大家配个图', '我们撤稿', '我也只是念稿', '文章已经辟谣了',
    '大家进来', '大家安静', '大家都走', '所有人都出去', '你们也走', '大家解散']) {
    p.detail = '所以呢，站台没有风，' + original + '。' + tail + '。'
    noEmphasis(graph, p.detail)
  }
  for (const text of ['记得把电脑收好了', '赶紧把电脑装好了', '貌似他们的电脑早已修好了',
    '厂里的电脑我全都能搬进库房', '这台电脑差点就坏了', '听来的电脑装好了', '电话里的电脑已经坏了']) {
    p.text = p.performance.source = p.performance.phrase = text
    p.detail = '所以呢，楼下没有风，' + text + '。'
    noEmphasis(graph, p.detail)
  }
})

test('原话以外的归属、旧重音、手选和邻近证物都不授予新资格', () => {
  const { graph } = spoken(examples[1][0])
  const p = point(graph)
  for (const fields of [
    { private: true }, { speakerReview: true }, { partial: true }, { withdrawn: true },
    { locked: true }, { role: 'reported' }, { role: 'example' }, { captionCheck: true },
    { hidden: true }, { draft: true }, { final: false }, { allowArt: false }, { public: false },
    { paperQuiet: true }, { paperBlank: true }, { paperSober: true }, { paperProof: true },
    { actorId: 'other' }, { manual: true }, { sceneLabel: '画面标题' }, { image: 'mock:chosen', manualPhoto: true },
    { artSlot: { state: 'pending' } }, { performance: undefined },
    ...[{ id: 'else' }, { owner: 'else' }, { action: 'revise' }, { source: '前一句' },
      { word: '' }, { accent: '楼上' }, { picture: 'verse', variant: 'emphasis' },
      { private: true }, { manual: true }, { items: [{}] }, { quotation: true }]
      .map(patch => ({ performance: { ...p.performance, ...patch } })),
  ]) {
    const copy = structuredClone(graph)
    Object.assign(point(copy), fields)
    noEmphasis(copy, JSON.stringify(fields))
    if (fields.image) assert.equal(panel(copy).image, fields.image)
    if (fields.artSlot) assert.deepEqual(panel(copy).artSlot, fields.artSlot)
  }
  for (const text of ['这次请保留原始照片。', '邻近路段发生车祸。']) {
    const copy = structuredClone(graph)
    copy.branches[0].groups[0].items.unshift({ id: 'before', text, role: 'claim' })
    noEmphasis(copy, text)
  }
})

test('原本能画的物件和没有原词的引文不被改成强调页', () => {
  const { graph } = spoken('其实啊，不管下不下雨，所有相机我都装进了防潮箱。门也锁了。')
  assert.equal(blankDrawing(point(graph)), false)
  assert.equal(panel(graph).performance?.picture, 'camera')
  const other = spoken('说到底，哪怕起风，平台上的无人机也已经降落了。现场很安静。').graph
  assert.equal(point(other).performance?.quotation, true)
  assert.equal(point(other).performance.accent, '')
  noEmphasis(other, '不能从引文猜词')
})

test('逐帧调用原绘字路径，整句不变，只有原词变色', () => {
  const [detail, text, word] = examples[1]
  const shot = mapTextPanel(panel(spoken(detail).graph)).performance
  assert.equal(shot?.variant, 'emphasis')
  const duration = verseInkDuration(shot)
  assert.ok(duration > 0 && duration < 1)
  const runs = []
  const ctx = {
    save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, clearRect() {}, translate() {}, rotate() {},
    globalAlpha: 1,
    measureText(value) { return { width: value.length * 34 } },
    fillText(ch) { runs.push([ch, this.fillStyle]) },
  }
  const colors = []
  for (const age of [0, duration / 2, duration, 8]) {
    runs.length = 0
    paintPerformance(ctx, shot, { time: age, age, still: age === 8, pictureTime: age })
    assert.equal(runs.map(([ch]) => ch).join(''), text)
    assert.equal(runs.filter(([,color]) => color !== runs[0][1]).map(([ch]) => ch).join(''), age ? word : '')
    colors.push(runs[text.indexOf(word)][1])
  }
  assert.equal(new Set(colors).size, 3)
  assert.equal(colors[2], colors[3])
})
