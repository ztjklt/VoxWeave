import { archiveAccess } from './sessions.js'
import { watchArchive } from './archiveSignal.js'

// A connection and its pending reads belong to one opening, including
// when the presenter returns to a canvas with exactly the same database id.
export function observeArchive(owner, current, onChange, read = archiveAccess, watch = watchArchive,
  onChecking = () => {}, onCover = mask => mask()) {
  let retired = false, changed = false, running, waiting = !!owner.observed, reason
  let stop, joining, guarded = false, disconnected = false, generation = 0
  let handshake = 0, checking = false
  const active = () => !retired && current() === owner
  const blocked = () => !active() || guarded || waiting || !!reason || !!owner.archiveIssue
  const outputBlocked = () => checking || blocked()
  // Keep the opening and its grants while checking a possibly harmless write.
  // Only the edges of the whole read loop notify the output consumer.
  function checkOutputs(value) {
    if (!active() || checking === value) return
    checking = value
    onChecking(value)
  }
  function set(value) {
    if (!active() || value === reason) return
    reason = value
    if (value && value !== 'unavailable') owner.archiveIssue = value
    onChange(value)
    // A permanently retired opening cannot publish or be revived by a
    // later check. It must not delay future writers in a background tab.
    if (owner.archiveIssue) {
      stop?.()
      stop = null
    }
  }
  function verify() {
    if (!active() || guarded) return Promise.resolve(false)
    if (joining) return joining.then(verify)
    if (owner.archiveIssue) {
      set(owner.archiveIssue)
      return Promise.resolve(false)
    }
    changed = true
    if (running) return running
    running = Promise.resolve().then(async () => {
      try {
        while (active() && changed) {
          if (guarded) return false
          changed = false
          const id = owner.id, before = owner.observed, round = generation
          let issue = '', timeout
          if (before) {
            try {
              issue = await Promise.race([
                read(owner),
                new Promise(resolve => { timeout = setTimeout(() => resolve('unavailable'), 2500) }),
              ])
            } catch {
              issue = 'unavailable'
            } finally {
              clearTimeout(timeout)
            }
          }
          if (!active() || guarded) return false
          if (owner.archiveIssue) break
          // A successful local save may have completed during the read,
          // or a harmless conflict may have switched us to a new copy.
          if (generation !== round || owner.id !== id || owner.observed !== before) {
            changed = true
            continue
          }
          if (issue) {
            set(issue)
            return false
          }
        }
        if (!active()) return false
        waiting = false
        set(owner.archiveIssue || '')
        return !reason
      } finally {
        running = null
        if (!guarded) {
          checkOutputs(false)
        }
      }
    })
    // Install the shared promise before notifying a synchronous subscriber.
    if (owner.observed && reason === '') checkOutputs(true)
    return running
  }
  const hooks = {
    prepare(signal) {
      if (!active()) return
      guarded = true
      generation++
      return onCover(() => { if (reason === '') checkOutputs(true) }, signal)
    },
    resume() {
      guarded = false
      verify()
    },
    unavailable() {
      disconnected = true
      guarded = true
      set('unavailable')
    },
  }
  function connect() {
    stop = watch(owner, verify, undefined, hooks)
    if (stop.ready) joining = stop.ready.then(() => { joining = null })
  }
  connect()
  owner.recheckArchive = verify
  const ready = Promise.resolve().then(verify)
  return {
    ready,
    verify,
    retry() {
      if (disconnected && active()) {
        stop?.()
        disconnected = guarded = false
        connect()
      }
      return verify()
    },
    blocked,
    outputBlocked,
    async reconnect() {
      const attempt = ++handshake
      waiting = true
      const allowed = await verify()
      return allowed && attempt === handshake && !outputBlocked()
    },
    close() {
      retired = true
      if (owner.recheckArchive === verify) delete owner.recheckArchive
      stop?.()
    },
  }
}
