import test from 'node:test'
import assert from 'node:assert/strict'
import {
  captionChannel,
  captionTail,
  previousLine,
  carryTime,
  voiceChange,
  voiceLines,
  voicePosition,
  voiceOverlap,
} from '../src/fieldVoice.js'

test('快速切句时用空行读完否定和数字，原过期时刻、清空和单行上限仍有效', () => {
  const final = { text: '就没有法律的强制性要求', final: true, settledAt: 100, expires: 2450 }
  assert.equal(carryTime(final, 1100), 1100)
  assert.equal(carryTime({ ...final, text: '这里有五条河涌' }, 1100), 1100)
  assert.equal(carryTime({ ...final, text: '下面我们换个话题' }, 1100), 0)
  assert.equal(carryTime({ ...final, expires: 1780 }, 1100), 680)
  assert.equal(carryTime({ ...final, expires: 1250 }, 1100), 0)
  assert.equal(carryTime({ ...final, final: false }, 1100), 0)
  assert.equal(carryTime(null, 100), 0)
})
import { publisher, subscriber } from '../src/engine/publication.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { resolveFieldView } from '../src/fieldCamera.js'
import { continuousScale } from '../src/continuousCanvas.js'
import { planField } from '../src/engine/plan.js'

test('换行、整词扩展和同句纠正时，只有变化的字才重新入场', () => {
  const frame = (text, extra) => ({ serial: 4, text, ...extra })
  const first = frame('这片沿海湿地面积为700')
  const next = frame(first.text + '亩')
  assert.deepEqual(voiceChange(first, next), { from: first.text.length, until: next.text.length, append: true })
  assert.deepEqual(voiceChange(next, { ...next, final: true }),
    { from: next.text.length, until: next.text.length, append: false })
  assert.deepEqual(voiceChange(frame('这片街区会拆迁'), frame('这片街区不会拆迁', { final: true })),
    { from: 4, until: 5, append: false })
  assert.deepEqual(voiceChange(frame('这里  会保留'), frame('这里 会保留红树')),
    { from: 6, until: 8, append: true })
  const words = voiceLines('𠀀会保留700亩', 18).visible.flat()
  assert.equal(words.at(-1).offset, 4)
  assert.deepEqual(voiceChange(frame('𠀀会保留'), frame('𠀀会保留700亩')),
    { from: 4, until: 8, append: true })
})

test('截窗只延续同一句的重叠部分，新发言与清空均独立入场', () => {
  const input = Array.from({ length: 97 }, (_, i) => String.fromCodePoint(0x20000 + i)).join('')
  const first = { serial: 9, text: captionTail(input.slice(0, -2)) }
  const next = { serial: 9, text: captionTail(input), clipped: true, continued: true }
  assert.deepEqual(voiceChange(first, next), { from: 64, until: 65, append: true })
  assert.deepEqual(voiceChange(first, { ...next, serial: 10 }), { from: 0, until: 65, append: true })
  assert.deepEqual(voiceChange(null, next), { from: 0, until: 65, append: true })
  assert.equal(voiceChange(first, { ...first, serial: 10 }).from, 0)
})

test('长句的字幕窗口分段前进，优先从标点后开始，保留完整的 Unicode 字符', () => {
  const clause = '很久以前，' + '山'.repeat(92)
  assert.equal(captionTail(clause), '山'.repeat(92))
  const chars = Array.from({ length: 224 }, (_, i) => String.fromCodePoint(0x20000 + i))
  const receiver = captionChannel(
    () => {},
    () => 0,
  )
  let projected
  receiver.subscribe((e) => {
    projected = e.text
  })
  for (let n = 96; n <= chars.length; n++) {
    const tail = captionTail(chars.slice(0, n).join(''))
    const size = Array.from(tail).length
    assert.ok(size >= 64 && size <= 96)
    assert.equal(tail, chars.slice(n - size, n).join(''))
    receiver.receive({ text: tail, expires: 1000 })
    assert.equal(projected, tail)
    if (n > 96 && n % 32 !== 1) assert.equal(tail, captionTail(chars.slice(0, n - 1).join('')) + chars[n - 1])
  }
})

test('两句同帧时第二行留给新话，上一句更正从结尾回排一行', () => {
  assert.equal(previousLine('东郊一个小小的区域。可是传教士先把那个。', 18), '可是传教士先把那个。')
  assert.equal(previousLine('甲馆不是三百座。', 18), '甲馆不是三百座。')
  assert.equal(previousLine('请注意这个时间已经改到周六上午。', 9).endsWith('周六上午。'), true)
})

test('同一长稿逐次增加后等待 5104 毫秒仍未淡出，正式更正立即接手，两端清屏不延迟', () => {
  let now = 0
  const host = [], screen = []
  const remote = captionChannel(undefined, () => now)
  remote.subscribe(e => screen.push(e))
  const source = captionChannel(e => remote.receive(e), () => now)
  source.subscribe(e => host.push(e))
  source.configure('demo', true)
  source.connect(true)
  const words = '在这个时间点部门是必须把他相关的文件地图数据公开而且得邀请公众去给意见他也一定会回馈'
  const id = {}
  source.text(words.slice(0, 12), false, id)
  now += 1250
  source.text(words.slice(0, 26), false, id, words.slice(0, 12))
  assert.equal(host.at(-1).expires - now, 4200)
  now += 1300
  source.text(words, false, id, words.slice(0, 26))
  assert.equal(host.at(-1).expires - now, 5500)
  now += 5104
  assert.ok(screen.at(-1).expires - 320 > now)
  source.text(words + '。', true, id, words)
  assert.equal(screen.at(-1).expires - now, 2350)
  source.text(words, false, {})
  assert.equal(screen.at(-1).expires - now, 4200, '孤立长稿不续时')
  source.clear()
  const count = screen.length
  remote.receive({ text: words, serial: 3, final: false, expires: now + 5501 })
  remote.receive({ text: '短句', serial: 3, final: false, expires: now + 5300 })
  remote.receive({ text: words, serial: 3, final: true, expires: now + 5300 })
  assert.equal(screen.length, count)
  assert.deepEqual(screen.at(-1), { clear: true })
  assert.deepEqual(host, screen)
})

test('字幕仅在本场开启，禁播时已开始的句子、重连前的稿子不补播', () => {
  const sent = [],
    seen = []
  const input = captionChannel((e) => sent.push(e))
  input.subscribe((e) => seen.push(e))
  const a = {},
    b = {},
    c = {},
    d = {}
  input.text('不公开', false, a)
  input.configure('A', true)
  input.text('不公开的结尾', true, a)
  assert.equal(seen.length, 0)
  input.connect(true)
  input.text('一', false, b)
  input.configure('A', false)
  input.configure('A', true)
  input.text('一号', true, b)
  assert.deepEqual(
    sent.map((e) => e.text || e.clear),
    ['一', true],
  )
  input.text('二', false, c)
  input.connect(false)
  input.connect(true)
  input.text('二号', true, c)
  assert.equal(sent.at(-1).text, '二')
  assert.equal(seen.at(-1).text, '二号')
  input.text('新的一句', false, d)
  input.configure('B', true)
  input.text('前一场的定稿', true, d)
  assert.deepEqual(
    sent.slice(-2).map((e) => e.text || e.clear),
    ['新的一句', true],
  )
  input.configure('B', true, false)
  input.text('讲者预览', true, {})
  assert.equal(seen.at(-1).text, '讲者预览')
  assert.ok(sent.at(-1).clear)
})

test('电平随发言限频，过期或定稿后不发送。跨窗不暴露识别编号', () => {
  let now = 1
  const sent = [],
    token = { secret: 'id' }
  const c = captionChannel(
    (e) => sent.push(e),
    () => now,
  )
  c.configure('a', true)
  c.connect(true)
  c.level(0.7)
  c.text('开场', false, token)
  c.level(3)
  c.level(0.8)
  now += 100
  c.level(0.6)
  now += 4300
  c.level(0.4)
  assert.deepEqual(
    sent.map((e) => e.level),
    [undefined, 1, 0.59375],
  )
  assert.ok(!JSON.stringify(sent).includes('secret'))
  c.text('说完了', true, token)
  c.level(0.5)
  assert.equal(sent.length, 4)
  let count = 0
  const off = c.subscribe(() => count++)
  c.receive(sent[0])
  assert.equal(count, 0)
  c.receive(sent.at(-1))
  assert.equal(count, 1)
  off()
})

test('字幕只能跟随当前授权画布的顺序传送，黑屏拒绝后续字幕', () => {
  const w = publisher(),
    r = subscriber('random-challenge')
  w.connect(r.challenge)
  const text = () => w.issue({ type: 'caption', data: { text: '早上好' } })
  const show = (data) => r.accept(w.issue({ type: 'show', data }))
  assert.ok(!r.accept(text()))
  assert.ok(show({ live: {} }))
  assert.ok(!r.accept(text()))
  assert.ok(show({ infinite: { graph: {} } }))
  const item = text()
  assert.ok(r.accept(item))
  assert.ok(!r.accept(item))
  assert.ok(show({ blackout: true }))
  assert.ok(!r.accept(text()))
  assert.ok(show({ infinite: { graph: {} } }))
  assert.ok(!r.accept(item))
})

test('保留否定、数值和单位，仅强调一个词，控制最长可见行数', () => {
  const a = voiceLines('这场试展没有取消。', 8)
  assert.equal(a.accent.word, '没有取消')
  assert.equal(a.accent, a.tail)
  assert.equal(voiceLines('甲馆能容纳 300 人。', 9).accent.word, '300 人')
  assert.equal(voiceLines('我们先来看数字，这次预约需要等 30 分钟。', 11, 1).visible.length, 1)
  assert.equal(voiceLines('周六，我们会办一场试展。', 16).accent.word, '周六')
  assert.equal(voiceLines('开场。'.repeat(40), 18).visible.length, 2)
})

function pair(extra = false, qualifier = '') {
  const detail = '对比一下，' + qualifier + '甲馆总容量 300 人，乙馆总容量 200 人。'
  const items = [
    { id: 'a', text: '甲馆总容量 300 人', detail },
    { id: 'b', text: '乙馆总容量 200 人', detail },
  ]
  if (extra) items.push({ id: 'c', text: '甲馆可用座位 260 个' })
  return planField({
    engineVersion: 2,
    revision: extra ? 2 : 1,
    activeId: extra ? 'c' : 'b',
    branches: [{ id: 'venue', label: '场馆选择', groups: [{ items }] }],
    links: [{ from: 'a', to: 'b', kind: 'compare', label: '对比' }],
  }).graph
}

test('回访时保留已比较的两个数字，不重复原话，原话有限定词时留存', () => {
  const old = stabilizeField(pair())
  const before = layoutField(old)
  const after = layoutField(stabilizeField(pair(true), old))
  for (const id of ['a', 'b']) {
    const point = after.byId.get(id)
    assert.equal(point.x, before.byId.get(id).x)
    assert.ok(Math.abs(point.y - before.byId.get(id).y) < 20)
    assert.equal(point.detail, '')
    assert.ok(layoutField(pair(true, '预计')).byId.get(id).detail.includes('预计'))
  }
  assert.ok(after.wires.find((w) => w.kind === 'compare').caption)
})

test('窄间隙先尝试保留两行，迟到的更正仍和新短句一起可见', () => {
  const world = {
    activeId: 'top',
    nodes: [
      { id: 'top', x: 0, y: -250, w: 1440, h: 400 },
      { id: 'bottom', x: 0, y: 250, w: 1440, h: 400 },
    ],
    wires: [],
  }
  const info = { world, view: { x: 0, y: 0 }, width: 1440, height: 900, scale: 1 }
  const b = voicePosition(info)
  assert.equal(b.lines, 2)
  assert.ok(b.font >= 16 && !voiceOverlap(info, b))
  const text = '有五条河冲基本给填埋，上面有大概'
  assert.equal(
    voiceLines(text, b.columns, b.lines)
      .visible.flat()
      .map((p) => p.word)
      .join(''),
    text,
  )
})

test('不同投影尺寸下避让标题、卡片、关系说明与二维码，极限手动特写不盖内容', () => {
  for (const world of [
    layoutField(pair()),
    layoutField(pair(true)),
    layoutField({ engineVersion: 2, title: '开场', branches: [] }),
  ]) {
    for (const [width, height] of [
      [1920, 1080],
      [1024, 680],
      [390, 735],
      [360, 290],
    ]) {
      const view = resolveFieldView(world, null, width, height)
      const info = { world, view, width, height, scale: continuousScale(view, width, height) }
      const badge = { x: width - 66, y: height - 68, w: 120, h: 124 }
      const b = voicePosition(info, [badge])
      assert.ok(b)
      assert.ok(!voiceOverlap(info, b))
      assert.ok(
        b.font >= 16 && b.x >= b.w / 2 && b.x + b.w / 2 <= width && b.y >= b.h / 2 && b.y + b.h / 2 <= height,
      )
      assert.ok(Math.abs(b.x - badge.x) * 2 >= b.w + badge.w || Math.abs(b.y - badge.y) * 2 >= b.h + badge.h)
    }
  }
  const world = layoutField(pair())
  assert.equal(voicePosition({ world, view: world.byId.get('b'), width: 400, height: 300, scale: 5 }), null)
})

test('字幕在连续缩放后保留边距，宽拉丁字母按实际占位换行', () => {
  const world = { nodes: [], wires: [] }
  for (const [width, height] of [
    [1920, 1080],
    [1280, 720],
    [800, 533],
    [375, 320],
    [320, 210],
  ]) {
    const box = voicePosition({ world, width, height, view: { x: 0, y: 0 }, scale: 1 })
    assert.ok(box && box.x - box.w / 2 >= 8 && box.y - box.h / 2 >= 8)
    assert.ok(box.x + box.w / 2 <= width - 8 && box.y + box.h / 2 <= height - 8)
    const { visible } = voiceLines('W'.repeat(60), box.columns, box.lines)
    assert.ok(visible.every((line) => line.map((p) => p.word).join('').length <= box.columns))
  }
})
