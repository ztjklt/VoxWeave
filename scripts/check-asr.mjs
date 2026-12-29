import { createWorker, localSupport } from '../server/local.js'
import { execFileSync } from 'node:child_process'
import { audioFile, baseline, readAudio, readReference, recognition } from './speech-baseline.mjs'
import { segmenter } from '../server/speech.js'
import assert from 'node:assert/strict'
readAudio()
const audio = readReference()
console.log('Baseline', baseline.id)
const pcm = execFileSync(
  'ffmpeg',
  [
    '-loglevel',
    'error',
    '-i',
    audioFile,
    '-ac',
    '1',
    '-ar',
    '24000',
    '-f',
    's16le',
    'pipe:1',
  ],
  { maxBuffer: 10e6 },
)
assert.ok(localSupport().whisper)
let worker
const start = Date.now()
await new Promise((resolve, reject) => {
  worker = createWorker('', localSupport().speakers, resolve, reject)
})
console.log('Startup ms', Date.now() - start)
let buffers = [],
  parts = [],
  outputs = []
const s = segmenter(
  (buf) => buffers.push(buf),
  () => {
    parts.push(Buffer.concat(buffers))
    buffers = []
  },
  4,
)
for (let i = 0; i < pcm.length; i += 4800) s.frame(pcm.subarray(i, i + 4800))
s.finish()
try {
  for (const part of parts) {
    const t = Date.now(),
      msg = await worker.run(part)
    console.log(Date.now() - t, Math.round(part.length / 48), msg.speaker, msg.text)
    outputs.push(msg.text)
  }
  console.log({
    time: (Date.now() - start) / 1000,
    segments: parts.length,
    ...recognition(audio, outputs.join('')),
  })
} finally {
  worker.stop()
}
