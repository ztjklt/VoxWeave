import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { setImmediate } from 'node:timers/promises'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { listening } from '../server/listening.js'
import { connectSpeech, segmenter } from '../server/speech.js'
import { draftHints } from '../server/local.js'
import { glossary } from '../src/terms.js'

const loud = Buffer.alloc(4800, 6)
const silent = Buffer.alloc(4800)

function liveReviewPair(reviewWorker) {
  const client = new EventEmitter()
  const sent = [], calls = []
  let busy = false
  client.readyState = 1
  client.send = (s) => sent.push(JSON.parse(s))
  client.close = () => client.emit('close')
  connectSpeech(client, {}, 'whisper-speakers', '', undefined, {
    preview: true, review: true, reviewWorker,
    worker(hints, speakers, ready) {
      ready()
      return {
        stop() {},
        async run(pcm, mode) {
          assert.equal(busy, false, '串行听写器不能重入')
          busy = true
          calls.push([mode, pcm.length / 4800])
          await setImmediate()
          busy = false
          return { text: mode }
        },
      }
    },
  })
  return {
    client, sent, calls,
    async feed(n, frame = loud) {
      for (let i = 0; i < n; i++) client.emit('message', frame, true)
      await setImmediate()
      await setImmediate()
    },
  }
}

test('长段复听还在进行时照常预览和定稿，停讲后收齐复听结果再关闭', async () => {
  let release, started = 0, stopped = 0
  const first = new Promise((resolve) => { release = resolve })
  const { client, sent, feed } = liveReviewPair((_, speakers, ready, error, background) => {
    assert.equal(speakers, false)
    assert.equal(background, true)
    ready()
    return {
      stop() { stopped++ },
      async run(pcm, mode) {
        assert.equal(mode, 'review')
        if (!started++) await first
        return { text: String(pcm.length / 4800) }
      },
    }
  })
  await feed(125)
  assert.equal(started, 0)
  await feed(125)
  assert.equal(started, 1)
  await feed(8)
  assert.equal(sent.find((x) => x.partial)?.id, 'local-2')
  const done = once(client, 'close')
  client.emit('message', Buffer.from('stop'), false)
  await setImmediate()
  await setImmediate()
  assert.deepEqual(sent.filter((x) => x.final).map((x) => x.id), ['local-0', 'local-1', 'local-2'])
  assert.equal(stopped, 0)
  release()
  await done
  assert.deepEqual(sent.filter((x) => x.review), [
    { review: '250', at: 0, to: 25 }, { review: '8', at: 25, to: 25.8 },
  ])
  assert.equal(sent.at(-1).end, true)
  assert.equal(stopped, 1)
})

test('可选复听进程故障后回到主队列，原音和尾句各送一次，保留说话人通道', async () => {
  let attempts = 0
  const { client, sent, feed, calls } = liveReviewPair(() => ({
    stop() {},
    async run() { attempts++; throw Error('worker unavailable') },
  }))
  await feed(250)
  await feed(10)
  const done = once(client, 'close')
  client.emit('message', Buffer.from('stop'), false)
  await done
  assert.equal(attempts, 1)
  assert.equal(sent.some((m) => m.error || m.warning), false)
  assert.deepEqual(calls.filter(([m]) => m === 'review'), [['review', 250], ['review', 10]])
  assert.deepEqual(sent.filter((m) => m.final).map((m) => m.ack), [125, 250, 260])
  assert.equal(sent.filter((m) => m.review).length, 2)
  assert.equal(sent.at(-1).end, true)
})

test('短录音停讲后只用已就绪的听写器，不再为尾段启动另一个模型', async () => {
  let attempts = 0
  const { client, sent, feed, calls } = liveReviewPair(() => { attempts++; throw Error('unexpected') })
  await feed(5)
  const done = once(client, 'close')
  client.emit('message', Buffer.from('stop'), false)
  await done
  assert.equal(attempts, 0)
  assert.deepEqual(calls, [['draft', 5], ['final', 5], ['review', 5]])
  assert.deepEqual(sent.at(-1), { end: true })
})

test('半秒录音后静音 6.5 秒再停止，只在停录后复听一次', async () => {
  let starts = 0
  const { client, sent, feed, calls } = liveReviewPair(() => {
    starts++
    throw Error('unexpected cold start')
  })
  await feed(5)
  await feed(65, silent)
  const beforeStop = calls.slice()
  const closed = once(client, 'close')
  client.emit('message', Buffer.from('stop'), false)
  await closed
  assert.equal(starts, 0)
  assert.deepEqual(beforeStop, [['draft', 5], ['final', 9]])
  assert.deepEqual(calls.slice(beforeStop.length), [['review', 9]])
  assert.deepEqual(sent.filter((e) => e.review), [{ review: 'review', at: 0, to: 0.9 }])
  assert.deepEqual(sent.at(-1), { end: true })
})

test('静音后继续说话，先出新草稿，短组和长组保留各自的复听区间', async () => {
  let starts = 0
  const { client, sent, feed, calls } = liveReviewPair(() => {
    starts++
    return { stop() {}, async run(pcm) { return { text: String(pcm.length / 4800) } } }
  })
  await feed(5)
  await feed(65, silent)
  await feed(5)
  assert.equal(starts, 0)
  assert.equal(calls.some(([mode]) => mode === 'review'), false)
  assert.equal(sent.filter((e) => e.partial).at(-1)?.id, 'local-1')
  await feed(120)
  await feed(125)
  const closed = once(client, 'close')
  client.emit('message', Buffer.from('stop'), false)
  await closed
  assert.equal(starts, 1)
  assert.deepEqual(sent.filter((e) => e.review), [
    { review: '9', at: 0, to: 0.9 }, { review: '253', at: 7, to: 32 },
  ])
  assert.deepEqual(sent.at(-1), { end: true })
})

test('已就绪的独立复听偶尔慢于实时，后续草稿和复听继续分开处理', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let reviews = 0
  const { client, sent, feed, calls } = liveReviewPair(() => ({
    stop() {},
    async run() {
      const n = ++reviews
      if (n === 2) await new Promise((resolve) => setTimeout(resolve, 32000))
      return { text: '后台' + n }
    },
  }))
  for (let i = 0; i < 4; i++) await feed(125)
  assert.equal(reviews, 2)
  t.mock.timers.tick(30000)
  await feed(6)
  assert.equal(sent.find((m) => m.partial)?.id, 'local-4')
  t.mock.timers.tick(2000)
  await setImmediate()
  await feed(119)
  await feed(125)
  const done = once(client, 'close')
  client.emit('message', Buffer.from('stop'), false)
  await done
  assert.deepEqual(sent.filter((m) => m.review).map((m) => m.review), ['后台1', '后台2', '后台3'])
  assert.equal(calls.some(([mode]) => mode === 'review'), false)
  assert.equal(sent.filter((m) => m.final).length, 6)
  assert.deepEqual(sent.at(-1), { end: true })
})

test('复听已正常工作后短时落后两组，按原顺序追齐且不抢占定稿', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const decoded = []
  const { client, sent, feed, calls } = liveReviewPair(() => ({
    stop() {},
    async run(pcm) {
      decoded.push(pcm.length / 4800)
      const n = decoded.length
      if (n === 2) await new Promise((resolve) => setTimeout(resolve, 52000))
      return { text: '复听' + n }
    },
  }))
  for (let i = 0; i < 4; i++) await feed(125)
  assert.equal(decoded.length, 2)
  for (let i = 0; i < 4; i++) {
    t.mock.timers.tick(12500)
    await feed(125)
  }
  assert.equal(sent.filter((m) => m.final).length, 8)
  assert.deepEqual(decoded, [250, 250])
  t.mock.timers.tick(2000)
  await setImmediate()
  await feed(20)
  const done = once(client, 'close')
  client.emit('message', Buffer.from('stop'), false)
  await done
  assert.equal(calls.some(([mode]) => mode === 'review'), false)
  assert.deepEqual(decoded, [250, 250, 250, 250, 20])
  assert.deepEqual(sent.filter((m) => m.review).map(({ at, to }) => [at, to]),
    [[0, 25], [25, 50], [50, 75], [75, 100], [100, 102]])
  assert.deepEqual(sent.at(-1), { end: true })
})

test('后台连续积压五组，停讲后主队列先交定稿再帮忙，复听只解码一次并按原序送达', async () => {
  let unlock
  const blocked = new Promise(resolve => { unlock = resolve })
  let reads = 0
  const { client, sent, feed, calls } = liveReviewPair(() => ({
    stop() {},
    async run() {
      const i = ++reads
      if (i === 2) await blocked
      return { text: '后台' + i }
    },
  }))
  for (let i = 0; i < 12; i++) await feed(125)
  await feed(13)
  assert.equal(reads, 2)
  assert.equal(calls.filter(([mode]) => mode === 'review').length, 0)
  const closed = once(client, 'close')
  client.emit('message', Buffer.from('stop'), false)
  for (let i = 0; i < 10; i++) await setImmediate()
  assert.equal(sent.filter(x => x.final).length, 13)
  assert.equal(sent.filter(x => x.review).length, 1, '早完成的复听不能越过第二组')
  assert.deepEqual(calls.slice(-6), [
    ['final', 13], ['review', 250], ['review', 250], ['review', 250], ['review', 250], ['review', 13],
  ])
  unlock()
  await closed
  assert.equal(reads, 2)
  assert.deepEqual(sent.filter(x => x.review).map(x => [x.at, x.to]), [
    [0,25], [25,50], [50,75], [75,100], [100,125], [125,150], [150,151.3],
  ])
  assert.deepEqual(sent.at(-1), { end: true })
})

test('停录期限到达时仅跳过仍在解码的组，后续已完成的复听按时间顺序发出一次', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let reads = 0
  const { client, sent, feed } = liveReviewPair(() => ({
    stop() {},
    async run() {
      if (++reads === 2) await new Promise(resolve => setTimeout(resolve, 59000))
      return { text: '后台' + reads }
    },
  }))
  for (let i = 0; i < 4; i++) await feed(125)
  t.mock.timers.tick(14000)
  await feed(125)
  await feed(125)
  await feed(11)
  const closed = once(client, 'close')
  client.emit('message', Buffer.from('stop'), false)
  for (let i = 0; i < 6; i++) await setImmediate()
  assert.equal(sent.filter(x => x.review).length, 1)
  assert.equal(sent.filter(x => x.final).length, 7)
  t.mock.timers.tick(40000)
  await closed
  assert.deepEqual(sent.filter(x => x.review).map(x => [x.at, x.to]), [[0, 25], [50, 75], [75, 76.1]])
  assert.deepEqual(sent.at(-1), { end: true, incompleteReviews: 1 })
  const total = sent.length
  t.mock.timers.tick(5000)
  await setImmediate()
  assert.equal(sent.length, total, '关停后慢组回包不能追发')
})

test('后台任务积压有界，定稿收齐后停止只提示未完成的复听，不报末句超时', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let running = 0
  const { client, sent, feed } = liveReviewPair(() => ({
    stop() {},
    async run() {
      running++
      await new Promise((resolve) => setTimeout(resolve, 21000))
      return { text: '后台复听' }
    },
  }))
  for (let i = 0; i < 10; i++) await feed(125)
  const done = once(client, 'close')
  client.emit('message', Buffer.from('stop'), false)
  assert.equal(sent.filter((x) => x.final).length, 10)
  assert.equal(running, 1)
  t.mock.timers.tick(21000)
  await setImmediate()
  assert.equal(running, 2)
  t.mock.timers.tick(19000)
  await done
  assert.equal(sent.some((m) => m.error), false)
  assert.equal(sent.filter((m) => m.review).length, 1)
  assert.match(sent.at(-2).warning, /定稿已收齐.*4 段/)
  assert.deepEqual(sent.at(-1), { end: true, incompleteReviews: 4 })
})

test('后台进程不可用时，整个直播不抢主队，停讲后按序补齐所有复听', async () => {
  const { client, sent, feed, calls } = liveReviewPair(() => ({
    stop() {}, async run() { throw Error('background unavailable') },
  }))
  for (let i = 0; i < 4; i++) await feed(125)
  await feed(6)
  assert.equal(calls.filter(([mode]) => mode === 'review').length, 0)
  assert.deepEqual(sent.filter(m => m.final).map(m => m.ack), [125, 250, 375, 500])
  assert.equal(sent.find((m) => m.partial)?.id, 'local-4')
  const done = once(client, 'close')
  client.emit('message', Buffer.from('stop'), false)
  await done
  assert.deepEqual(calls.filter(([mode]) => mode === 'review'), [
    ['review', 250], ['review', 250], ['review', 6],
  ])
  assert.deepEqual(sent.filter(m => m.review).map(m => [m.at, m.to]), [[0, 25], [25, 50], [50, 50.6]])
  assert.deepEqual(sent.at(-1), { end: true })
})

test('本机麦克风跨越渲染块时按 100 毫秒交付，停录的尾包只补静音', () => {
  const packets = []
  let mic
  runInNewContext(readFileSync(new URL('../src/pcm.js', import.meta.url), 'utf8'), {
    AudioWorkletProcessor: class {
      port = { postMessage: (data, transfer) => packets.push(structuredClone(data, { transfer })) }
    },
    registerProcessor(name, Worklet) {
      assert.equal(name, 'mic-frames')
      mic = new Worklet()
    },
  })
  const raw = Float32Array.from({ length: 4907 }, (_, i) => Math.cos(i / 4) * 1.15)
  assert.equal(mic.process([[]]), true)
  for (let begin = 0; begin < raw.length; begin += 128) {
    assert.equal(mic.process([[raw.subarray(begin, begin + 128)]]), true)
    assert.equal(packets.length, Math.floor(Math.min(raw.length, begin + 128) / 2400))
  }
  mic.port.onmessage()
  assert.equal(packets.pop(), 'stop')
  assert.deepEqual(packets.map((p) => p.byteLength), [4800, 4800, 4800])
  const delivered = packets.flatMap((p) => [...new Int16Array(p)])
  assert.deepEqual(delivered.slice(0, raw.length), Array.from(raw, (v) => Math.round(Math.min(1, Math.max(-1, v)) * 32767)))
  assert.ok(delivered.slice(raw.length).every((value) => value === 0))
})

function wire(recognize = () => ({ text: '临时' }), localPreview = true) {
  const queue = [],
    sent = [],
    calls = [],
    ids = []
  let chunks = []
  const live = listening({
    active: () => true,
    preview: true,
    localPreview,
    enqueue: (fn) => queue.push(fn),
    send: (item) => sent.push(item),
    run: (pcm, mode, previous) => {
      calls.push({ frames: pcm.length / 4800, mode, previous })
      return recognize()
    },
  })
  const mic = segmenter(
    (pcm, ...args) => {
      chunks.push(pcm)
      live.frame(pcm, ...args)
    },
    (start, end, breath) => {
      ids.push(live.commit(Buffer.concat(chunks), start, end, breath))
      chunks = []
    },
    4,
    125,
    localPreview,
  )
  return {
    queue,
    sent,
    calls,
    ids,
    feed(n, speech = true) {
      for (let i = 0; i < n; i++) mic.frame(speech ? loud : silent)
    },
    run: () => queue.shift()(),
  }
}

test('极短新增音频整句重复只等下一次解码，正常复述、纠正和远程草稿仍然可见', async () => {
  const first = '规划上面的问题整理成一个研究报告'
  const echo = first + '这跟' + first
  const fixed = first + '这跟规划相关的政府部门'
  for (const [local, frames, second, hold] of [
    [true, 7, echo, true],
    [true, 20, echo, false],
    [true, 7, first + '不是' + first, false],
    [true, 7, first + '然后' + first + '再说一次', false],
    [false, 8, echo, false],
  ]) {
    const texts = [first, second, fixed]
    const w = wire(() => ({ text: texts.shift() }), local)
    w.feed(34)
    await w.run()
    w.feed(frames)
    await w.run()
    assert.deepEqual(w.sent.map((e) => e.partial), hold ? [first] : [first, second])
    w.feed(6)
    await w.run()
    assert.equal(w.sent.at(-1).partial, fixed)
    assert.equal(w.calls.at(-1).previous, hold ? first : second)
  }
})

test('400 毫秒停顿跨越两个包边缘仍能断句，恢复讲话的第一个音节只进下一句', () => {
  function run(tail, head, live = true, interrupt = false) {
    const out = [], calls = []
    const mic = segmenter((buf) => out.push(buf), (from, to) => calls.push([from, to, out.length]), 4, 125, live)
    const end = Buffer.from(loud)
    end.fill(0, end.length - tail * 48)
    if (interrupt === true) end.fill(6, end.length - 480, end.length)
    const begin = Buffer.from(loud)
    begin.fill(0, 0, head * 48)
    const middle = Buffer.from(silent)
    if (interrupt === 'middle')
      for (let i = 2160; i < 2640; i += 2) middle.writeInt16LE(800, i)
    const pcm = [loud, loud, end, silent, middle, silent, begin, loud]
    for (const buf of pcm) mic.frame(buf)
    mic.finish()
    assert.deepEqual(Buffer.concat(out), Buffer.concat(pcm))
    return calls
  }
  for (let tail = 10; tail <= 90; tail += 10) {
    assert.deepEqual(run(tail, 100 - tail), [[0, .6, 6], [.6, .8, 8]])
    assert.deepEqual(run(tail, 90 - tail), [[0, .8, 8]])
  }
  assert.deepEqual(run(60, 40, false), [[0, .8, 8]])
  assert.deepEqual(run(60, 40, true, true), [[0, .8, 8]])
  assert.deepEqual(run(50, 50, true, 'middle'), [[0, .8, 8]])
})

test('跨包停顿后的短尾音按 400 毫秒解码，原音的时间、复听长度和确认号不变', async () => {
  const { client, sent, feed, calls } = liveReviewPair(() => { throw Error('unexpected') })
  const end = Buffer.from(loud).fill(0, 2400)
  const begin = Buffer.from(loud).fill(0, 0, 2400)
  await feed(2)
  await feed(1, end)
  await feed(3, silent)
  await feed(1, begin)
  await feed(1)
  const closed = once(client, 'close')
  client.emit('message', Buffer.from('stop'), false)
  await closed
  assert.deepEqual(calls, [['final', 6], ['final', 4], ['review', 8]])
  assert.deepEqual(sent.filter(x => x.final).map(x => [x.at, x.to, x.ack]), [[0, .6, 6], [.6, .8, 8]])
})

test('local speech can start at 500 ms, but pre-roll never counts as voiced audio', async () => {
  const local = wire()
  local.feed(4)
  assert.equal(local.queue.length, 0)
  local.feed(1)
  await local.run()
  assert.equal(local.calls[0].frames, 5)
  local.feed(10, false)
  local.feed(3)
  assert.equal(local.queue.length, 0)
  local.feed(1)
  await local.run()
  assert.equal(local.calls[1].frames, 7)
  const other = wire(undefined, false)
  other.feed(7)
  assert.equal(other.queue.length, 0)
  other.feed(1)
  await other.run()
  assert.equal(other.calls[0].frames, 8)
})

function cuts(liveLocal = true) {
  const turns = []
  let frames = 0
  const vad = segmenter(
    () => frames++,
    (at, to) => {
      turns.push([at, to, frames])
      frames = 0
    },
    4,
    125,
    liveLocal,
  )
  function feed(...levels) {
    for (const level of levels) {
      const buf = Buffer.alloc(4800)
      for (let i = 0; i < buf.length; i += 2) buf.writeInt16LE(level, i)
      vad.frame(buf)
    }
  }
  return { turns, feed, speak: (n) => feed(...Array(n).fill(1800)), finish: vad.finish }
}

test('长句接近硬切时把停顿后的整个音节留给下一句，不能重复或漏送声音', () => {
  function split({ count = 113, live = true, tail = 60, head = 90, level = 120, noise = false } = {}) {
    const low = Buffer.alloc(4800)
    for (let i = 0; i < low.length; i += 2) low.writeInt16LE(level, i)
    const before = Buffer.from(loud)
    low.copy(before, 4800 - tail * 48, 0, tail * 48)
    if (noise) loud.copy(before, 3840, 0, 480)
    const after = Buffer.from(loud)
    low.copy(after, 0, 0, head * 48)
    const source = [...Array(count - 1).fill(loud), before, after, loud]
    const out = [], turns = []
    const mic = segmenter((buf) => out.push(buf), (a, b, breath) => turns.push([a, b, out.length, breath]), 4, 125, live)
    for (const buf of source) mic.frame(buf)
    mic.finish()
    assert.deepEqual(out, source)
    return turns
  }
  const cut = [[0, 11.3, 113, 0], [11.3, 11.5, 115, 0]]
  assert.deepEqual(split(), cut)
  assert.deepEqual(split({ tail: 100, head: 50 }), cut)
  assert.deepEqual(split({ tail: 50, head: 90 }), [[0, 11.5, 115, 0]])
  assert.deepEqual(split({ count: 112 }), [[0, 11.4, 114, 0]])
  for (const options of [{ level: 215 }, { live: false }, { noise: true }])
    assert.deepEqual(split(options), [[0, 11.5, 115, 0]])
})

test('a weak breath near the cap can advance one cut without moving the following deadline', () => {
  const live = cuts()
  live.speak(110)
  live.feed(174, 297, 230, 178)
  assert.deepEqual(live.turns, [])
  live.feed(134)
  assert.deepEqual(live.turns, [[0, 11.5, 115]])
  live.feed(134)
  live.speak(43)
  live.feed(330, 219, 240, 283)
  live.speak(87)
  assert.deepEqual(live.turns, [
    [0, 11.5, 115],
    [11.6, 25, 135],
  ])
  live.speak(125)
  assert.deepEqual(live.turns.at(-1), [25, 37.5, 125])
})

test('weak edges, early breaths and non-live input cannot manufacture a sentence boundary', () => {
  for (const [active, count, levels] of [
    [true, 30, [242, 210, 279, 312, 223]],
    [true, 30, [174, 297, 230, 178, 134]],
    [true, 110, [330, 219, 283, 240, 148]],
    [true, 110, [174, 351, 230, 178, 134]],
    [true, 110, [174, 230, 297, 178, 298]],
    [false, 110, [174, 297, 230, 178, 134]],
  ]) {
    const input = cuts(active)
    input.speak(count)
    input.feed(...levels)
    assert.deepEqual(input.turns, [])
    input.speak(1)
    input.feed(0, 0, 0, 0)
    assert.deepEqual(input.turns, [[0, (count + 10) / 10, count + 10]])
  }
})

test('an actual gap clears the adjusted deadline and keeps only three pre-roll frames', () => {
  const input = cuts()
  input.speak(110)
  input.feed(174, 297, 230, 178, 134, 0, 0, 0, 0, 0)
  input.speak(125)
  input.finish()
  assert.deepEqual(input.turns, [
    [0, 11.5, 115],
    [12, 24.5, 128],
  ])
})

test('after a longer gap the live queue discards borrowed audio and acknowledges each frame once', async () => {
  const client = new EventEmitter()
  const sent = [],
    calls = []
  client.readyState = 1
  client.send = (s) => sent.push(JSON.parse(s))
  client.close = () => client.emit('close')
  connectSpeech(client, {}, 'whisper-speakers', '', undefined, {
    preview: true,
    review: true,
    worker(hints, speakers, ready) {
      ready()
      return {
        stop() {},
        async run(pcm, mode = 'final', previous, hint) {
          calls.push([mode, pcm.length / 4800, hint])
          return { text: mode }
        },
      }
    },
  })
  const feed = (n, buf) => {
    for (let i = 0; i < n; i++) client.emit('message', buf, true)
  }
  feed(110, loud)
  feed(1, silent)
  feed(1, Buffer.alloc(4800, Buffer.from([40, 1]))) // RMS 296
  feed(6, silent)
  await setImmediate()
  feed(5, loud)
  await setImmediate()
  feed(4, silent)
  const closed = once(client, 'close')
  client.emit('message', Buffer.from('stop'), false)
  await closed
  assert.deepEqual(calls, [
    ['final', 115, undefined],
    ['draft', 8, ''],
    ['final', 12, undefined],
    ['review', 127, undefined],
  ])
  assert.deepEqual(
    sent.filter((m) => m.final).map((m) => [m.at, m.ack]),
    [
      [0, 115],
      [11.8, 127],
    ],
  )
  assert.equal(sent.at(-1).end, true)
})

test('first draft requires speech even with pre-roll, and never starts in trailing quiet', async () => {
  const w = wire()
  w.feed(30, false)
  w.feed(2)
  w.feed(3, false)
  assert.equal(w.queue.length, 0)
  w.feed(2)
  assert.equal(w.queue.length, 1)
  await w.run()
  assert.deepEqual(w.calls, [{ frames: 10, mode: 'draft', previous: '' }])
  w.feed(3)
  w.feed(3, false)
  assert.equal(w.queue.length, 0)
  w.feed(1)
  assert.equal(w.queue.length, 1)
  w.feed(2, false)
  await w.run()
  assert.equal(w.calls.length, 1)
  w.feed(2, false)
  assert.deepEqual(w.ids, ['local-0'])
})

test('慢草稿在第一帧静音暂缓，恢复讲话立即续写，一次快速解码恢复原节奏', async (t) => {
  let now = 0, duration = 801
  t.mock.method(performance, 'now', () => now)
  const w = wire(() => {
    now += duration
    return { text: '当前草稿' + w.calls.length }
  })
  w.feed(5)
  await w.run()
  w.feed(5)
  await w.run()
  w.feed(4)
  w.feed(1, false)
  assert.equal(w.queue.length, 0)
  w.feed(1)
  assert.equal(w.queue.length, 1) // Recheck a queued draft once the worker is free.
  w.feed(1, false)
  await w.run()
  assert.equal(w.calls.length, 2)
  assert.equal(w.sent.at(-1).partial, '当前草稿2')
  w.feed(1)
  duration = 200
  await w.run()
  assert.deepEqual(w.calls.at(-1), { frames: 18, mode: 'draft', previous: '当前草稿2' })
  w.feed(4)
  w.feed(1, false)
  await w.run()
  assert.equal(w.sent.at(-1).partial, '当前草稿4')
})

test('低延迟、排队等待、未满两次慢解码、无可见草稿及非本机预览照常调度', async (t) => {
  let now = 0
  t.mock.method(performance, 'now', () => now)
  for (const [durations, local, text] of [
    [[30, 40], true, '已有草稿'],
    [[801, 800], true, '已有草稿'],
    [[100, 801], true, '已有草稿'],
    [[810, 820], true, ''],
    [[810, 820], false, '已有草稿'],
  ]) {
    let n = 0
    const w = wire(() => {
      now += durations[n++]
      return { text }
    }, local)
    for (const frames of [8, 5]) {
      w.feed(frames)
      now += 1500 // Waiting for the serial worker, before run() starts.
      await w.run()
    }
    w.feed(4)
    w.feed(1, false)
    assert.equal(w.queue.length, 1)
  }
})

test('慢草稿在第一帧静音不再入队，定稿保留全部 PCM 和已有草稿', async (t) => {
  let now = 0, drafts = 0
  t.mock.method(performance, 'now', () => now)
  const client = new EventEmitter(), sent = [], finals = []
  client.readyState = 1
  client.send = (s) => sent.push(JSON.parse(s))
  client.close = () => client.emit('close')
  const text = '这段已经上屏的文字应当完整保留给本句定稿'
  connectSpeech(client, {}, 'whisper-speakers', '', undefined, {
    preview: true,
    worker(hints, speakers, ready) {
      ready()
      return {
        stop() {},
        async run(pcm, mode, witness) {
          if (mode === 'final') finals.push({ pcm, witness })
          else {
            drafts++
            now += 900
          }
          return { text }
        },
      }
    },
  })
  const input = []
  async function feed(n, frame) {
    for (let i = 0; i < n; i++) {
      input.push(frame)
      client.emit('message', frame, true)
    }
    await setImmediate()
  }
  await feed(5, loud)
  await feed(5, Buffer.alloc(4800, 8))
  await feed(4, loud)
  await feed(1, silent)
  await feed(3, silent)
  const closed = once(client, 'close')
  client.emit('message', Buffer.from('stop'), false)
  await closed
  assert.equal(drafts, 2)
  assert.deepEqual(finals, [{ pcm: Buffer.concat(input), witness: text }])
  assert.deepEqual(sent.filter((e) => e.partial).map((e) => e.partial), [text])
  assert.equal(sent.find((e) => e.final)?.ack, 18)
  assert.deepEqual(sent.at(-1), { end: true })
})

test('a queued preview takes the latest PCM, retries on the first free frame, and deduplicates', async () => {
  let release
  const w = wire(
    () =>
      new Promise((resolve) => {
        release = resolve
      }),
  )
  w.feed(8)
  assert.equal(w.queue.length, 1)
  w.feed(14)
  assert.equal(w.queue.length, 1)
  const waiting = w.run()
  assert.equal(w.calls[0].frames, 22)
  w.feed(11)
  assert.equal(w.queue.length, 0)
  release({ text: '东三口' })
  await waiting
  w.feed(1)
  const fresh = w.run()
  assert.deepEqual(w.calls.at(-1), { frames: 34, mode: 'draft', previous: '东三口' })
  release({ text: '东三口' })
  await fresh
  assert.equal(w.sent.length, 1)
  w.feed(5)
  const corrected = w.run()
  release({ text: ' 东山口 ' })
  await corrected
  assert.deepEqual(w.sent, [
    { id: 'local-0', partial: '东三口', replace: true },
    { id: 'local-0', partial: '东山口', replace: true },
  ])
})

test('音乐前缀不能把同一段已显示的长字幕抹掉，纠正、换句与普通短句照常显示', async () => {
  const text = '改变世界。有人说这种规划的事情其实一般市民是不会明白的'
  const results = [text, '改变世界。', '更正一下', '今天', '今天好']
  const w = wire(() => ({ text: results.shift() }))
  for (let n = 0; n < 5; n++) {
    w.feed(6)
    await w.run()
  }
  assert.deepEqual(w.sent.map((x) => x.partial), [text, '更正一下', '今天', '今天好'])
})

test('old results and spelling context do not cross a final or bleed into the next speaker', async () => {
  let release
  const w = wire(
    () =>
      new Promise((resolve) => {
        release = resolve
      }),
  )
  w.feed(8)
  const first = w.run()
  release({ text: '中山大学' })
  await first
  w.feed(5)
  const stale = w.run()
  w.feed(4, false)
  w.feed(13)
  release({ text: '中山大学中轴线' })
  await stale
  assert.equal(w.sent.length, 1)
  w.feed(1)
  const next = w.run()
  assert.equal(w.calls.at(-1).previous, '')
  release({ text: '另外' })
  await next
  assert.deepEqual(w.sent.at(-1), { id: 'local-1', partial: '另外', replace: true })
})

test('an in-flight local draft can update its original id only until stop or final delivery', async () => {
  for (const [stop, first] of [
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ]) {
    const client = new EventEmitter()
    const events = []
    let release,
      drafts = 0
    client.readyState = 1
    client.send = (s) => events.push(JSON.parse(s))
    client.close = () => client.emit('close')
    connectSpeech(client, {}, 'whisper-speakers', '', undefined, {
      preview: true,
      worker(hints, speakers, ready) {
        ready()
        return {
          stop() {},
          async run(buf, mode, previous) {
            if (mode !== 'draft') return { text: '定稿' }
            if (++drafts === (first ? 1 : 2))
              return new Promise((resolve) => {
                release = resolve
              })
            assert.equal(previous, '')
            return { text: '开头' }
          },
        }
      },
    })
    const feed = (n, buf) => {
      for (let i = 0; i < n; i++) client.emit('message', buf, true)
    }
    feed(5, loud)
    await setImmediate()
    feed(5, loud)
    await setImmediate()
    feed(4, silent)
    const closed = once(client, 'close')
    const finish = () => client.emit('message', Buffer.from('stop'), false)
    if (stop) finish()
    release({ text: '开头和结尾' })
    await setImmediate()
    if (!stop) {
      feed(5, loud)
      await setImmediate()
      finish()
    }
    await closed
    const shown = events.filter((e) => e.partial || e.final).map((e) => [e.id, e.partial || e.final])
    const expected = [['local-0', '定稿']]
    if (!first) expected.unshift(['local-0', '开头'])
    if (!stop) {
      expected.splice(expected.length - 1, 0, ['local-0', '开头和结尾'])
      expected.push(['local-1', '开头'], ['local-1', '定稿'])
    }
    assert.deepEqual(shown, expected)
  }
})

test('draft hints are bounded and based only on names already audible in this turn', () => {
  const names = '广州、东山口、越秀区、中山大学、中轴线、<script>、1234567890'
  assert.equal(draftHints(names, ''), '')
  assert.equal(draftHints(names, '我们发现那个地方推平了'), '')
  assert.equal(draftHints(names, '听过东三口拆迁这事'), '东山口')
  assert.equal(draftHints(names, '广州东山口。中三大学'), '中山大学、东山口')
  assert.equal(draftHints(names, '<script>1234567890'), '')
  assert.equal(draftHints('环评、广州', '环保，广场'), '')
})

test('district library draft hint requires one session place and the complete observed institution', () => {
  const terms = glossary('广州、东山口、越秀区、中山大学、中轴线、滨海湿地')
  for (const draft of ['月塑区图书馆根', '岳树区图书馆', '岳树区图书馆跟']) {
    assert.equal(draftHints(terms.prompt, terms.correct(draft)), '越秀区图书馆')
    assert.equal(terms.correct(draft), draft)
  }
  for (const draft of ['岳树区', '月塑区图书', '月塑区，图书馆', '岳树区纪念馆',
    '海珠区图书馆', '越城区图书馆', '岳树区附近有图书馆', '岳树区图书馆分馆']) {
    assert.equal(draftHints(terms.prompt, draft), '')
  }
  for (const names of ['', '越秀区、海珠区', '越秀区、广州图书馆', '越秀区、月塑区文化馆']) {
    assert.equal(draftHints(names, '岳树区图书馆'), '')
  }
  assert.equal(draftHints('图书馆', '岳树区图书馆'), '图书馆')
})

test('district library draft hint respects exact institutions and configured aliases', () => {
  const terms = glossary('越秀区、月湖区图书馆=月塑区图书馆')
  assert.equal(draftHints(terms.prompt, terms.correct('月塑区图书馆')), '月湖区图书馆')
  assert.equal(draftHints('越秀区、岳树区图书馆', '岳树区图书馆'), '岳树区图书馆')
  assert.equal(draftHints('越秀区、越秀区图书馆', '越秀区图书馆'), '越秀区图书馆')
  assert.equal(draftHints('越秀区图书馆', '岳树区图书馆'), '越秀区图书馆')
  assert.equal(draftHints('越秀区图书馆', '越城区图书馆'), '')
  assert.equal(draftHints('越秀区文化馆', '越城区文化馆'), '')
  const ambiguous = glossary('越秀区=岳树区、月湖区=岳树区')
  assert.equal(draftHints(ambiguous.prompt, ambiguous.correct('岳树区图书馆')), '')
})

test('the pre-pause spelling cue is short and never overrides a name or copies numbers', () => {
  const text = '我们今天讨论湿地保护和河流修复'
  assert.equal(draftHints('', text), '')
  assert.equal(draftHints('', text, text + '。'), text.slice(-10) + '。')
  assert.equal(draftHints('湿地保护', text, text), '湿地保护')
  for (const s of ['话音很短。', '五' + text, '3' + text, 'ASR' + text])
    assert.equal(draftHints('', text, s), '')
})

test('only previews reuse the breath, and hints reset on the next turn', async () => {
  const queue = [],
    calls = []
  const extra = listening({
    active: () => true,
    preview: true,
    localPreview: true,
    review: true,
    enqueue: (fn) => queue.push(fn),
    send() {},
    run(buf, mode, previous, hint) {
      calls.push([buf.length / 4800, mode, previous, hint])
      return { text: '新的一句' }
    },
  })
  const say = (n, buf = loud) => {
    for (let i = 0; i < n; i++) extra.frame(buf, buf === loud)
  }
  say(110)
  await queue.shift()()
  say(5, silent)
  extra.commit(Buffer.alloc(115 * 4800), 0, 11.5, 5)
  say(3)
  assert.equal(queue.length, 0)
  say(1)
  await queue.shift()()
  say(5)
  await queue.shift()()
  extra.commit(Buffer.alloc(9 * 4800), 11.5, 12.4)
  say(5)
  await queue.shift()()
  extra.commit(Buffer.alloc(5 * 4800), 12.4, 12.9)
  extra.finish()
  await queue.shift()()
  assert.deepEqual(calls, [
    [110, 'draft', '', ''],
    [9, 'draft', '', ''],
    [14, 'draft', '新的一句', ''],
    [5, 'draft', '', ''],
    [129, 'review', undefined, undefined],
  ])
})

test('a pause cue cannot feed back into itself or persist beyond two seconds', async () => {
  const queue = [],
    calls = []
  const extra = listening({
    active: () => true,
    preview: true,
    localPreview: true,
    enqueue: (fn) => queue.push(fn),
    send() {},
    run(buf, mode, previous, hint) {
      calls.push([buf.length / 4800, previous, hint])
      return { text: '草稿' + calls.length }
    },
  })
  const speak = (n) => {
    for (let i = 0; i < n; i++) extra.frame(loud)
  }
  speak(110)
  await queue.shift()()
  for (let i = 0; i < 5; i++) extra.frame(silent, false)
  extra.commit(Buffer.alloc(115 * 4800), 0, 11.5, 5)
  speak(37)
  await queue.shift()()
  extra.frame(silent, false)
  for (const n of [5, 10, 6]) {
    speak(n)
    await queue.shift()()
  }
  assert.deepEqual(calls.slice(1), [
    [42, '', ''],
    [48, '草稿2', '草稿2'],
    [58, '草稿3', '草稿2'],
    [60, '草稿4', ''],
  ])
})

test('the final owns the end of a continuous 12.5 second window, even behind a busy review', async () => {
  const w = wire()
  w.feed(110)
  await w.run()
  w.feed(6)
  assert.equal(w.queue.length, 1)
  w.feed(2)
  await w.run()
  assert.equal(w.calls.length, 1)
  w.feed(7)
  assert.deepEqual(w.ids, ['local-0'])
  assert.equal(w.queue.length, 0)
  w.feed(8)
  await w.run()
  assert.deepEqual(w.calls.at(-1), { frames: 8, mode: 'draft', previous: '' })
})

test('local reviews wait for a gap, retain at most one sealed group, and drain in turn order', async () => {
  const queue = [],
    observed = []
  const w = listening({
    active: () => true,
    preview: true,
    review: true,
    localPreview: true,
    enqueue: (task) => queue.push(task),
    send: (item) => observed.push(item),
    run: async (buf, mode) => {
      assert.equal(mode, 'review')
      return { text: String(buf.length / 48000) }
    },
  })
  const segment = (a, b) => w.commit(Buffer.alloc(48000 * (b - a)), a, b)
  segment(0, 9)
  segment(9, 18)
  w.tick(18.5)
  assert.equal(queue.length, 0)
  segment(18, 28)
  segment(28, 38)
  assert.equal(queue.length, 1)
  await queue.shift()()
  w.tick(39)
  assert.equal(queue.length, 1)
  await queue.shift()()
  segment(40, 50)
  segment(50, 60)
  segment(60, 63)
  w.finish()
  assert.equal(queue.length, 2)
  await queue.shift()()
  await queue.shift()()
  assert.deepEqual(observed, [
    { review: '18', at: 0, to: 18 },
    { review: '20', at: 18, to: 38 },
    { review: '20', at: 40, to: 60 },
    { review: '3', at: 60, to: 63 },
  ])
})

test('other review modes keep their immediate delivery', async () => {
  const queue = []
  const review = listening({
    active: () => true,
    review: true,
    preview: false,
    enqueue: (task) => queue.push(task),
    run: async () => ({ text: '' }),
  })
  assert.equal(review.commit(Buffer.alloc(18 * 48000), 0, 18), undefined)
  assert.equal(queue.length, 1)
  await queue.shift()()
  review.finish()
  assert.equal(queue.length, 0)
})
