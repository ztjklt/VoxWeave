import test from 'node:test'
import assert from 'node:assert/strict'
import { captionChannel } from '../src/fieldVoice.js'
import { livingDetail, pictureFor } from '../src/motion/album.js'

function project(...drafts) {
  const screen = [],
    local = []
  const receiver = captionChannel(undefined, () => 0)
  receiver.subscribe((event) => screen.push(event))
  const source = captionChannel(
    (event) => receiver.receive(event),
    () => 0,
  )
  source.subscribe((event) => local.push(event))
  source.configure('live', true)
  source.connect(true)
  const token = {}
  drafts.forEach((draft, i) => source.text(draft, false, token, drafts[i - 1]))
  assert.deepEqual(screen, local)
  return screen
}

const intro = '沿着这条小路继续往前走'.repeat(10)
test('无标点长句跨过滚动边界，两端只用当前窗口的稳定原词和新索引', () => {
  const text = intro.padEnd(123, '啊') + '我翻开小说'
  const [, a, b] = project(text.slice(0, -1), text, text + '读下去')
  assert.equal(a.text.length, 96)
  assert.equal(b.text.length, 67)
  assert.ok(a.pictureSafe && b.pictureSafe)
  assert.deepEqual(livingDetail(a, b), { word: '小说', picture: 'book', index: b.text.indexOf('小说') })
  for (const change of [
    { pictureSafe: undefined },
    { continued: false },
    { serial: 99 },
    { private: true },
    { withdrawn: true },
    { speakerReview: true },
    { final: true },
    { clear: true },
    { text: b.text.replace('我翻开', '他翻开') },
  ]) {
    assert.equal(livingDetail(a, { ...b, ...change }), undefined)
    assert.equal(livingDetail({ ...a, ...change }, b), undefined)
  }
})

test('裁掉的隐私、撤回、提问和未定信息仍能阻止图画，许可也不能带出前缀', () => {
  for (const prefix of [
    '先别展示，',
    '这是我的身份证号，',
    '撤 回，',
    '你确定吗？',
    '尚未核实。',
    '这段保密。',
  ]) {
    const text = prefix + intro + '我喜欢湖面'
    const [, a, b] = project(text.slice(0, -1), text, text + '的颜色')
    assert.ok(!b.text.includes(prefix))
    assert.ok(!a.pictureSafe && !b.pictureSafe)
    assert.equal(livingDetail(a, b), undefined)
  }
  const text = '湖面很美。' + intro
  const [, a, b] = project(text.slice(0, -1), text, text + '吧')
  assert.equal(livingDetail(a, b), undefined)
})

test('滚动字幕中的否定、跨词、歧义和金额或时长单位不能单独配图', () => {
  for (const ending of [
    '我没去湖面',
    '我们明日出发',
    '在滚动画布',
    '这是我的收藏',
    '要三块钱',
    '等了五分钟',
  ]) {
    const text = intro + '，' + ending
    const [, a, b] = project(text.slice(0, -1), text, text + '。')
    assert.equal(livingDetail(a, b), undefined, ending)
  }
  assert.equal(pictureFor('花了三块钱'), undefined)
  assert.equal(pictureFor('账单写着三块钱').word, '账单')
})

test('稳定图在改口后立即撤下，后续明确主体优先于已在画面的图', () => {
  const text = intro + '，我拿起相机，接下来翻开了一本小说'
  const [, a, b, c] = project(text.slice(0, -1), text, text + '读了起来', text + '我说错了')
  const hit = livingDetail(a, b, null, 0, { picture: 'camera' })
  assert.equal(hit.picture, 'book')
  assert.equal(livingDetail(b, c, hit, 120), undefined)
})

test('同一短语跨过裁短起点也能继续，已裁短的窗口不能反向匹配改写的短句', () => {
  const text = '今天'.repeat(45) + '窗外花朵盛开'
  const [a, b] = project(text, text + '了')
  assert.ok(!a.clipped && b.clipped)
  assert.equal(livingDetail(a, b)?.picture, 'garden')
  assert.equal(livingDetail(b, a), undefined)
})

test('同轮长句只在出现新主体后换图，连续同义词不让画面跳回上一幅', () => {
  const text = intro + '，沿路看到湖面，又走了相当长的一段路才看到远山'
  const [, a, b, c, d] = project(
    text.slice(0, -1),
    text,
    text + '。',
    text + '。穿过门廊之后又看到了一座花园',
    text + '。穿过门廊之后又看到了一座花园里的花',
  )
  const first = livingDetail(a, b)
  assert.equal(first?.picture, 'river')
  assert.equal(livingDetail(b, c, first, 5000)?.picture, 'river')
  assert.equal(livingDetail(c, d, first, 6000)?.picture, 'garden')
})
