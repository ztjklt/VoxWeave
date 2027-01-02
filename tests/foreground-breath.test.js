import test from 'node:test'
import assert from 'node:assert/strict'
import { segmenter } from '../server/speech.js'

function wave(level) {
  const bin = Buffer.alloc(480)
  for (let i = 0; i < 240; i++) bin.writeInt16LE(Math.round(level * Math.sin(i * Math.PI / 48)), 2*i)
  return bin
}

// Advance the breath, not the word: across ten packet phases each cut
// must keep the whole packet containing the onset and all PCM bytes.
function trial({ head = 2, gap = 16, noise, soft, steady, offline, fixed, muted, short } = {}) {
  const bed = wave(620), high = wave(10500), low = wave(2600)
  const before = Array.from({length: (short ? 380 : 540) + head - gap}, (_, i) =>
    soft ? wave(1600) : steady || (i%25) < 8 ? high : low)
  const gapBins = Array(gap).fill(bed)
  if (noise === 'inside') gapBins[Math.floor(gap/2)] = high
  const onset = Buffer.alloc(480)
  if (noise === 'click') onset.writeInt16LE(32000,204)
  if (noise === 'step') for (let n = 0; n < 480; n += 2) onset.writeInt16LE(8100, n)
  const turn = Array.from({length: 100-head}, (_,i) => {
    if (muted || (noise && noise !== 'inside' && i >= 10 - head)) return bed
    if (noise && noise !== 'inside') return onset
    return i % 2 ? low : high
  })
  const all = Buffer.concat([...before, ...gapBins, ...turn])
  const received=[], ends=[]
  const input = segmenter(b => received.push(b), (at,to) => ends.push([at,to,received.length]),4,125,!offline,!fixed)
  for (let at=0;at<all.length;at+=4800) input.frame(all.subarray(at,at+4800))
  input.finish()
  assert.deepEqual(Buffer.concat(received), all)
  return ends
}

test('连续起伏讲话中的短换气，各相位首个新音都只归后半段且没有丢包', () => {
  for (let head=0;head<10;head++) assert.deepEqual(trial({head}),[[0,5.4,54],[5.4,6.4,64]],String(head))
})

test('低声、短暂干扰、持续长音、文件、固定分段和无起音均保留原来边界', () => {
  for (const input of [
    { gap:15 }, { noise:'inside' }, { noise:'step' }, { noise:'click' }, { noise:'click',head:9 },
    { steady:true }, { soft:true }, { muted:true }, { short:true }, { offline:true }, { fixed:true },
  ]) assert.equal(trial(input).length,1,JSON.stringify(input))
})
