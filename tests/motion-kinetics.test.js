import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { drawArrival } from '../src/motion/kinetics.js'
import { stagePerformances } from '../src/motion/score.js'

function shots(...lines) {
  const ids = lines.map((_, i) => 'p' + i)
  return lines.map((_, k) => {
    const items = lines.slice(0, k + 1).map((text, i) => ({ id: ids[i], text }))
    const graph = { narrated: true, sceneMode: 'talk', branches: [{ groups: [{ items }] }], activeId: ids[k] }
    stagePerformances(graph, ids)
    const shot = graph.branches[0].groups[0].items.find((p) => p.id === graph.activeId)?.performance
    assert.equal(shot?.id, ids[k])
    return Object.freeze(shot)
  })
}

// Inspect the actual Canvas2D raster and keep the text before rasterization.
function frame(shot, age = 0.22, dark = false) {
  const ctx = createCanvas(800, 424).getContext('2d')
  const words = []
  const fill = ctx.fillText.bind(ctx)
  ctx.fillText = (word, ...args) => {
    words.push(word)
    fill(word, ...args)
  }
  const styles = () => [
    ctx.font,
    ctx.textAlign,
    ctx.lineWidth,
    ctx.globalAlpha,
    ctx.getTransform().toString(),
  ]
  const before = styles()
  drawArrival(ctx, shot, { age, dark, level: 0.54 })
  assert.deepEqual(styles(), before)
  const pixels = ctx.getImageData(0, 0, 800, 424).data
  const alpha = (x, y) => pixels[4 * (800 * y + x) + 3]
  return { word: words.join(''), alpha, pixels }
}

const bills = shots(
  '这张购物小票的金额是七十六元。',
  '第一笔8.50块钱。',
  '第二笔是三十四元。',
  '第三笔二十六元。',
  '第二笔改成三十三元。',
  '第四笔八元。',
  '第一笔改为九元。',
  '第四笔改成二十六元。',
  '回到第一张购物小票。',
)

test('字幕准确保留原话金额、精度和单位，飞向对应纸面行，修订不重复旧值', () => {
  const expected = [
    ['七十六元', 282, 146],
    ['8.50块钱', 314, 227],
    ['三十四元', 314, 277],
    ['二十六元', 314, 284],
    ['三十三元', 314, 251],
    ['八元', 314, 284],
  ]
  for (const [i, [word, x, y]] of expected.entries()) {
    const shot = bills[i]
    assert.equal(frame(shot).word, word)
    assert.ok(shot.phrase.includes(word))
    const landing = frame(shot, 0.64, true)
    assert.equal(landing.word, '')
    assert.ok(landing.alpha(x, y) > 0)
  }
})

test('修订不指向隐藏行、同额的其他行或与本句不符的金额', () => {
  for (const shot of [
    bills[6],
    bills[7],
    { ...bills[4], phrase: '第二笔改成一百三十三元。', source: '三十三元' },
    { ...bills[1], phrase: '第一笔18.50块钱。' },
    { ...bills[2], phrase: '第二笔。' },
  ])
    assert.ok(!frame(shot).pixels.some(Boolean))
})

test('卡面分层和翻面、观点举例和对照，均只取公开原句，回访无新字幕', () => {
  const sequence = shots(
    '这是明信片。',
    '先印底色。',
    '再印线稿。',
    '翻到背面。',
    '翻回正面。',
    '我的观点是少即是多。',
    '比如采用双面印刷。',
    '但是别忽略可读性。',
    '回到刚才的明信片。',
  )
  const words = ['明信片', '底色', '线稿', '背面', '正面', '少即是多', '采用双面印刷', '别忽略可读性']
  for (const [i, word] of words.entries()) {
    const shot = sequence[i]
    assert.equal(frame(shot).word, word)
    assert.ok(shot.phrase.includes(word))
  }
  for (const turn of [sequence[3], sequence[4]]) {
    const edge = frame(turn, 0.625)
    assert.ok(edge.alpha(209, 209) > 0)
    assert.equal(edge.alpha(304, 209), 0)
  }
  for (const shot of [bills.at(-1), sequence.at(-1)]) {
    const back = frame(shot, 0.4)
    assert.equal(back.word, '')
    assert.ok(back.pixels.some(Boolean))
    assert.equal(back.alpha(356, 404), 0)
  }
})

test('入场从字幕侧升起，相同输入逐像素一致，静帧和关闭动效后无残留', () => {
  const shot = bills[0]
  assert.ok(frame(shot, 0.03).alpha(356, 404) > 0)
  for (const dark of [false, true]) {
    assert.deepEqual(frame(shot, 0.37, dark).pixels, frame(shot, 0.37, dark).pixels)
    for (const age of [-1, 0, 0.86, 0.9, 8, NaN]) assert.ok(!frame(shot, age, dark).pixels.some(Boolean))
  }
})
