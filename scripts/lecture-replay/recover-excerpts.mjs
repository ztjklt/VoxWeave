// Recover only post-test diagnostic inputs. Require a match to each recorded
// final digest; never pass any of these strings to the app or a web service.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { restoreTurns } from './restore-blind.mjs'
import { digest, extractAfterStop } from './extract-blind.mjs'
process.env.ZHIYU_SPEECH_HOME = join(homedir(), 'Library/Application Support/织语/Speech')
const { createWorker } = await import('../../server/local.js')
for (const run of process.argv.slice(2)) {
  const { turns, truncatedTailSamples, inserted } = restoreTurns(run, join(run, 'blind/source.wav'))
  const finals = JSON.parse(readFileSync(join(run, 'events.json'))).filter((e) => e.operation === 'final')
  assert.equal(turns.length, finals.length)
  const { promise, resolve, reject } = Promise.withResolvers()
  const engine = createWorker('', true, resolve, () => reject(Error('离线复算未完成')))
  try {
    await promise
    const rows = []
    for (const [i, turn] of turns.entries()) {
      const f = finals[i]
      assert.deepEqual([f.at, f.to], [turn.at, turn.to])
      const { text, speaker, speakerReview } = await engine.run(turn.pcm, 'final')
      const matched = (text ? digest(text.trim()) : null) === f.digest
      if (!matched) {
        console.log('unmatched, ending matched prefix', i, f.at)
        break
      }
      if (text) rows.push({ ms: f.ms, text: text.trim(), speaker, speakerReview })
    }
    const candidates = extractAfterStop(rows)
    console.log(run, {
      truncatedTailSamples,
      inserted,
      matched: candidates.length,
      expected: finals.filter((f) => f.length).length,
    })
    writeFileSync(join(run, 'verified-excerpts.json'), JSON.stringify(candidates, null, 2), {
      flag: 'wx',
      mode: 0o600,
    })
  } finally {
    engine.stop()
  }
}
