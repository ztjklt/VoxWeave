import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { illustrateRows, livingDetail, pictureFor, retainedPicture } from '../src/motion/album.js'
import { stagePerformances } from '../src/motion/score.js'
import { layoutField } from '../src/fieldLayout.js'
import { paintPerformance } from '../src/motion/painting.js'
import { plainVerse, verseInkDuration } from '../src/motion/spread.js'

// Supplemental synthetic cases. Never included in the four original files.
const point = (text, detail, other) => ({ id: 'p', role: 'claim', text, detail, ...other })
function pick(item, direction) {
  const out = []
  illustrateRows([item], [{ id: item.id, text: item.detail }], out, new Map(),
    direction && new Map([[item.id, direction]]))
  return out[0]
}
function page(item, simpleMotion = false, label = '沿途观察') {
  const graph = {
    engineVersion: 2, theme: 'ink', sceneMode: 'talk', narrated: true, activeId: item.id,
    branches: [{ id: 'topic', label, groups: [{ id: 'g', label: '', items: [{ ...item }] }] }],
  }
  stagePerformances(graph)
  return layoutField(graph, { simpleMotion }).byId.get(item.id).performance
}

test('完整问题和其后肯定句各自定位，详细图和简洁图对应同一原词', () => {
  for (const [before, after, text, word, picture] of [
    ['你想看哪本小说？', '我举起了一支麦克风。', '我举起了一支麦克风', '麦克风', 'sound'],
    ['要到哪里？\n', '我看到一座花园！', '一座花园', '花园', 'garden'],
    ['还记得那枚邮票吗? ', '我指的是一只闹钟。', '一只闹钟', '闹钟', 'clock'],
    ['刚才的是什么？', '这是一封邮件。', '这是一封邮件', '邮件', 'mail'],
  ]) {
    const detail = before + after
    const item = point(text, detail)
    const shot = pick(item)
    assert.equal(shot?.picture, picture, word)
    assert.equal(shot.word, word)
    assert.equal(retainedPicture(text, detail, shot), true)
    assert.equal(retainedPicture(text, detail + '不要展示。', shot), false)
    for (const simple of [false, true]) {
      const scene = page(item, simple)
      assert.equal(scene?.picture, picture)
      assert.equal(scene.word, word)
    }
    assert.equal(pictureFor(detail), undefined)
    const live = { text: detail, serial: 1 }
    assert.equal(livingDetail(live, live), undefined)
  }
})

test('只有坐实的物体可用。问中物、条件、异议、命令和不确定尾句不可由建议图绕过', () => {
  const cue = { word: '闹钟', picture: 'clock' }
  const cases = [
    '带闹钟吗？我指的是别的东西。', '闹钟？我指的是一只闹钟。',
    '听见了吗？闹钟。', '有声音吗？这是闹钟吗？', '有声音吗？这是闹钟还是别的',
    '要看吗？请展示闹钟。', '可以吗？我打算展示闹钟。', '听到了吗？明天再拿出闹钟。',
    '如果能用呢？那就是闹钟。', '这段不公开。看清了吗？这是闹钟。',
    '有人说“看到了吗？这是闹钟。”', '听到了吗？老师说这是闹钟。',
    '看到了吗？这不是闹钟。', '看到了吗？这可能是闹钟。', '好了吗？这是闹钟，不过还未确认。',
    '猜到了吗？这是《闹钟》的封面。', '有声音吗？这是闹钟。收回。',
    '有声音吗？我不知道是不是闹钟。', '听清了吗？会是闹钟吗。', '有声音吗？那该是闹钟吧。',
    '有声音吗？这只是一个闹钟的例子。', '有声音吗？我的意思是别展示闹钟。',
  ]
  for (const [i, detail] of cases.entries()) {
    assert.equal(pick(point(cue.word, detail), cue), undefined, String(i + 1))
    assert.equal(retainedPicture(cue.word, detail, cue), false, String(i + 1))
  }
  const detail = '认得吗？我拿出了一只闹钟。'
  for (const patch of [{ role: 'question' }, { private: true }, { withdrawn: true },
    { draft: true }, { partial: true }, { final: false }, { image: 'provided' }, { hasNotes: true }])
    assert.equal(pick(point(cue.word, detail, patch), cue), undefined)
})

function draw(shot, time, still = false) {
  const ctx = createCanvas(800, 424).getContext('2d')
  const put = ctx.fillText.bind(ctx)
  let text = ''
  ctx.fillText = (s, ...p) => { text += s; put(s, ...p) }
  paintPerformance(ctx, shot, { landscape: true, age: time, time, pictureTime: time, level: time / 10, still })
  assert.ok(text.includes(shot.phrase))
  return Buffer.from(ctx.getImageData(0, 0, 800, 424).data)
}

test('章节标点先写笔画再落点或落印。变化限于原有笔迹，正文和结束帧始终稳定', t => {
  for (const [text, role, variant] of [
    ['我和老友在路口重逢', 'claim', 'quote'],
    ['谁来决定下一步？', 'question', 'question'],
    ['难道只能一直等待吗？', 'question', 'question'],
    ['大家近来过得怎么样', 'claim', 'question'],
  ]) {
    const item = point(text, text, { role })
    const shot = page(item)
    assert(plainVerse(shot))
    assert.equal(shot.variant, variant)
    assert.equal(shot.word, '')
    assert.equal(shot.phrase, text)
    assert.equal(page(item, true)?.picture, undefined)
    const end = verseInkDuration(shot)
    assert(end > 0 && end < 6)
    const start = draw(shot, 0.12), mid = draw(shot, end - 1), final = draw(shot, end + 0.1)
    assert(final.equals(draw(shot, end + 3)))
    assert(final.equals(draw(shot, 0.12, true)))
    assert(final.equals(draw(shot, end + 2, true)))
    const question = variant === 'question'
    const center = shot.artSide === 'left' ? 163 : 637
    let added = 0, finished = 0, outside = 0, endpoint = 0
    for (let j = 0; j < final.length; j += 4) {
      const x = j / 4 % 800, y = Math.floor(j / 3200)
      const local = question ? Math.abs(x - center) < 75 && y > 65 && y < 248 :
        x > 330 && x < 515 && y > 245 && y < 295
      if (!local && (!start.subarray(j, j + 4).equals(final.subarray(j, j + 4)) ||
          !mid.subarray(j, j + 4).equals(final.subarray(j, j + 4)))) outside++
      if (mid[j + 3] - start[j + 3] > 128) added++
      if (final[j + 3] - mid[j + 3] > 128) {
        finished++
        if (question ? y > 210 : x > 470) endpoint++
      }
    }
    t.diagnostic(JSON.stringify({ variant, added, finished, outside, endpoint }))
    assert.equal(outside, 0)
    assert(added > 60 && finished > 100 && endpoint > 100)
  }
})

test('引语、确认、待定、截短和连续摘录不启动笔画，缩略与静帧不补动景', () => {
  for (const item of [
    point('他问“该往哪里去？”'), point('你同意了吗？', undefined, { role: 'question' }),
    point('你知道谁来了吗？', undefined, { role: 'question' }),
    point('还没定如何安排'), point('我们在路口重逢', '朋友说我们在路口重逢'),
    point('这个安排要等一等', undefined, { partial: true }),
  ]) {
    const shot = page(item)
    if (!shot && item.partial) continue
    assert(plainVerse(shot))
    assert.equal(verseInkDuration(shot), 0)
    assert(draw(shot, 0.2).equals(draw(shot, 3.8)))
  }
  const excerpt = page(point('该往哪里去？', undefined, { role: 'question' }), false, '片段 5')
  assert.equal(verseInkDuration(excerpt), 0)
  assert(draw(excerpt, 0.2).equals(draw(excerpt, 3.8)))
})
