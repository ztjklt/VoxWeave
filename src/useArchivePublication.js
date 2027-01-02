import { coverForWrite } from './archiveCurtain.js'
import { useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { observeArchive } from './archivePublication.js'

// The projector message listener is installed once. It must consult the
// current opening, never the render that originally installed it.
export function useArchivePublication(cursor, watching, stop, cover, guard, hold) {
  const monitor = useRef(null)
  const latch = useRef(null)
  const [interruption, setInterruption] = useState(null)
  const owner = watching ? cursor.current : null
  const id = owner?.id
  const [result, update] = useState(null)
  const latest = useRef({ stop, cover, guard, hold })
  useLayoutEffect(() => { latest.current = { stop, cover, guard, hold } })
  useLayoutEffect(() => {
    latch.current = null
    setInterruption(null)
    if (!owner) {
      if (monitor.current) monitor.current = null
      update(null)
      return
    }
    let original, approved = false
    const item = observeArchive(owner, () => cursor.current, reason => {
      approved = reason === ''
      if (reason) flushSync(() => {
        update({ owner, id, reason })
        latest.current.stop()
      })
      else update({ owner, id, reason })
    }, undefined, undefined, checking => {
      // No stop/teardown for a check. Never undo a confirmed restriction.
      if (checking) flushSync(() => update({ owner, id, reason: '', checking: true }))
      else {
        // An unchanged, still readable original does not tell us that every
        // other presenter accepted the write. Do not republish it on a retry.
        const unchanged = approved && original && original === owner.observed &&
          owner.id === id && !owner.archiveIssue
        original = undefined
        const finish = () => update(old => old?.owner === owner && old.id === id && old.checking
          ? { owner, id, reason: '' } : old)
        if (unchanged) {
          latch.current = { owner, id }
          flushSync(() => {
            setInterruption(latch.current)
            latest.current.hold()
            finish()
          })
        } else finish()
      }
    }, (mask, signal) => {
      original = owner.observed
      return coverForWrite(latest.current.cover, mask, signal, undefined, latest.current.guard)
    })
    monitor.current = item
    return () => {
      item.close()
      monitor.current = null
    }
  }, [cursor, owner, id])
  const checked = !!owner && result?.owner === owner && result.id === id
  const reason = checked ? result.reason : ''
  const interrupted = !!interruption && interruption.owner === owner && interruption.id === id
  const retained = () => !!latch.current && latch.current.owner === cursor.current &&
    latch.current.id === cursor.current?.id
  return {
    reason,
    checking: checked && !!result.checking,
    paused: !!reason || (!!owner?.observed && !checked),
    interrupted,
    blocked: () => retained() || monitor.current?.outputBlocked() || (!monitor.current && !!cursor.current?.observed),
    reconnect: async () => !retained() && !!(await monitor.current?.reconnect()) && !retained(),
    async inspect() {
      const pending = latch.current
      const item = monitor.current
      if (!retained() || !item || item.outputBlocked() || !await item.reconnect()) return false
      if (pending !== latch.current || item !== monitor.current || !retained() || item.outputBlocked()) return false
      latch.current = null
      setInterruption(null)
      return true
    },
    retry: () => monitor.current?.retry(),
  }
}
