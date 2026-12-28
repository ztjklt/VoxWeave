// Controlled timing test. Real PCM and production queues, synthetic decoder.
// Reports coverage of voiced 100 ms frames, NOT ASR accuracy or subtitle speed.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { listening } from '../../server/listening.js'
import { segmenter } from '../../server/speech.js'
const previous = execFileSync('git', ['show', '27ff069f30788d4e35cb9a61000167d898dcb165:server/listening.js'])
const { listening: old } = await import('data:text/javascript;base64,' + previous.toString('base64'))
const dir = 'output/语速迭代/'
const clips = ['opening', 'wetland', 'university', 'long'].map((name) =>
  JSON.parse(readFileSync(dir + 'before-' + name + '.json')),
)
const jobs = clips.flatMap((s) => s.jobs)
function stats(samples) {
  const sorted = samples.toSorted((a, b) => a - b)
  const pct = (p) => sorted[Math.ceil(p * sorted.length) - 1]
  const n = sorted.length
  return { n, median: (sorted[(n - 1) >> 1] + sorted[n >> 1]) / 2, p90: pct(0.9), max: sorted.at(-1) }
}
const budget = Object.fromEntries(
  ['draft', 'final', 'review'].map((mode) => [
    mode,
    stats(jobs.filter((j) => j.mode === mode).map((j) => j.ms)).median,
  ]),
)
async function replay(create, pcm, metrics) {
  let now = 0,
    stopping = false,
    running = null,
    chunks = [],
    hits = [],
    voice = []
  const queue = [],
    all = []
  function run(pcm, mode = 'final') {
    const stop = now + budget[mode]
    // Overlapping quiet context in a draft is not new audio.
    const text = String(mode === 'draft' && create === listening ? chunks.length : pcm.length / 4800)
    if (mode === 'draft') metrics.work++
    return new Promise((resolve) => {
      running = { stop, done: () => resolve({ text }) }
    })
  }
  const helper = create({
    active: () => true,
    preview: true,
    review: true,
    localPreview: true,
    finalPending: () => !stopping && all.length > 0 && all.at(-1).lag === undefined,
    run,
    enqueue: (fn) => queue.push(fn),
    send(item) {
      if (!item.partial) return
      const turn = all[Number(item.id.slice('local-'.length))]
      const target = turn?.hits ?? hits
      target.push([+item.partial, now])
    },
  })
  const vad = segmenter(
    (frame, speech, remaining) => {
      chunks.push(frame)
      if (speech) voice.push([chunks.length, now])
      helper.frame(frame, speech, remaining)
    },
    (at, to, breath) => {
      const audio = Buffer.concat(chunks)
      const turn = { at: Math.round(at * 1000), to: Math.round(to * 1000), voice, hits }
      all.push(turn)
      chunks = []
      voice = []
      hits = []
      queue.push(async () => {
        await run(audio)
        turn.hits.push([audio.length / 4800, now])
        turn.lag = now - turn.to
      })
      helper.commit(audio, at, to, breath)
    },
    4,
    125,
    create === listening,
  )
  async function until(limit) {
    while (true) {
      while (!running && queue.length) {
        queue.shift()()
        await Promise.resolve()
      }
      if (!running || running.stop > limit) break
      const job = running
      now = job.stop
      running = null
      job.done()
      await Promise.resolve()
    }
    if (Number.isFinite(limit)) now = limit
  }
  for (let i = 0; i < pcm.length; i += 4800) {
    await until((i / 4800 + 1) * 100)
    vad.frame(pcm.subarray(i, i + 4800))
    if (now % 1000 === 0 && !vad.speaking) helper.tick(now / 1000)
  }
  stopping = true
  vad.finish()
  helper.finish()
  await until(Infinity)
  for (const { at, voice, hits, lag } of all) {
    metrics.utterance.push(hits[0][1] - at)
    metrics.final.push(lag)
    for (const [frame, time] of voice) {
      const event = hits.find(([length]) => length >= frame)
      metrics.audio.push(event[1] - time)
    }
  }
}
const summary = { budget },
  data = () => ({ audio: [], utterance: [], final: [], work: 0 })
const before = data(),
  after = data()
for (const { start, end, total } of clips) {
  const pcm = execFileSync(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-i',
      'output/原声随讲复测/复录/source.mp3',
      '-ss',
      String(start),
      '-to',
      String(end),
      '-ac',
      '1',
      '-ar',
      '24000',
      '-f',
      's16le',
      'pipe:1',
    ],
    { maxBuffer: 12e6 },
  )
  if (pcm.length !== total * 4800) throw Error('Unexpected clip duration')
  await replay(old, pcm, before)
  await replay(listening, pcm, after)
}
for (const [label, result] of Object.entries({ before, after })) {
  summary[label] = {
    first: stats(result.utterance),
    final: stats(result.final),
    voice: stats(result.audio),
    drafts: result.work,
  }
}
console.log(summary)
if (!process.argv.includes('--dry-run'))
  writeFileSync(dir + '等时调度模拟.json', JSON.stringify(summary, null, 2) + '\n')
