// Offline diagnostic for a previous capture. No requests, raw audio exports,
// recited text, model responses or glossary entries in the report.
//   node scripts/lecture-replay/diagnose-gaps.mjs --signals
//   node scripts/lecture-replay/diagnose-gaps.mjs --run [new-output.json]
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { restoreTurns } from './restore-blind.mjs'
import { energyProfile } from './listen-mac.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const base = join(root, 'output/盲测原声')
const [mode = '--signals', destination] = process.argv.slice(2)
assert.ok(['--signals', '--run'].includes(mode), 'Use --signals or --run')
const output = resolve(destination || join(base, '首批对照/缺口定位/diagnosis.json'))
if (mode === '--run') assert.ok(!existsSync(output), 'Choose a new report path')
const inputFile = join(base, 'input.webm')
const { turns, inserted, input, audit, pre } = restoreTurns(join(base, '实录'), inputFile)
// The timestamps below select archived rows for inspection only. They are
// never passed to the recognizer. Include the row following the first gap.
const selected = [26, 38, 452].map((second) => {
  const matches = turns.filter((t) => Math.floor(t.at) === second)
  assert.equal(matches.length, 1, 'Unexpected microphone segmentation')
  return matches[0]
})
const report = {
  diagnostic: 'offline-reconstruction',
  recordedPcmRetained: false,
  inputEnergyBinsMatched: input.length,
  binMs: 10,
  leadSamplesAt24000Hz: pre / 2,
  inserted,
  segmentedTurns: turns.length,
  recordedNonemptyFinals: audit.finals,
  sourceVerified: true,
  rows: selected.map(({ at, to, pcm }) => ({
    inputStart: at,
    inputEnd: to,
    pcmSeconds: pcm.length / 48000,
    active10msBins: energyProfile(pcm).filter((n) => n >= 49).length,
  })),
}
if (mode === '--run') {
  const python = join(homedir(), 'Library/Application Support/织语/Speech/.venv/bin/python')
  const results = JSON.parse(
    execFileSync(python, [fileURLToPath(new URL('diagnose-gaps.py', import.meta.url))], {
      input: JSON.stringify(selected.map(({ pcm }) => pcm.toString('base64'))),
      cwd: root,
      env: {
        PATH: process.env.PATH,
        HOME: homedir(),
        PYTHONDONTWRITEBYTECODE: '1',
        HF_HUB_OFFLINE: '1',
        OMP_NUM_THREADS: '4',
      },
    }),
  )
  assert.equal(results.length, report.rows.length)
  for (const [i, result] of results.entries()) Object.assign(report.rows[i], result)
  mkdirSync(dirname(output), { recursive: true })
  writeFileSync(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' })
}
console.log(JSON.stringify(report, null, 2))
