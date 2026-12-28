import { glossary, creditLine } from '../src/terms.js'
import { spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { availableParallelism, homedir, totalmem } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const speechHome = process.env.ZHIYU_SPEECH_HOME || root
const python = join(speechHome, '.venv/bin/python')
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
export const localSupport = () => ({
  whisper: !!modelDir() && existsSync(python),
  speakers: existsSync(embedding),
})
// Whisper can repeat a long list of names over quiet or ambiguous speech.
// Offer only names already suggested by the previous draft of this turn.
// This is a decoder hint, never a direct spelling substitution.
export function draftHints(glossary, previous = '', beforePause = '') {
  const text = previous.replace(/[\p{P}\s]/gu, '').slice(-50)
  if (text.length < 2) return ''
  const terms = glossary.split('、').filter(Boolean)
  // These two partials occurred at the start of the library's name in a
  // rehearsal. Require the uninterrupted name before another place is spoken.
  const library = /^(?:月塑区|岳树区)图书馆(?:[跟根和与]|[。！？,.!?])?$/u.exec(previous.trim())
  if (library && (terms.includes('越秀区') || terms.includes('越秀区图书馆'))) {
    const competing = terms.some(name => name !== '越秀区' && name !== '越秀区图书馆' &&
      (name.includes('区') || name.endsWith('图书馆') || library[0].includes(name)))
    if (!competing) return '越秀区图书馆'
  }
  const candidates = []
  const recent = previous.slice(-50)
  for (const name of terms) {
    if (!/^[一-龥A-Za-z]{2,10}$/.test(name)) continue
    // Shared place and venue suffixes cannot distinguish neighbouring sites.
    // An explicit alias has already been resolved in the previous draft.
    if (name.endsWith('区') || /区.+馆$/u.test(name) || name.endsWith('图书馆')) {
      if (recent.includes(name)) candidates.push({ name, i: text.lastIndexOf(name) })
      continue
    }
    for (let i = text.length - name.length; i >= 0; i--) {
      const chunk = text.slice(i, i + name.length)
      let misses = 0
      for (let j = 0; j < chunk.length; j++) if (chunk[j] !== name[j]) misses++
      if (!misses || (name.length >= 3 && misses === 1)) {
        candidates.push({ name, i })
        break
      }
    }
  }
  const names = candidates
    .filter(c => !c.name.endsWith('区') ||
      !candidates.some(other => other.i === c.i && other.name === c.name + '图书馆'))
    .sort((a, b) => b.i - a.i)
    .slice(0, 2)
    .map((c) => c.name)
    .join('、')
  if (names || !beforePause) return names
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

export function createWorker(hints, groupSpeakers, onReady, onError, background = false) {
  const terms = glossary(hints)
  const child = spawn(
    python,
    [join(root, 'server/local_asr.py'), modelDir(), ...(groupSpeakers ? [embedding] : [])],
    {
      stdio: ['pipe', 'pipe', 'ignore'],
      env: {
        ...process.env,
        HF_HUB_OFFLINE: '1',
        OMP_NUM_THREADS: '4',
        ...(background && {
          FORMA_ASR_DEVICE: 'cpu', ZHIYU_REVIEW_CPU: '1',
          OPENBLAS_NUM_THREADS: '1', VECLIB_MAXIMUM_THREADS: '1',
        }),
        OPENAI_API_KEY: '',
        GEMINI_API_KEY: '',
        DEEPSEEK_API_KEY: '',
        DASHSCOPE_API_KEY: '',
      },
    },
  )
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
      if (creditLine(msg.text)) {
        msg.uncertainText = msg.text
        msg.text = ''
      }
      const corrected = terms.correct(msg.text)
      job.resolve(corrected === msg.text ? msg : { ...msg, text: corrected, heard: msg.text })
      job = null
    }
  })
  return {
    stop,
    run(pcm, mode = 'final', previous = '', beforePause = '', gapEvidence) {
      return new Promise((resolve, reject) => {
        if (stopped || job) return reject(new Error('worker unavailable'))
        job = { resolve, reject }
        const hints = mode === 'draft' ? draftHints(terms.prompt, previous, beforePause) : terms.prompt
        const witness = mode === 'final' && previous ? previous : undefined
        child.stdin.write(JSON.stringify({ audio: pcm.toString('base64'), hints, mode, witness, gapEvidence }) + '\n')
      })
    },
  }
}
