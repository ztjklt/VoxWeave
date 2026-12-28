// Replay the cached lecture through the production ASR. Default to wall time.
// No HTTP, model downloads, external credentials, or microphone access.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { EventEmitter, once } from 'node:events'
import { readFileSync, writeFileSync, mkdirSync, existsSync, mkdtempSync, symlinkSync, rmSync } from 'node:fs'
import { setTimeout as sleep, setImmediate as flushQueue } from 'node:timers/promises'
import { homedir, loadavg } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// Re-create only the four ASR source files for an optional old-version run,
// without checking out or editing anything in the shared working tree.
const args = process.argv.slice(2)
const path = 'output/语速迭代'
const flags = new Set(args.filter((a) => a.startsWith('--')))
const trace = [...flags].find((f) => /^--trace=[A-Za-z0-9_-]+$/.test(f))
const vocabulary = [...flags].find((f) => /^--terms=.{1,160}$/u.test(f))
const trial = [...flags].find((f) => /^--trial=.+\.app$/u.test(f))
if (trace && flags.has('--fixed-load')) throw Error('时序复现和恒定耗时不能同时使用')
const fixed = flags.has('--fixed-load') || !!trace
const preload = fixed || flags.has('--preload')
const budget = flags.has('--fixed-load') ? JSON.parse(readFileSync(path + '/等时调度模拟.json')).budget : null
const variants = ['--baseline', '--pause-before', '--pause-window'].filter((f) => flags.has(f))
if (
  variants.length > 1 ||
  (trial && variants.length) ||
  [...flags].some((f) => ![...variants, '--preload', '--fixed-load', trace, vocabulary, trial].includes(f))
)
  throw Error('请选择一个已知的本地版本')
process.env.PYTHONDONTWRITEBYTECODE = '1'
process.env.HF_HUB_OFFLINE = '1'
process.env.HF_HUB_DISABLE_TELEMETRY = '1'
const files = ['listening.js', 'speech.js', 'local.js', 'local_asr.py']
let dir = 'server'
const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')
if (trial) {
  const app = resolve(trial.slice(8))
  const { verifyApp } = await import('../mac-app.mjs')
  verifyApp(app, true)
  dir = resolve(app, 'Contents/Resources/app/server')
  if (
    !JSON.parse(readFileSync(resolve(dir, '../package.json'))).zhiyuTrial ||
    files.some((f) => hash(resolve(dir, f)) !== hash(resolve('server', f)))
  )
    throw Error('本机试用版语音模块与当前工程不一致')
  // Mirror desktop/edition.js. No personal profile or credentials are opened.
  process.env.ZHIYU_SPEECH_HOME = resolve(homedir(), 'Library/Application Support/织语/Speech')
}
if (variants.length) {
  const variant = variants[0].slice(2)
  const base = '27ff069f30788d4e35cb9a61000167d898dcb165'
  const tmp = mkdtempSync('scripts/speech-latency/.baseline-')
  process.on('exit', () => rmSync(tmp, { recursive: true, force: true }))
  dir = tmp + '/server'
  mkdirSync(dir)
  for (const f of files) writeFileSync(dir + '/' + f, execFileSync('git', ['show', base + ':server/' + f]))
  if (variant !== 'baseline') {
    // These two uncommitted revisions were recovered from the original runs.
    // Check every source against the recorded SHA-256 before importing it.
    const expected = JSON.parse(readFileSync(path + '/' + variant + '-long.json')).sources
    execFileSync('patch', ['-s', '-f', '-p0', '-i', resolve(path, variant + '.patch')], { cwd: tmp })
    for (const f of files) if (hash(dir + '/' + f) !== expected[f]) throw Error('历史版本不符 ' + f)
  }
  for (const f of ['shortClauses.js', 'secondPass.js', 'funAsr.js', 'providers.js'])
    symlinkSync(resolve('server/' + f), dir + '/' + f)
  for (const f of ['src', '.venv', '.models']) symlinkSync(resolve(f), tmp + '/' + f)
}
const { connectSpeech } = await import(pathToFileURL(resolve(dir, 'speech.js')))
const { createWorker, localSupport } = await import(pathToFileURL(resolve(dir, 'local.js')))

const [label, ...chosen] = args.filter((a) => !flags.has(a))
if (!label || !/^[A-Za-z0-9_-]+$/.test(label))
  throw Error(
    'node scripts/speech-latency/run.mjs [--fixed-load | --preload | --trace=label] [--terms=词表] [--trial=应用路径.app | --pause-before | --pause-window | --baseline] <label> [opening wetland university long survey promise lossContinuous promiseContinuous]',
  )
mkdirSync(path, { recursive: true })
const recording = 'output/原声随讲复测/复录/source.mp3'
const audioHash = hash(recording)
if (audioHash !== JSON.parse(readFileSync('output/城市规划字幕对齐/alignment.json')).audioHash)
  throw Error('录音和对齐表不符')
if (!localSupport().whisper || !localSupport().speakers) throw Error('缺少本机 Whisper 或分人模型')
const clips = {
  opening: [79.1, 113.3],
  wetland: [389.3, 402.4],
  university: [588.1, 615.1],
  long: [402.3, 427.8],
  survey: [374, 389.3],
  promise: [484, 502.5],
  // Keep the real following words. A stop packet immediately after a
  // verb would test forced finalization rather than continuous speaking.
  lossContinuous: [374, 417],
  promiseContinuous: [484, 510.5],
}
const sources = Object.fromEntries(files.map((f) => [f, hash(dir + '/' + f)]))
class Socket extends EventEmitter {
  readyState = 1
  send(line) {
    this.emit('reply', JSON.parse(line))
  }
  close() {
    if (this.readyState !== 1) return
    this.readyState = 3
    this.emit('close')
  }
}
for (const name of chosen.length ? chosen : ['opening', 'wetland', 'university', 'long']) {
  if (!Object.hasOwn(clips, name)) throw Error('未知片段')
  const out = path + '/' + label + '-' + name + '.json'
  if (existsSync(out)) throw Error('请指定新名称，保留既有录制 ' + out)
  const [start, end] = clips[name]
  const pcm = execFileSync(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-i',
      recording,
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
  const total = Math.round((end - start) * 10)
  if (pcm.length !== total * 4800) throw Error('请检查原声时长')
  const pcmHash = createHash('sha256').update(pcm).digest('hex')
  const traceFile = trace && trace.slice(8) + '-' + name + '.json'
  const timing = traceFile && JSON.parse(readFileSync(path + '/' + traceFile))
  if (timing && (timing.timing !== 'wall' || timing.pcmHash !== pcmHash || timing.lags.length !== total))
    throw Error('时序复现要求同一段原声的实测记录')
  const ws = new Socket()
  const events = [],
    jobs = [],
    lags = []
  const loadStart = loadavg()
  let anchor = performance.now(),
    clock,
    pending,
    frame = 0
  const now = () => clock ?? Math.round(performance.now() - anchor)
  // Keep the real model and production queue. Only the time at which each
  // result becomes available is controlled. Never score this as wall time.
  async function advance(until) {
    await flushQueue()
    while (pending && pending.at <= until) {
      const task = pending
      pending = null
      clock = task.at
      await task.release()
      await flushQueue()
    }
    if (Number.isFinite(until)) clock = until
  }
  const provider = 'whisper-speakers'
  const terms = vocabulary?.slice('--terms='.length) || '广州、东山口、越秀区、环评、中山大学、中轴线'
  let prepared, fail
  if (preload) {
    await new Promise((resolve, reject) => {
      fail = reject
      prepared = createWorker(terms, true, resolve, (error) => fail(error))
    })
    console.log(name, 'model loaded in', now(), 'ms')
  }
  const opts = {
    preview: true,
    review: true,
    worker(hints, split, ready, onError) {
      const worker = prepared || createWorker(hints, split, ready, onError)
      if (prepared) {
        fail = onError
        queueMicrotask(ready)
      }
      return {
        stop: worker.stop,
        async run(buf, mode = 'final', ...args) {
          const job = { mode, frame, start: now(), frames: buf.length / 4800 }
          jobs.push(job)
          const decode = async () => {
            const started = performance.now()
            const result = await worker.run(buf, mode, ...args)
            job.decodeMs = Math.round(performance.now() - started)
            job.ms = now() - job.start
            return result
          }
          if (fixed) {
            // A trace replays the exact input and completion schedule of a
            // previous wall run, but always decodes the audio again.
            const recorded = timing?.jobs[jobs.length - 1]
            if (timing && (recorded?.mode !== mode || recorded.frame !== frame || recorded.start < now()))
              throw Error('解码调度已改变，不能套用先前时序')
            if (recorded) job.start = recorded.start
            const duration = recorded?.ms ?? budget?.[mode]
            if (pending || !(duration > 0)) throw Error('异常的串行解码任务')
            return new Promise((resolve, reject) => {
              pending = { at: job.start + duration, release: () => decode().then(resolve, reject) }
            })
          }
          return decode()
        },
      }
    },
  }
  const ready = once(ws, 'reply')
  const closed = once(ws, 'close')
  ws.on('reply', (item) => {
    events.push({ ms: now(), frame, item })
    if ('partial' in item || 'final' in item || item.error)
      console.log(name, now(), frame, item.partial ?? item.final ?? item.error)
  })
  connectSpeech(ws, {}, provider, terms, undefined, opts)
  const [hello] = await ready
  if (!hello.ready) throw Error(hello.error || '模型未就绪')
  anchor = performance.now()
  if (fixed) clock = 0
  try {
    for (let tick = 1; tick <= total; tick++) {
      if (fixed) await advance(tick * 100 + (timing?.lags[tick - 1] ?? 0))
      else await sleep(Math.max(0, tick * 100 - now()))
      frame = tick
      if (ws.readyState !== 1) throw Error('本机服务提前结束')
      lags.push(now() - frame * 100)
      ws.emit('message', pcm.subarray((frame - 1) * 4800, frame * 4800), true)
      if (fixed) await flushQueue()
    }
    frame = total
    ws.emit('message', Buffer.from('stop'), false)
    if (fixed) await advance(Infinity)
    await closed
    if (!events.at(-1)?.item.end || events.some(({ item }) => item.error || item.warning))
      throw Error('未完整收到本机识别结果')
    if (
      timing &&
      (jobs.length !== timing.jobs.length || timing.terms !== terms || timing.provider !== provider)
    )
      throw Error('未复现原始时序')
    writeFileSync(
      out,
      JSON.stringify(
        {
          name,
          start,
          end,
          total,
          provider,
          ...(trial && { macTrial: true }),
          terms,
          sources,
          audioHash,
          lags,
          events,
          jobs,
          preload,
          pcmHash,
          timing: trace ? 'trace' : fixed ? 'fixed-load' : 'wall',
          traceFile,
          budget,
          loadStart,
          loadEnd: loadavg(),
          device:
            process.env.FORMA_ASR_DEVICE ||
            (process.platform === 'darwin' && process.arch === 'arm64' ? 'mps' : 'cpu'),
        },
        null,
        2,
      ) + '\n',
      { flag: 'wx' },
    )
    console.log('saved', out, now())
  } finally {
    ws.close()
  }
}
