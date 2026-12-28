import { test } from 'node:test'
import assert from 'node:assert/strict'
import { art } from '../src/motion/spread.js'
import { pictureFor, livingDetail } from '../src/motion/album.js'
import { createCanvas } from '@napi-rs/canvas'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { measure } from '../scripts/motion/measure.mjs'
import { paintPerformance } from '../src/motion/painting.js'

test('同一句可用具体主体代替泛称；食物、体检、存储、健身分开', () => {
  for (const [text, key, word] of [
    ['午餐是妈妈寄来的饭盒', 'meal', '午餐'],
    ['我点了一份外卖', 'meal', '外卖'],
    ['这份体检报告保留在手里', 'vital', '体检报告'],
    ['计划开始练习深蹲', 'sport', '深蹲'],
    ['电脑屏幕亮了', 'engine', '电脑'],
    ['把照片放进网盘', 'cinema', '照片'],
    ['现在网盘里有很多文件', 'cloud', '网盘'],
    ['换了一个新硬盘', 'cloud', '硬盘'],
    ['我们也收到了一封邮件', 'mail', '邮件'],
    ['我把原声留在唱片里', 'sound', '原声'],
    ['我把时间留给自己', 'clock', '时间'],
    ['新发明来自一次灵感', 'spark', '发明'],
    ['这本小说很有趣', 'book', '小说'],
    ['我开始检查安全性', 'safe', '安全性'],
    ['每月的开支也变少了', 'ledger', '开支'],
    ['我很喜欢山水画', 'river', '山水画'],
    ['窗外的山茶花盛开', 'garden', '山茶花'],
    ['星球在慢慢旋转', 'orbit', '星球'],
    ['小助手打开了书籍', 'workshop', '小助手'],
  ]) {
    const hit = pictureFor(text)
    assert.equal(hit?.picture, key, text)
    assert.equal(hit?.word, word, text)
    assert.equal(typeof art[key], 'function')
    assert.equal(text.slice(hit.index, hit.index + word.length), word)
  }
})

test('临时插图只接受同一轮次两次出现的原词，数字、隐私和修改都不会进入画面', () => {
  const first = { serial: 12, text: '我们在看一份账单' }
  const next = { ...first, text: first.text + '，有两笔支出' }
  assert.deepEqual(livingDetail(first, next), { word: '账单', picture: 'ledger', index: 6 })
  assert.equal(livingDetail(first, { ...next, text: '改成昨天的食谱' }), undefined)
  for (const change of [
    { serial: 13 },
    { final: true },
    { clear: true },
    { withdrawn: true },
    { private: true },
    { draft: true },
    { speakerReview: 'change' },
    { clipped: true },
    { text: '我们在看一份账单，先别展示' },
    { text: '我们在看一份账单，包含身份证号' },
    { text: '我们在看一份账单，刚才说错了' },
  ]) {
    assert.equal(livingDetail(first, { ...next, ...change }), undefined)
    assert.equal(livingDetail({ ...first, ...change }, next), undefined)
  }
  const b = { serial: 12, text: first.text + '，随后我们继续看另一件完全不同的事，翻开一本小说' }
  const c = { ...b, text: b.text + '。' }
  const hit = livingDetail(first, b)
  assert.equal(livingDetail(b, c, hit, 1700).picture, 'ledger')
  assert.equal(livingDetail(b, c, hit, 4300).picture, 'book')
})

test('实收和事后逐条核验使用相同的公开投影，修改的草稿不进入成图', () => {
  const events = [
    { id: 'x', time: 100, partial: '香港书展的小说', replace: true },
    { id: 'x', time: 420, partial: '香港书展的小说开售', replace: true },
    { id: 'x', time: 1200, final: '我刚才去湖畔看风景。', at: 0, to: 1000 },
    { id: 'y', time: 3010, final: '这次也看见了一群蝴蝶。', at: 1200, to: 2900 },
  ]
  const stream = streamProjector('whisper')
  stream.opening()
  const seen = []
  for (const [index, event] of events.entries()) {
    const shown = stream.advance(event)
    if (shown) seen.push(shown)
    const again = measure({ provider: 'whisper', hints: '', events: events.slice(0, index + 1) })
    assert.deepEqual(again, seen)
    assert.doesNotMatch(JSON.stringify(seen), /小说|书展/)
  }
})

test('山水引言使用原话，静态导出可重复，入场后还有运动', () => {
  const g = createCanvas(800, 424).getContext('2d')
  const shot = { kind: 'spread', picture: 'verse', word: '', phrase: '下一站，去一个远方的小镇' }
  const draw = (t, still) => {
    paintPerformance(g, shot, { age: t, pictureTime: t, time: t, still, landscape: true })
    return Buffer.from(g.getImageData(0, 0, 800, 424).data)
  }
  assert.ok(!draw(5, false).equals(draw(8, false)))
  assert.ok(draw(5, true).equals(draw(8, true)))
})
