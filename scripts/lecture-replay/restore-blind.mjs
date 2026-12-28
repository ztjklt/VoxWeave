import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { phraseWindow, segmenter } from '../../server/speech.js'
import { energyProfile } from './listen-mac.mjs'

export function restoreTurns(run, inputFile) {
  const audit = JSON.parse(readFileSync(join(run, 'audit.json')))
  const { original, input } = JSON.parse(readFileSync(join(run, 'levels.json')))
  assert.equal(createHash('sha256').update(readFileSync(inputFile)).digest('hex'), audit.hash)
  assert.deepEqual(audit.providers, ['whisper-speakers'])
  assert.equal(audit.blankTerms && audit.blankTitle && audit.hints.every(Boolean), true)
  assert.equal(input.length, audit.pcmFrames * 10)
  const source = execFileSync(
    'ffmpeg',
    [
      '-nostdin',
      '-v',
      'error',
      '-xerror',
      '-i',
      inputFile,
      '-map',
      '0:a:0',
      '-vn',
      '-sn',
      '-dn',
      '-ar',
      '24000',
      '-ac',
      '1',
      '-f',
      's16le',
      'pipe:1',
    ],
    { maxBuffer: 48 * 1024 * 1024 },
  )
  assert.deepEqual(energyProfile(source), original)

  // Follow substituteInput and the project's 24 kHz AudioWorklet conversion.
  // Shortlist sample offsets by the first second of energy.
  // This recording contains complete, all-zero 10 ms bins inserted by the
  // virtual mic. A final partial bin may have been flushed to silence.
  const bin = 480
  for (let i = 0; i < source.length; i += 2) {
    source.writeInt16LE(Math.round((source.readInt16LE(i) / 32768) * 32767), i)
  }
  const onset = input.findIndex(Boolean)
  assert.ok(onset > 0 && original[0] > 0)
  const candidates = []
  for (let offset = 0; offset < bin; offset += 2) {
    const start = Buffer.concat([Buffer.alloc(offset), source.subarray(0, 100 * bin - offset)])
    if (energyProfile(start).every((n, i) => n === input[onset + i])) candidates.push(offset)
  }
  // Rounding the envelope to dB can leave adjacent 24 kHz samples
  // indistinguishable for a second. Use the remaining bins to break
  // ties, with the same silence and final partial-bin rules as below.
  function reconstruct(offset) {
    const pre = onset * bin + offset
    const padded = Buffer.concat([Buffer.alloc(pre), source])
    const restored = Buffer.alloc(input.length * bin)
    const inserted = []
    let truncatedTailSamples = 0
    let pos = 0
    for (let i = 0; i < input.length && pos < padded.length; i++) {
      const next = padded.subarray(pos, pos + bin)
      if (next.length < bin && !input[i] && input.slice(i).every((n) => !n)) {
        truncatedTailSamples = next.length / 2
        pos += next.length
        break
      }
      if (next.length === bin && !input[i] && energyProfile(next)[0]) {
        const last = inserted.at(-1)
        if (last && last.startMs + last.durationMs === i * 10) last.durationMs += 10
        else inserted.push({ startMs: i * 10, durationMs: 10 })
        continue
      }
      next.copy(restored, i * bin)
      pos += next.length
    }
    if (pos !== padded.length) return
    const actual = energyProfile(restored)
    if (actual.length === input.length && actual.every((n, i) => n === input[i]))
      return { pre, restored, inserted, truncatedTailSamples }
  }
  let match
  for (const offset of candidates) {
    const attempt = reconstruct(offset)
    if (!attempt) continue
    assert.ok(!match, 'Ambiguous input alignment')
    match = attempt
  }
  assert.ok(match, 'Input cannot be reconstructed from whole 10 ms pauses')
  const { pre, restored, inserted, truncatedTailSamples } = match

  const turns = []
  let buffers = []
  const s = segmenter(
    (b) => buffers.push(b),
    (at, to) => {
      turns.push({ at, to, pcm: Buffer.concat(buffers) })
      buffers = []
    },
    ...phraseWindow('whisper-speakers', true),
    true,
    !!audit.adaptive,
  )
  for (let i = 0; i < restored.length; i += 4800) s.frame(restored.subarray(i, i + 4800))
  s.finish()

  return { turns, inserted, input, audit, pre, truncatedTailSamples }
}
