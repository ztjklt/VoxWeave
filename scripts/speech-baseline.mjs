// Shared by offline checks. The optional live smoke test reads only the pinned audio bytes.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import baseline from '../tests/fixtures/speech/interview-v1.json' with { type: 'json' }

export { baseline }
const root = new URL('../', import.meta.url)
export const audioFile = fileURLToPath(new URL(baseline.audio.path, root))

function readPinned(entry) {
  const bytes = readFileSync(new URL(entry.path, root))
  if (createHash('sha256').update(bytes).digest('hex') !== entry.sha256)
    throw Error(baseline.id + ' 校验失败，停止使用 ' + entry.path)
  return bytes
}

export const readAudio = () => readPinned(baseline.audio)
const chars = (text) => Array.from(text.toLowerCase().replace(/[\p{P}\s]/gu, ''))
const expected = (reference) => chars(reference.transcript.map((turn) => turn.text).join(''))

export function readReference() {
  const reference = JSON.parse(readPinned(baseline.reference).toString('utf8'))
  const { transcript, duration } = reference
  assert.equal(duration, baseline.audio.durationSeconds)
  assert.equal(transcript.length, baseline.reference.turns)
  assert.equal(new Set(transcript.map((turn) => turn.who)).size, baseline.reference.speakers)
  assert.equal(expected(reference).length, baseline.reference.characters)
  for (const [i, turn] of transcript.entries()) {
    assert.ok(turn.text.trim() && Number.isInteger(turn.who))
    assert.ok(turn.at < duration && (i === 0 ? turn.at === 0 : turn.at > transcript[i - 1].at))
  }
  return reference
}

// CER retains Chinese vs Arabic numerals. The transcript is only a reference when scoring ASR.
export function recognition(reference, observed) {
  const target = expected(reference)
  const actual = chars(observed)
  let prev = Array.from({ length: actual.length + 1 }, (_, i) => i)
  for (const [i, c] of target.entries()) {
    const row = [i + 1]
    for (const [j, d] of actual.entries())
      row.push(Math.min(row[j] + 1, prev[j + 1] + 1, prev[j] + Number(c !== d)))
    prev = row
  }
  const errors = prev.at(-1)
  return { chars: target.length, observed: actual.length, errors, CER: errors / target.length }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  readAudio()
  readReference()
  const { id, audio, reference } = baseline
  console.log(id, '合成访谈与参考稿 SHA-256 均匹配')
  console.log(audio.path, audio.durationSeconds + ' 秒', audio.sampleRate + ' Hz', audio.channels + ' 声道')
  console.log(
    reference.path,
    reference.speakers + ' 人',
    reference.turns + ' 段',
    reference.characters + ' 字',
  )
}
