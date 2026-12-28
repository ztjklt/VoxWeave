import test from 'node:test'
import assert from 'node:assert/strict'
import { liveDeepOutline } from '../server/providers.js'
import { createGroup2 } from '../server/visualStrategy.js'
import { art } from '../src/motion/spread.js'
import { pictureNames } from '../src/motion/pictureNames.js'

function request(...texts) {
  return {
    title: '日常记录',
    engineVersion: 2,
    motionDirection: true,
    topicIndex: [],
    turns: texts.map((text, i) => ({ ref: 7 + 2 * i, text })),
    text: texts.join('\n'),
  }
}

const point = (text, visual, extra) => ({ ref: 7, text, quote: text, visual, ...extra })
const answer = (...points) => ({ label: '现场分享', points })
const single = (text, visual) => liveDeepOutline({}, request(text), async () => answer(point(text, visual)))
const lunch = { word: '外卖', picture: 'delivery', layout: 'right' }

test('只有显式开启的第二版现场提炼使用画面建议，同次请求保留原有提纲和核验结果', async () => {
  assert.deepEqual(Object.keys(pictureNames).sort(), Object.keys(art).sort())
  const s = request('🍱我收到了外卖')
  const calls = []
  const run = (patch) =>
    liveDeepOutline({}, { ...s, ...patch }, async (_, provider, args) => {
      calls.push(args)
      return answer(point(s.text, { ...lunch, start: 0, end: 20, index: 5, prompt: '额外内容' }))
    })
  const { visualCues, ...rest } = await run({})
  assert.deepEqual(visualCues, [{ index: 0, picture: 'delivery', start: 6, end: 8, layout: 'right' }])
  for (const motionDirection of [false, undefined, 'true', 1])
    assert.deepEqual(await run({ motionDirection }), rest)
  assert.equal((await run({ engineVersion: 1 })).visualCues, undefined)
  assert.equal(calls.length, 6)
  assert.match(calls[0].prompt, /"visual"/)
  assert.ok(calls.slice(1).every((c) => !c.prompt.includes('"visual"')))
  assert.deepEqual(calls[0].data, calls[1].data)
  assert.doesNotMatch(JSON.stringify(rest.audit), /外卖|delivery|visual/u)
})

test('压缩要点按显示的文字定位，不能借用别处的主体或重复出现的引文', async () => {
  const quote = '今天我带上了相机去拍照'
  const text = '我带上相机去拍照'
  const run = (quote, word, text) =>
    liveDeepOutline({}, request(quote + '。'), async () =>
      answer(point(text, { word, picture: 'camera' }, { quote })),
    )
  const found = await run(quote, '相机', text)
  assert.deepEqual(found.visualCues, [{ index: 0, picture: 'camera', start: 3, end: 5 }])
  assert.deepEqual(found.audit.accepted, [{ ref: 7, start: 0, end: quote.length }])
  assert.equal((await run('我带上相机', '拍照', text)).visualCues, undefined)
  assert.equal((await run('我拍照以后去拍照', '拍照', '我去拍照')).visualCues, undefined)
})

test('现场配图不能把原话的一份外卖改成十份', async () => {
  const quote = '我点了一份外卖'
  const result = await liveDeepOutline({}, request(quote), async () =>
    answer(point('我点了十份外卖', lunch, { quote })),
  )
  assert.deepEqual(result.audit.rejected, ['数值不符'])
  assert.equal(result.visualCues, undefined)
  assert.doesNotMatch(JSON.stringify(result.outline), /十份/u)
  assert.equal((await single(quote, lunch)).visualCues[0].picture, 'delivery')
})

test('画面索引按通过核验并分组的要点排列，丢弃未通过的候选和模型自报的起止位置', async () => {
  const a = '我检查了原片字幕',
    b = '我点了一份外卖',
    c = '后来我剪辑了视频'
  const s = request(a, b, c)
  const r = await liveDeepOutline({}, s, async () =>
    answer(
      point('我点了99份外卖', lunch, { ref: 9, quote: b }),
      point(c, { word: '剪辑', picture: 'cut' }, { ref: 11, label: '影像' }),
      point(b, lunch, { ref: 9, label: '吃饭' }),
      point(a, { word: '字幕', picture: 'subtitles', layout: 'left' }, { ref: 7, label: '影像' }),
    ),
  )
  assert.deepEqual(
    r.audit.accepted.map((a) => a.ref),
    [7, 11, 9],
  )
  assert.deepEqual(
    r.outline.flatMap((b) => b.points),
    [a, c, b],
  )
  assert.deepEqual(r.visualCues, [
    { index: 0, picture: 'subtitles', start: 6, end: 8, layout: 'left' },
    { index: 1, picture: 'cut', start: 3, end: 5 },
    { index: 2, picture: 'delivery', start: 5, end: 7, layout: 'right' },
  ])
})

test('拒绝非法画面、重复或不存在的原词，视觉错误不能影响正文', async () => {
  const text = '我收到了外卖'
  const base = await single(text, undefined)
  for (const visual of [
    {},
    null,
    42,
    ['delivery'],
    { ...lunch, picture: '__proto__' },
    { ...lunch, picture: 'toString' },
    { ...lunch, picture: ['delivery'] },
    { ...lunch, word: '送餐' },
    { ...lunch, word: '<外卖>' },
    { ...lunch, word: 4 },
  ])
    assert.deepEqual(await single(text, visual), base)
  const odd = await single(text, { ...lunch, layout: 'constructor', emotion: 'invalid' })
  assert.deepEqual(odd.visualCues, [{ index: 0, picture: 'delivery', start: 4, end: 6 }])
  for (const raw of ['外卖到了，我打开外卖', '我没有点外卖', '我需要外卖吗？', '如果下雨我就点外卖']) {
    assert.deepEqual(await single(raw, lunch), await single(raw, undefined))
  }
  const r = await liveDeepOutline({}, request('我出门吃饭了'), async () => ({
    ...answer(point('我出门吃饭了')),
    visualCues: [{ index: 0, picture: 'camera', start: 1, end: 3 }],
  }))
  assert.equal(r.visualCues, undefined)
})

test('原话与显示的要点均需支持讲者本人情绪，可不配图并选用引语或回看', async () => {
  const visual = { word: '高兴', picture: 'none', emotion: 'joy', layout: 'quote' }
  assert.deepEqual((await single('我特别高兴', visual)).visualCues, [
    { index: 0, picture: 'none', start: 3, end: 5, emotion: 'joy', layout: 'quote' },
  ])
  const multi = await single('我特别高兴，后来我又有点担心', visual)
  assert.equal(multi.visualCues[0].emotion, 'joy')
  assert.equal((await single('我朋友特别高兴', visual)).visualCues[0].emotion, undefined)
  assert.equal((await single('我特别高兴', { ...visual, emotion: 'worry' })).visualCues[0].emotion, undefined)
  assert.equal((await single('我们回到外卖', { ...lunch, layout: 'map' })).visualCues[0].layout, 'map')
})

test('模型组仅传递最终获选的视觉提示，复核失败时仍然保留首轮，无额外请求', async () => {
  const s = { ...request('我已经剪辑了23段视频'), liveReview: true }
  for (const accept of [true, false]) {
    const calls = []
    const group = createGroup2({}, async (_, provider, { model }) => {
      calls.push(model)
      if (calls.length === 1) return answer(point(s.text, { word: '剪辑', picture: 'cut' }))
      if (!accept) throw Error('offline')
      return answer(point(s.text, { word: '视频', picture: 'cinema' }))
    })
    const r = await group.outline(s)
    assert.deepEqual(calls, ['gpt-6-luna', 'gpt-6.2-sol'])
    assert.equal(r.visualCues[0].picture, accept ? 'cinema' : 'cut')
  }
})

test('补漏继续只处理所给范围，私密和过期发言不调用模型', async () => {
  let calls = 0
  const s = request('今年将新建三座图书馆。')
  const run = (patch) =>
    liveDeepOutline({}, { ...s, ...patch }, async (_, p, args) => {
      calls++
      assert.doesNotMatch(args.prompt, /"visual"/)
      return answer(point('今年将新建三座图书馆', { word: '图书馆', picture: 'book' }))
    })
  assert.equal((await run({ repair: { ref: 7, start: 0, end: 10 } })).visualCues, undefined)
  assert.equal((await run({ text: '更改过的内容' })).visualCues, undefined)
  assert.equal((await run(request('下段保密'))).visualCues, undefined)
  assert.equal(calls, 1)
})
