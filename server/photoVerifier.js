import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { photoFiles, photoModelReady, photoRuntime } from './photoModel.js'

const encodedSize = 224 * 224 * 4
const script = fileURLToPath(new URL('./photo_verify.py', import.meta.url))
const safeName = /^[A-Za-z][A-Za-z'-]+(?: [A-Za-z][A-Za-z'-]+){1,6}$/u
const passthrough = ['PATH', 'SystemRoot', 'SYSTEMROOT', 'TEMP', 'TMP', 'TMPDIR', 'LANG', 'LC_ALL']
const env = () => ({
  ...Object.fromEntries(passthrough.filter(k => process.env[k]).map(k => [k, process.env[k]])),
  HF_HUB_OFFLINE: '1', OMP_NUM_THREADS: '1', OPENBLAS_NUM_THREADS: '1',
  VECLIB_MAXIMUM_THREADS: '1', TOKENIZERS_PARALLELISM: 'false',
})

// No URL, user files or executable names are accepted over HTTP. The worker
// can only score a bounded batch of 224x224 RGB thumbnails on this machine.
export function localScores(name, pixels, signal, runtime = photoRuntime()) {
  if (signal?.aborted || !photoModelReady(runtime)) return Promise.resolve(null)
  return new Promise(resolve => {
    const child = spawn(runtime.python, ['-I', '-B', '-X', 'utf8', script, runtime.model], {
      env: env(), stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true,
    })
    let text = ''
    const stop = () => child.kill('SIGKILL')
    const timer = setTimeout(stop, 6500)
    signal?.addEventListener('abort', stop, { once: true })
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', part => {
      text += part
      if (text.length > 1024) stop()
    })
    child.stdin.on('error', () => {})
    child.on('error', () => resolve(null))
    child.once('close', code => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', stop)
      if (!code && !signal?.aborted) {
        try { return resolve(JSON.parse(text)) } catch {}
      }
      resolve(null)
    })
    child.stdin.end(JSON.stringify({ name, pixels, files: photoFiles }))
  })
}

export function createPhotoVerifier({
  ready = photoModelReady, run = localScores, now = Date.now,
} = {}) {
  const tickets = new Map()
  let running
  function expire() {
    const time = now()
    for (const [id, t] of tickets) if (time >= t.until) tickets.delete(id)
  }
  return {
    ready,
    revoke() {
      tickets.clear()
      running?.abort()
    },
    issue(intent, sessionId, term) {
      const name = intent?.gallery || intent?.query
      if (!intent || intent.cached || intent.skip || intent.subject !== term ||
          typeof name !== 'string' || name.length > 64 || !safeName.test(name) || !ready()) return intent
      expire()
      if (tickets.size >= 48) return intent
      const token = randomUUID()
      tickets.set(token, { name, sessionId, until: now() + 60000 })
      return { ...intent, localReview: token }
    },
    async review(input, signal) {
      expire()
      const { token, sessionId, pixels } = input
      const ticket = tickets.get(token)
      if (!ticket || sessionId !== ticket.sessionId || signal?.aborted ||
          Object.keys(input).some(k => !['token', 'sessionId', 'pixels'].includes(k)) ||
          !Array.isArray(pixels) || pixels.length < 1 || pixels.length > 3 ||
          !pixels.every(v => typeof v === 'string' && v.length === encodedSize && /^[a-z0-9+/]+$/iu.test(v)))
        return null
      tickets.delete(token)
      if (running) return null
      const controller = new AbortController()
      const stop = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal
      running = controller
      try {
        const scores = await run(ticket.name, pixels, stop)
        const valid = n => Number.isFinite(n) && Math.abs(n) <= 100
        return !stop.aborted && Array.isArray(scores) && scores.length === pixels.length &&
          scores.every(s => valid(s?.photo) && valid(s?.other))
          ? { scores: scores.map(({ photo, other }) => ({ photo, other })) } : null
      } catch {
        return null
      } finally {
        running = null
      }
    },
  }
}
