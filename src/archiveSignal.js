// Same-origin speakers share an IndexedDB, not the authority to publish
// into each other's windows. This channel can only request a local check.
// Never send a canvas, revision, presenter note or a decision over it.
import { archiveLocks, fencedWrite, shareArchive } from './archiveFence.js'

const readers = new Set()
const eventName = 'zhiyu-archive-check'
const beforeWrite = 'zhiyu-archive-prepare'
const open = (id, win) => {
  try {
    if (typeof win?.BroadcastChannel === 'function') return new win.BroadcastChannel(eventName + '/' + id)
  } catch {}
}

export function archiveChanged(id, writer, win = globalThis.window) {
  let own
  for (const item of readers) {
    if (item.id !== id || item.win !== win) continue
    if (item.owner === writer) own = item.channel
    else item.check()
  }
  const channel = own || open(id, win)
  try {
    if (channel) channel.postMessage('check')
    else if (win) {
      // Opaque or restricted origins may support neither mechanism. Focus,
      // re-entry and a fresh projection connection always recheck the row.
      win.localStorage.setItem(eventName, crypto.randomUUID())
      win.localStorage.removeItem(eventName)
    }
  } catch {
    // Notification failure cannot turn a committed transaction into a retry.
  } finally {
    if (!own) channel?.close()
  }
}

export function protectArchive(id, commit, win = globalThis.window) {
  return fencedWrite(archiveLocks(win), id, () => {
    // A separate sender also reaches a publishing cursor in this window.
    const channel = open(id, win)
    if (channel) {
      try { channel.postMessage('prepare') } finally { channel.close() }
    } else {
      for (const item of readers) if (item.id === id && item.win === win) item.fence?.wake()
      win.localStorage.setItem(beforeWrite, crypto.randomUUID())
      win.localStorage.removeItem(beforeWrite)
    }
  }, commit)
}

export function watchArchive(owner, check, win = globalThis.window, hooks) {
  const id = owner.id
  const channel = open(id, win)
  const locks = hooks && archiveLocks(win)
  const fence = locks && shareArchive(locks, id, hooks)
  const entry = { owner, id, check, channel, win, fence }
  readers.add(entry)
  if (channel) channel.onmessage = e => {
    if (e.data === 'prepare') fence?.wake()
    if (e.data === 'check') check()
  }
  const storage = e => {
    if (e.key === beforeWrite && e.newValue) fence?.wake()
    if (e.key === eventName && e.newValue) check()
  }
  const awake = () => { if (!win.document?.hidden) check() }
  win?.addEventListener('storage', storage)
  win?.addEventListener('focus', awake)
  win?.addEventListener('pageshow', awake)
  win?.document?.addEventListener('visibilitychange', awake)
  win?.document?.addEventListener('resume', awake)
  const stop = () => {
    readers.delete(entry)
    fence?.close()
    channel?.close()
    win?.removeEventListener('storage', storage)
    win?.removeEventListener('focus', awake)
    win?.removeEventListener('pageshow', awake)
    win?.document?.removeEventListener('visibilitychange', awake)
    win?.document?.removeEventListener('resume', awake)
  }
  stop.ready = fence?.ready
  return stop
}
