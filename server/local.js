import { speechHomeFor } from './speechHome.js'
import { createPreviewLane } from './previewLane.js'
import { restrictedReading } from './speechPrivacy.js'
import { explicitRemoval, noRecord } from '../src/withdrawal.js'
import { similarSound, venueHint } from '../src/phonetics.js'
import { glossary, creditLine, insideIdentifier, termBudget, privateHint, conflictingFacts } from '../src/terms.js'
import { disputedName, personalName, readingKey } from '../src/nameReading.js'
import { spawn } from 'node:child_process'
import { channel } from 'node:diagnostics_channel'
import { existsSync, readdirSync, statfsSync } from 'node:fs'
import { availableParallelism, homedir, totalmem } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const speechHome = speechHomeFor(root)
// Windows venv puts the interpreter in Scripts/, macOS/Linux in bin/.
// Resolve against speechHome so the desktop app's relocated Speech dir also works.
const python =
  [
    join(speechHome, '.venv/Scripts/python.exe'),
    join(speechHome, '.venv/bin/python'),
    join(speechHome, '.venv/bin/python3'),
  ].find(existsSync) ||
  join(speechHome, process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python')
const embedding = join(speechHome, '.models/speaker.onnx')
function modelDir() {
  const cached = join(
    homedir(),
    '.cache/huggingface/hub/models--mobiuslabsgmbh--faster-whisper-large-v3-turbo/snapshots',
  )
  let dirs = []
  try {
    dirs = readdirSync(cached).map((id) => join(cached, id))
  } catch {}
  return [process.env.FORMA_ASR_PATH, join(speechHome, '.models/whisper'), ...dirs].find(
    (p) => p && ['model.bin', 'tokenizer.json', 'config.json'].every((file) => existsSync(join(p, file))),
  )
}
export function localWhisperCheck() {
  const pyOk = existsSync(python)
  const model = modelDir()
  const missing = []
  if (!pyOk) missing.push('本机 Python 虚拟环境（.venv/Scripts/python.exe 或 .venv/bin/python）')
  if (!model) missing.push('Whisper 模型目录（需含 model.bin、tokenizer.json、config.json）')
  let freeGb = null
  try {
    const stat = statfsSync(speechHome)
    freeGb = Math.round(((stat.bavail * stat.bsize) / 1024 ** 3) * 10) / 10
    if (freeGb < 2) missing.push('至少 2 GB 可用磁盘空间（当前 ' + freeGb + ' GB）')
  } catch {}
  return {
    ready: !!model && pyOk,
    python: pyOk ? python : '',
    model: model || '',
    missing,
    freeGb,
  }
}
export const localSupport = () => {
  const check = localWhisperCheck()
  return {
    whisper: check.ready,
    whisperCheck: { ready: check.ready, missing: check.missing, freeGb: check.freeGb },
    speakers: existsSync(embedding),
  }
}
// JSON lines carry raw Chinese (ensure_ascii=False) and Node reads stdout as
// UTF-8. Pin the child's encoding so Windows launches from Explorer (system
// code page GBK, no PYTHONUTF8 in the environment) never turn words into U+FFFD.
export function workerEnv(background = false) {
  return {
    ...process.env,
    PYTHONIOENCODING: 'utf-8',
    PYTHONUTF8: '1',
    HF_HUB_OFFLINE: '1',
    OMP_NUM_THREADS: '4',
    ...(background && {
      FORMA_ASR_DEVICE: 'cpu',
      ZHIYU_REVIEW_CPU: '1',
      OPENBLAS_NUM_THREADS: '1',
      VECLIB_MAXIMUM_THREADS: '1',
    }),
    OPENAI_API_KEY: '',
    GEMINI_API_KEY: '',
    DEEPSEEK_API_KEY: '',
    DASHSCOPE_API_KEY: '',
  }
}
// Whisper can repeat a long list of names over quiet or ambiguous speech.
// Offer only names already suggested by the previous draft of this turn.
// This is a decoder hint, never a direct spelling substitution.
function literalDraft(text, name) {
  const accept = (i, word) => !insideIdentifier(text, i, word) &&
    !personalName(text.slice(0, i), text.slice(i + word.length))
  for (let i = text.lastIndexOf(name); i >= 0; i = text.lastIndexOf(name, i - 1)) {
    if (accept(i, name)) return i
    if (!i) break
  }
  if (!/^[A-Z]{3,8}$/u.test(name)) return -1
  for (const hit of text.matchAll(/(?:[A-Z][ \t]+){2,}[A-Z]/gu))
    if (hit[0].replace(/\s/gu, '') === name && accept(hit.index, hit[0])) return hit.index
  return -1
}

export function draftHints(glossary, previous = '', beforePause = '') {
  const text = previous.replace(/[\p{P}\s]/gu, '').slice(-50)
  if (text.length < 2 || disputedName(previous) || privateHint(previous) || restrictedReading(previous)) return ''
  const terms = termBudget(glossary).terms
  const counts = new Map()
  for (const name of terms) {
    const key = readingKey(name)
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  // Require the entire spoken venue and a unique session-supplied place.
  const venue = venueHint(terms, previous)
  if (venue) return venue
  const candidates = []
  const recent = previous.slice(-50)
  for (const name of terms) {
    if (counts.get(readingKey(name)) !== 1) continue
    if (!/^[一-龥]{2,10}$/u.test(name)) {
      const at = literalDraft(recent, name)
      if (at >= 0) {
        const i = recent.slice(0, at).replace(/[\p{P}\s]/gu, '').length
        candidates.push({ name, i })
      }
      continue
    }
    // Shared place and venue suffixes cannot distinguish neighbouring sites.
    // An explicit alias has already been resolved in the previous draft.
    if (name.endsWith('区') || /区.+馆$/u.test(name) || name.endsWith('图书馆')) {
      if (literalDraft(recent, name) >= 0) candidates.push({ name, i: text.lastIndexOf(name) })
      continue
    }
    for (let i = text.length - name.length; i >= 0; i--) {
      const chunk = text.slice(i, i + name.length)
      let misses = 0, changed
      for (let j = 0; j < chunk.length; j++) if (chunk[j] !== name[j]) { misses++; changed = j }
      if ((!misses || (name.length >= 3 && misses === 1 && similarSound(chunk[changed], name[changed]) &&
          !conflictingFacts(chunk, name))) &&
          !personalName(text.slice(0, i), text.slice(i + name.length)) &&
          !insideIdentifier(text, i, chunk)) {
        candidates.push({ name, i, misses })
        break
      }
    }
  }
  const names = candidates
    .filter(c => !c.misses || !candidates.some(other =>
      other !== c && other.i === c.i && other.name.length === c.name.length))
    .filter(c => !c.name.endsWith('区') ||
      !candidates.some(other => other.i === c.i && other.name === c.name + '图书馆'))
    .sort((a, b) => b.i - a.i)
    .slice(0, 2)
    .map((c) => c.name)
    .join('、')
  if (names || candidates.length || !beforePause || disputedName(beforePause) || restrictedReading(beforePause)) return names
  // Keep a short spelling cue from before the pause, never a rolling
  // transcript. Omit short fragments, numbers and mixed-language cues.
  const phrase = beforePause.replace(/[。！？]$/u, '')
  if (!/^\p{Script=Han}{12,}$/u.test(phrase) || /[零〇一二三四五六七八九十百千万亿两]/.test(phrase)) return ''
  return phrase.slice(-10) + '。'
}

// A CPU copy of the offline model has a substantial startup working set.
// On smaller machines keep the single-worker, pause-aware review path.
export function backgroundReviewSupported() {
  return process.platform === 'darwin' && process.arch === 'arm64' &&
    (!process.env.FORMA_ASR_DEVICE || process.env.FORMA_ASR_DEVICE === 'mps') &&
    availableParallelism() >= 8 && totalmem() >= 24 * 1024 ** 3
}

// Only the local session owner may opt into speculative drafts. Keep the
// primary recognizer, its readiness report and the review slot independent.
export function createLocalPreview(trialDir) {
  try {
    if (!backgroundReviewSupported() || !existsSync(python)) return
    const lane = createPreviewLane(python, root, undefined, { trialDir })
    if (!lane) return
    // The session owner must bind the current grant and queue before PCM
    // can be read. Never forward a degenerate signal to either recognizer.
    let bound = false
    return {
      ...lane,
      watch(active, pending) {
        lane.watch(active, pending)
        bound = true
      },
      available: () => bound && lane.available(),
      run(pcm, correct) {
        if (!bound || !lane.available() || !Buffer.isBuffer(pcm) || pcm.length > 4800 * 160 || localNonSpeech(pcm))
          return Promise.resolve({})
        let withheld
        return lane.run(pcm, raw => {
          // Do not let a lexical replacement mask a restriction in either
          // direction. The regular recognizer still processes the whole turn.
          // False still means private. True additionally forbids retention.
          if (restrictedReading(raw)) {
            withheld = noRecord.test(raw)
            return ''
          }
          if (explicitRemoval.test(raw)) return ''
          const text = correct ? correct(raw) : raw
          if (typeof text !== 'string') return ''
          const value = text.trim()
          if (restrictedReading(value)) {
            withheld = noRecord.test(value)
            return ''
          }
          return value.length <= 384 && value && !creditLine(value) && !explicitRemoval.test(value) ? value : ''
        }).then(result => withheld === undefined ? result : { withheld })
      },
    }
  } catch {
    return undefined
  }
}

// Exact sampled sinusoids satisfy x[n-L] + x[n+L] = a*x[n]. Test more
// than one lag, including across packet edges. Keep changes of frequency,
// phase and weak harmonics: some short voiced replies have steady volume.
function singleTone(pcm, start, end) {
  for (const lag of [2, 34, 82]) {
    let power = 0, cross = 0
    for (let i = start + lag; i < start + 960 - lag; i += 2) {
      const sample = pcm.readInt16LE(i)
      power += sample * sample
      cross += sample * (pcm.readInt16LE(i - lag) + pcm.readInt16LE(i + lag))
    }
    if (!power || Math.abs(cross) > 2 * power) return false
    const ratio = cross / power
    for (let i = start + lag; i < end - lag; i += 2) {
      const pair = pcm.readInt16LE(i - lag) + pcm.readInt16LE(i + lag)
      if (Math.abs(pair - ratio * pcm.readInt16LE(i)) > 2.2) return false
    }
  }
  return true
}

// A stationary *bounded uniform* source has predictable density right up
// to its two limits. Keep filtered, modulated or mixed noise for decoding.
function flatEdges(pcm, start, end, peak) {
  let extremes = 0
  for (let i = start; i < end; i += 2)
    if (Math.abs(pcm.readInt16LE(i)) >= peak * .9975) extremes++
  return extremes > (end - start) / 2 * .0013
}

// Strong evidence only. An uncertain or quiet signal must retain the
// normal local decoder and its speaker, review and privacy checks.
export function localNonSpeech(pcm) {
  if (!Buffer.isBuffer(pcm) || !pcm.length || pcm.length % 4800) return ''
  const bins = 480 // 20 ms, PCM16 mono at 24 kHz
  let tonal = true, flat = true, impulse = false, start, end
  let minPeak = Infinity, maxPeak = 0, minPower = Infinity, maxPower = 0
  let total = 0, adjacent = 0
  for (let off = 0; off < pcm.length; off += bins * 2) {
    let peak = 0, power = 0, dot = 0, previous, nonzero = 0, constant = true
    for (let pos = off; pos < off + bins * 2; pos += 2) {
      const sample = pcm.readInt16LE(pos)
      if (sample) nonzero++
      if (previous !== undefined) {
        if (sample !== previous) constant = false
        dot += sample * previous
      }
      power += sample * sample
      peak = Math.max(peak, Math.abs(sample))
      previous = sample
    }
    if (constant) continue
    if (impulse || (end && off !== end)) return ''
    if (nonzero === 1) {
      if (end) return ''
      impulse = true
      continue
    }
    start ??= off
    end = off + bins * 2
    minPeak = Math.min(minPeak, peak)
    maxPeak = Math.max(maxPeak, peak)
    minPower = Math.min(minPower, power)
    maxPower = Math.max(maxPower, power)
    total += power
    adjacent += dot
    if (tonal) tonal = maxPeak - minPeak <= Math.max(2, .002 * maxPeak)
    if (flat) flat = minPeak >= .97 * maxPeak && minPower >= .66 * maxPower &&
      Math.abs(dot) <= .21 * power
    if (!tonal && !flat) return ''
  }
  if (!end) return impulse ? 'impulse' : 'constant'
  const samples = (end - start) / 2
  if (tonal && samples >= 2400 && minPeak >= 100 && singleTone(pcm, start, end)) return 'tone'
  if (flat && samples >= 9600 && Math.abs(adjacent) < .04 * total &&
      Math.abs(total * 3 / (samples * maxPeak ** 2) - 1) < .06 &&
      flatEdges(pcm, start, end, maxPeak)) return 'stationary'
  return ''
}

// Only the in-flight turn may need to reapply a revoked alias. Do not add
// another raw transcript field to the worker result or serialized events.
const aliasInputs = new WeakMap()
export const aliasSource = reading => aliasInputs.get(reading)

// Strip the optional worker marker before normalizing. Only closed
// categories are associated with the local result, never with socket data.
const audit = channel('zhiyu.speech.audit')
const qualities = new WeakMap()
const holdReasons = new Set(['tail-match', 'tail-veto', 'scope-veto', 'review-only', 'alignment', 'guarded'])
export const localQuality = reading => qualities.get(reading)
export function localReading(msg, correct) {
  if (!Object.hasOwn(msg, 'audit13')) return normalizeReading(msg, correct)
  const flags = msg.audit13
  delete msg.audit13
  const reading = normalizeReading(msg, correct)
  if (audit.hasSubscribers && Array.isArray(flags) &&
      ['low', 'kept', 'empty', 'non-speech', 'too-short'].includes(flags[0]) && typeof flags[1] === 'boolean') {
    const hold = !reading.text && reading.gapReview && flags.length === 3 && holdReasons.has(flags[2])
    qualities.set(reading, { first: flags[0], retry: flags[1] ? 'yes' : 'no', ...(hold && { hold: flags[2] }) })
  }
  return reading
}

function normalizeReading(msg, correct) {
  if (creditLine(msg.text)) return { ...msg, uncertainText: msg.text, text: '' }
  if (!msg.text || restrictedReading(msg.text) || explicitRemoval.test(msg.text.trim()) ||
      msg.private || msg.speakerReview || msg.uncertainText || msg.gapReview ||
      (msg.heard && (restrictedReading(msg.heard) || disputedName(msg.heard)))) return msg
  const text = correct(msg.text)
  if (text === msg.text) return msg
  const result = { ...msg, text, heard: msg.heard || msg.text }
  aliasInputs.set(result, msg.text)
  return result
}

export function createWorker(hints, groupSpeakers, onReady, onError, background = false) {
  let terms = glossary(hints)
  const child = spawn(
    python,
    [join(root, 'server/local_asr.py'), modelDir(), ...(groupSpeakers ? [embedding] : [])],
    {
      stdio: ['pipe', 'pipe', 'ignore'],
      env: workerEnv(background),
    },
  )
  // A child can still own the model after kill() returns. Only a real
  // process close permits the optional background slot to be replaced.
  const closed = new Promise(resolve => child.once('close', resolve))
  let stopped = false,
    job
  function fail() {
    if (stopped) return
    stop()
    onError('本机听写未完成，请检查语音环境与模型')
  }
  function stop() {
    if (stopped) return
    stopped = true
    job?.reject(new Error('stopped'))
    job = null
    child.kill()
  }
  child.on('exit', fail)
  child.on('error', fail)
  child.stdin.on('error', fail)
  createInterface({ input: child.stdout }).on('line', (line) => {
    let msg
    try {
      msg = JSON.parse(line)
    } catch {
      return fail()
    }
    if (msg.ready) onReady()
    else if (job) {
      job.resolve(localReading(msg, job.correct || terms.correct))
      job = null
    }
  })
  return {
    stop, closed,
    // Refresh decoding context without restarting the Python worker.
    setContext(context) {
      if (stopped) return
      terms =
        context && typeof context === 'object'
          ? { ...context, prompt: context.prompt ?? '', correct: context.correct ?? terms.correct }
          : glossary(context ?? '')
    },
    run(pcm, mode = 'final', previous = '', beforePause = '', gapEvidence, context, permitted) {
      return new Promise((resolve, reject) => {
        if (stopped || job) return reject(new Error('worker unavailable'))
        // Preserve segment order and acknowledgements, including empty
        // finals. Never send a degenerate signal to recognition or enrolment.
        const audit13 = mode === 'final' && audit.hasSubscribers ? true : undefined
        if (localNonSpeech(pcm)) {
          const empty = { text: '' }
          if (audit13) qualities.set(empty, { first: 'non-speech', retry: 'no' })
          return resolve(empty)
        }
        // The sealed turn owns its original snapshot. A withdrawal may
        // narrow the prompt and spelling used for this particular dispatch.
        const sealed = typeof context === 'string' ? { prompt: context } : context ?? terms
        const active = mode === 'final' && permitted ? permitted : sealed
        job = { resolve, reject, correct: active.correct ?? terms.correct }
        const hints = mode === 'draft'
          ? draftHints(active.terms?.join('、') ?? active.prompt ?? '', previous, beforePause)
          : active.prompt
        const witness = mode === 'final' && previous ? previous : undefined
        child.stdin.write(JSON.stringify({ audio: pcm.toString('base64'), hints, mode, witness, gapEvidence, audit13 }) + '\n')
      })
    },
  }
}
