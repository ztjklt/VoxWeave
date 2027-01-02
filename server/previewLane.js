import { spawn } from 'node:child_process'
import { channel } from 'node:diagnostics_channel'
import { existsSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { isAbsolute, join } from 'node:path'
import { creditLine } from '../src/terms.js'
import { noRecord } from '../src/withdrawal.js'
import { restrictedReading } from './speechPrivacy.js'
import { speechHomeFor } from './speechHome.js'

const status = channel('zhiyu.speech.preview.status')
const deadline = 1600, grace = 300

// Passive, in-process notifications only. No subscriber, sampler or log here.
// No transcript, request id, file name, process id or system error reaches this channel.
function report(reason, since) {
  if (reason && status.hasSubscribers)
    status.publish({ reason, elapsedMs: Math.max(0, Math.round(performance.now() - since)) })
}

// A preview owns neither a model prompt nor a speaker profile. Only its
// current PCM is supplied. Lack of a ready worker leaves the normal queue intact.
export function createPreviewLane(python, root, launch = spawn, options = {}) {
  const present = options.present ?? existsSync
  // Only a caller supplying its own launcher can virtualize file presence.
  if (typeof present !== 'function' || (launch === spawn && present !== existsSync)) return
  const script = join(root, 'server/preview_asr.py')
  // Trial and release share their interpreter, but can own different assets.
  // An incomplete private copy must not mix files with another installation.
  const trial = options.trialDir
  if (trial != null && (typeof trial !== 'string' || !isAbsolute(trial))) return
  const local = trial && join(trial, 'Speech', 'preview-model')
  const model = local && present(local) ? local : join(speechHomeFor(root), 'preview-model')
  if (!present(script) || !present(join(model, 'model.int8.onnx')) ||
      !present(join(model, 'tokens.txt'))) return

  // All state, including the single recovery credit, belongs to this connection.
  let current, waiting, stopped = false, spent = false
  let allowed = () => true, busy = () => false
  const live = w => current === w && !w.retired && !stopped

  function settle(q, value = {}) {
    const resolve = q?.resolve
    if (!resolve) return
    q.resolve = q.correct = undefined
    resolve(value)
  }

  function retire(reason, retry = false, exited = false) {
    const w = current
    if (!retry) {
      stopped = true
      waiting = undefined
      allowed = () => false
      busy = () => true
    }
    if (!w || w.retired) return
    w.retired = true
    clearTimeout(w.timer)
    clearTimeout(w.pulse)
    settle(w.request)
    report(reason, w.request?.at ?? w.start)
    w.request = undefined
    if (retry) waiting = { after: performance.now() + 2000, quiet: 0 }
    if (exited) return
    try {
      if (!w.child.kill()) waiting = undefined
    } catch { waiting = undefined }
    // Closing stdin also lets an idle reader leave when termination failed.
    try { w.child.stdin.end() } catch {}
    // A request to terminate is not evidence of process exit. A replacement
    // may only be launched after the close event for this exact child.
  }

  function authorized(w) {
    if (!live(w)) return false
    if (allowed()) return true
    retire('revoked')
    return false
  }

  function expire(w, q) {
    if (!live(w) || q !== w.request) return
    if (!authorized(w)) return
    settle(q)
    report('timeout', q.at)
    if (!w.proven || spent || q.discard) return retire()
    spent = true
    // Never extend the caller's deadline or enqueue another copy of its PCM.
    // If an existing read finishes a little late, its only use is to make
    // this same process available again. Final work always takes precedence.
    q.late = true
    clearTimeout(w.timer)
    const left = deadline + grace - (performance.now() - q.at)
    if (busy() || left <= 0) return retire('yielded', true)
    w.timer = setTimeout(() => {
      if (authorized(w) && q === w.request) retire('expired', true)
    }, left)
  }

  function receive(w, line) {
    if (!authorized(w)) return
    if (line.length > 8192) return retire('protocol')
    try {
      const msg = JSON.parse(line)
      if (msg.ready === true && !w.warm && !w.request && msg.engine === 'sense-voice') {
        if (performance.now() >= w.until) return retire('startup-timeout')
        if (w.retry && (busy() || performance.now() - w.last >= 300)) return retire('preempted')
        clearTimeout(w.timer)
        clearTimeout(w.pulse)
        w.warm = true
        if (w.retry) report('restarted', w.start)
        return
      }
      const q = w.request
      if (!q || msg.id !== q.id || typeof msg.text !== 'string' || msg.text.length > 384)
        return retire('protocol')
      // Check on both sides of normalization. A timer can run after the
      // response event, or lexical cleanup itself can cross the deadline.
      let clean = ''
      if (!q.late && performance.now() - q.at < deadline) {
        const text = msg.text.trim()
        if (q.discard) {
          // A revoked vocabulary cannot normalize this reply. Only an
          // on-time restriction bit may still travel to the original turn.
          if (q.restrict && restrictedReading(text) && performance.now() - q.at < deadline && authorized(w))
            q.restrict(noRecord.test(text))
        } else clean = text && !creditLine(text) ? q.correct(text) : ''
        if (!authorized(w) || q !== w.request) return
      }
      if (!q.late && performance.now() - q.at >= deadline) expire(w, q)
      if (!live(w)) return
      if (q.late && (busy() || performance.now() - q.at >= deadline + grace))
        return retire('expired', true)
      clearTimeout(w.timer)
      if (q.late || q.discard) {
        settle(q)
        w.request = undefined
        if (q.late) report('reused', q.at)
        return
      }
      w.request = undefined
      if (clean) w.proven = true
      settle(q, { text: clean })
    } catch { retire('protocol') }
  }

  function heartbeat(w) {
    clearTimeout(w.pulse)
    w.last = performance.now()
    w.pulse = setTimeout(() => {
      if (live(w) && !w.warm) retire('preempted')
    }, 300)
  }

  function start(retry) {
    const child = launch(python, ['-I', '-B', script, model], {
      stdio: ['pipe', 'pipe', 'ignore'],
      env: {
        PATH: '/usr/bin:/bin',
        HF_HUB_OFFLINE: '1', HF_HUB_DISABLE_TELEMETRY: '1', TOKENIZERS_PARALLELISM: 'false',
        OMP_NUM_THREADS: '3', OPENBLAS_NUM_THREADS: '1', VECLIB_MAXIMUM_THREADS: '1',
        LANG: 'en_US.UTF-8',
      },
    })
    const now = performance.now(), limit = retry ? 2200 : 8000
    const w = current = { child, start: now, until: now + limit, serial: 0, retry }
    w.timer = setTimeout(() => {
      if (live(w) && !w.warm) retire('startup-timeout')
    }, limit)
    if (retry) heartbeat(w)
    const fault = () => { if (live(w)) retire('io') }
    child.on('error', fault)
    child.stdin.on('error', fault)
    child.stdout.on('error', fault)
    child.on('exit', () => { if (live(w)) retire('exit', false, true) })
    child.on('close', (_, signal) => {
      if (current !== w) return
      if (live(w)) retire('exit', false, true)
      if (signal !== 'SIGTERM') waiting = undefined
      current = undefined
    })
    createInterface({ input: child.stdout }).on('error', fault).on('line', line => receive(w, line))
  }

  // Called only on real input frames. A wall-clock pause, a burst of
  // buffered frames, or a queued final cannot establish continuous idle.
  function observe(idle) {
    if (stopped) return
    if (!allowed()) return retire('revoked')
    const w = current
    if (!waiting && !w?.request?.late && !(w?.retry && !w.warm)) return
    if (w?.retired) return
    if (w?.request?.late) {
      if (busy()) retire('yielded', true)
      return
    }
    const free = idle && !busy()
    const now = performance.now()
    if (w?.retry && !w.warm) {
      if (!free || now >= w.until || now - w.last < 50 || now - w.last > 220) return retire('preempted')
      return heartbeat(w)
    }
    if (w || !waiting || now < waiting.after) return
    const span = now - waiting.last
    if (!free || span < 50 || span > 220) waiting.quiet = 0
    if (!free) return
    if (!waiting.quiet) waiting.first = now
    waiting.last = now
    if (++waiting.quiet < 10 || now - waiting.first < 900) return
    waiting = undefined
    try { start(true) } catch {
      retire()
      report('launch', now)
    }
  }

  start(false)
  return {
    stop: () => retire('closed'),
    watch(check, pressure) {
      if (stopped) return
      if (typeof check !== 'function' || typeof pressure !== 'function') return retire('revoked')
      allowed = () => { try { return check() === true } catch { return false } }
      busy = () => { try { return pressure() !== false } catch { return true } }
      if (!allowed()) retire('revoked')
    },
    observe,
    beforePrimary() {
      // A queued decode can start between PCM observations. Do not wait for
      // another packet to yield to it, even if the main queue was just free.
      if (waiting) waiting.quiet = 0
      if (stopped || !current || current.retired) return
      if (!allowed()) return retire('revoked')
      if (current.request?.discard) return retire('context')
      if (current.request?.late) return retire('yielded', true)
      if (current.retry && !current.warm) retire('preempted')
    },
    invalidate(restrict, sealed = false) {
      const w = current
      if (waiting || (w?.retry && !w.warm)) return retire('context')
      if (!w?.request || w.request.discard) return
      if (typeof restrict === 'function') w.request.restrict = restrict
      w.request.discard = true
      // Forget every old spelling immediately. If the final is already
      // waiting, keep only its restriction check to the original deadline.
      w.request.correct = undefined
      if (!sealed || !w.request.restrict) settle(w.request)
    },
    available: () => !!current?.warm && !current.request && authorized(current),
    run(pcm, correct) {
      const w = current
      if (!w?.warm || w.request || !authorized(w) || !Buffer.isBuffer(pcm) ||
          !pcm.length || pcm.length > 4800 * 160 || pcm.length % 4800) return Promise.resolve({})
      return new Promise(resolve => {
        const q = w.request = { resolve, correct: correct || (s => s), id: ++w.serial, at: performance.now() }
        w.timer = setTimeout(() => expire(w, q), deadline)
        try {
          w.child.stdin.write(JSON.stringify({ id: q.id, audio: pcm.toString('base64') }) + '\n')
        } catch { retire('io') }
      })
    },
  }
}
