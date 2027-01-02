// Shared while a window can publish this working row. Only a pending
// exclusive Web Lock is evidence of a writer. A broadcast is just a wake-up.
// Never wait for another renderer inside an IndexedDB transaction.
const nameFor = id => 'zhiyu-archive-write/' + id
const queued = (state, name) => state.pending.some(lock => lock.name === name && lock.mode === 'exclusive')

export function archiveLocks(win) {
  try {
    const locks = win?.navigator?.locks
    if (typeof locks?.request === 'function' && typeof locks.query === 'function') return locks
  } catch {}
}

export async function fencedWrite(locks, id, announce, commit) {
  if (!locks) return commit()
  const name = nameFor(id)
  const controller = new AbortController()
  let acquired = false
  const cancel = () => { if (!acquired) controller.abort() }
  // Only bound the queue, never reinterpret a slow transaction as a failure.
  const timeout = setTimeout(cancel, 1800)
  try {
    const writing = locks.request(name, { mode: 'exclusive', signal: controller.signal }, () => {
      clearTimeout(timeout)
      controller.signal.throwIfAborted()
      acquired = true
      return commit()
    })
    // Order the wake-up after the request is visible to other renderers.
    Promise.resolve().then(() => locks.query()).then(state => {
      if (!acquired && !controller.signal.aborted && queued(state, name)) announce()
    }).catch(cancel)
    return await writing
  } catch (error) {
    if (!controller.signal.aborted) throw error
    throw Object.assign(Error('展示端尚未全部确认清空，本次未写入。请检查投影或手机分享后重试。'), { name: 'ArchiveError' })
  } finally {
    clearTimeout(timeout)
  }
}

// Chromium can leave pending shared requests asleep when a queued writer
// aborts while a reader still holds the lock. Never put a reader behind
// that writer. Null means "still blocked", not that the writer retired.
// A real shared lock is required even when cleaning up a closing reader.
async function takeShare(locks, name, signal, enter, predecessor) {
  let delay = 20
  while (!signal.aborted) {
    let retry = false
    // ifAvailable and signal are mutually exclusive. Disregard a late
    // callback locally instead of leaving an abortable request in the queue.
    await locks.request(name, { mode: 'shared', ifAvailable: true }, lock => {
      if (signal.aborted) return
      if (lock === null) {
        retry = true
        return
      }
      if (lock?.mode !== 'shared' || lock.name !== name) throw Error('未能确认画布的读取权限')
      return enter()
    })
    if (!retry || signal.aborted) return
    // After a cover, our own old share can be the last thing holding up
    // the writer. Interrupt just one retry delay when it exits. This is
    // only a wake-up: a new real shared lock is still required above.
    if (!predecessor?.aborted) await new Promise(resolve => {
      const timer = setTimeout(next, delay)
      function next() {
        clearTimeout(timer)
        signal.removeEventListener('abort', next)
        predecessor?.removeEventListener('abort', next)
        resolve()
      }
      signal.addEventListener('abort', next, { once: true })
      predecessor?.addEventListener('abort', next, { once: true })
    })
    if (predecessor?.aborted) {
      predecessor = null
      delay = 20
    } else delay = Math.min(160, delay * 2)
  }
}

export function shareArchive(locks, id, { prepare, resume, unavailable }) {
  const name = nameFor(id)
  const active = new Set()
  let current, closed = false, missed = false, enrolled
  const ready = new Promise(resolve => { enrolled = resolve })

  function releaseAll() {
    for (const ticket of active) ticket.release()
  }
  function close() {
    closed = true
    enrolled(false)
    // Unsubscribing cannot stand in for a projector receipt. Keep the
    // current share until confirmation or cancellation admits the next.
    if (!current?.covering || !active.has(current)) return releaseAll()
    if (active.size === 1) {
      // Re-enrolment itself failed. A cleanup share can retire the orphan
      // after the queued writer exits, but can never reopen publication.
      const orphan = current
      takeShare(locks, name, orphan.signal, orphan.release).catch(() => {})
    }
  }
  function join() {
    const controller = new AbortController()
    let finish
    const released = new Promise(resolve => { finish = resolve })
    const ticket = {
      signal: controller.signal,
      release() {
        if (!active.delete(ticket)) return
        controller.abort()
        finish()
      },
    }
    active.add(ticket)
    takeShare(locks, name, ticket.signal, () => {
      if (closed) return releaseAll()
      const old = current
      current = ticket
      old?.release()
      if (old) resume()
      else enrolled(true)
      if (missed) wake()
      return released
    }, current?.signal).catch(() => {
      if (ticket.signal.aborted) return
      ticket.release()
      const notify = !closed
      close()
      if (notify) unavailable()
    })
  }

  async function wake() {
    if (closed) return
    const ticket = current
    if (!ticket || ticket.busy) { missed = true; return }
    ticket.busy = true
    missed = false
    let pending = false
    try { pending = queued(await locks.query(), name) } catch {}
    if (closed || ticket !== current) return
    if (!pending) {
      ticket.busy = false
      if (missed) wake()
      return
    }
    // Keep the current share until either the cover succeeds or a new
    // shared lock is actually granted. A failed cover or elapsed timer
    // must never grant a waiting writer exclusive access.
    ticket.covering = true
    join()
    try {
      await prepare(ticket.signal)
      ticket.release()
    } catch {
      // A failed cover is not a receipt. Only cancellation can unblock us.
    }
  }

  join()
  return { ready, wake, close }
}
