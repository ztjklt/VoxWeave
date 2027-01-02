import assert from 'node:assert/strict'
import test from 'node:test'
import { segmenter } from '../server/speech.js'

// Independent 10 ms bins with no transcript, model, file or microphone.
function wave(db, phase, shape) {
  const bytes = Buffer.alloc(480)
  for (let n = 0; n < 240; n++) {
    const y = Math.sin(n * Math.PI / 40 + phase)
    const sample = shape === 'tap' ? (n === 180 ? 32760 : 0)
      : shape === 'dc' ? 6250 : Math.sqrt(2) * 10 ** (db / 20) * y
    bytes.writeInt16LE(Math.round(sample), 2 * n)
  }
  return bytes
}

function trial({ n = 320, offset = 0, bridge = 36, burr = 62, hits = 1, bed = 54,
  level = 67, shape, live = true, adaptive = true, flat = false, lead = 78, warm = true } = {}) {
  const bins = []
  const push = (db, style) => bins.push(wave(db, bins.length * .31, style))
  if (warm) {
    for (let i = 0; i < 10; i++) push(74)
    for (let i = 0; i < 40; i++) bins.push(Buffer.alloc(480))
  }
  const base = bins.length
  for (let i = 0; i < n + offset - bridge; i++) push(flat || i % 11 < 5 ? lead : lead - 10)
  for (let i = 0; i < bridge; i++) push(i >= 10 && i < 10 + hits ? burr : bed + i % 3)
  for (let i = offset; i < 90; i++) push(level, shape)
  const audio = Buffer.concat(bins)
  const frames = [], turns = []
  const cut = segmenter(f => frames.push(f), (a,b) => turns.push([a,b,frames.length]),4,125,live,adaptive)
  for (let at = 0; at < audio.length; at += 4800) cut.frame(audio.subarray(at, at + 4800))
  cut.finish()
  assert.deepEqual(Buffer.concat(frames), audio)
  for (const [, to, count] of turns) assert.equal(to * 10, count)
  return turns.filter(([start]) => start * 100 >= base)
}

test('房间底声短暂抬升后柔和起声，不必把下一段一起等完', () => {
  for (const n of [280, 320, 370, 460, 720]) for (let offset = 0; offset < 10; offset++) {
    const turns = trial({ n, offset })
    assert.equal(turns.length, 2, String([n,offset]))
    assert.equal(turns[0][2], 5 + n / 10)
    assert.equal(turns[0][1], turns[1][0])
  }
})

test('背景持续、前景间的短停顿有轻微波动，强起声仍完整留在下一包', () => {
  for (let offset = 0; offset < 10; offset++) {
    const turns = trial({n:510, offset, bridge:23, level:77, burr:63, hits:2, bed:58})
    assert.equal(turns.length, 2, String(offset))
    assert.equal(turns[0][2], 56)
    assert.equal(turns[0][1], turns[1][0])
  }
})

test('较长发言后声音刚在包尾回升，明显深于底噪门限的换气仍保留起音', () => {
  for (const offset of [8, 9]) {
    for (const level of [63, 65, 68]) {
      // Exactly one or two rising bins straddle a 100 ms boundary.
      const turns = trial({n:540, bridge:18, offset, bed:44, hits:0, level})
      assert.equal(turns[0][2], 59, String([offset,level]))
    }
  }
})

test('不把词内回落、持续噪声、敲击、平直音、低声和未启用的路径当作新话轮', () => {
  for (const options of [
    { bridge:29 }, { bridge:0 }, { hits:6 }, { burr:72 }, { level:62 },
    { shape:'dc' }, { shape:'tap' }, { bed:60 }, { n:230 }, { flat:true },
    { warm:false }, { lead:68 }, { live:false }, { adaptive:false },
    { n:500, bridge:19, burr:65 }, { n:500, bridge:22, burr:69 }, { n:500, bridge:25, level:64, hits:2 },
    ...['dc','tap'].map(shape => ({n:530, bridge:17, hits:0, bed:43, offset:9, shape})),
    {n:530, bridge:17, bed:45, hits:0, offset:9, level:59},
    {n:530, bridge:15, bed:45, hits:0, offset:9, level:63},
    {n:530, bridge:17, bed:56, hits:0, offset:9, level:64},
  ]) assert.equal(trial(options).length, 1, JSON.stringify(options))
})
