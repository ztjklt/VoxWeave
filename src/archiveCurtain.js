// The DOM change is synchronous. Two successive animation-frame callbacks
// give the renderer one presentation opportunity in between. This is not
// evidence about a physical display. Never treat a timer as a painted frame.
function afterCoverFrame(win, signal) {
  return new Promise(resolve => {
    if (signal?.aborted) return resolve()
    let frame = win.requestAnimationFrame(() => {
      frame = win.requestAnimationFrame(() => {
        signal?.removeEventListener('abort', stop)
        resolve()
      })
    })
    function stop() {
      win.cancelAnimationFrame(frame)
      resolve()
    }
    signal?.addEventListener('abort', stop, { once: true })
  })
}

export function archiveCurtain() {
  let pending, displayed
  return {
    async protect(mask, signal, presenting, resend, win = globalThis.window) {
      let complete
      const received = new Promise(resolve => { complete = resolve })
      const request = { complete }
      pending = request
      signal.addEventListener('abort', complete, { once: true })
      try {
        // flushSync normally sends the black frame from the layout effect.
        // A read already in progress has no new checking edge to send it.
        mask()
        if (!request.cover) resend()
        if (!request.cover) complete() // no connected challenge
        await Promise.all([presenting && afterCoverFrame(win, signal), received])
        signal.throwIfAborted()
        return presenting || !!request.cover
      } finally {
        signal.removeEventListener('abort', complete)
        if (pending === request) pending = null
      }
    },
    stamp(packet) {
      if (!pending || pending.cover || packet.type !== 'show' || !packet.data?.blackout) return
      packet.cover = crypto.randomUUID()
      pending.cover = packet.cover
      pending.challenge = packet.challenge
      pending.version = packet.version
    },
    // Called only after the subscriber accepted the packet and the
    // projection synchronously applied it. Never echo a frame or its data.
    shown(packet, reply, win = globalThis.window) {
      if (packet.type !== 'show') return
      if (!packet.data?.blackout) { displayed = null; return }
      const { challenge, cover, version } = packet
      if (typeof cover !== 'string') return
      const receipt = { cover, version }
      displayed = receipt
      afterCoverFrame(win).then(() => {
        if (displayed !== receipt) return
        displayed = null
        reply(challenge, receipt)
      })
    },
    accept(message) {
      if (!pending?.cover || message?.type !== 'covered' || message.cover !== pending.cover ||
          message.challenge !== pending.challenge || message.version !== pending.version) return false
      pending.complete()
      return true
    },
  }
}

// The receipt confirms the receiving renderer accepted the blackout. Keep
// the write reservation through the following local presentation cycle so
// a prior composite already queued cannot become the saved scene's first
// frame. A cancelled or background-stalled writer never gets a time waiver.
export async function coverForWrite(cover, mask, signal, win = globalThis.window, guard) {
  const begin = (scope = signal) => cover(mask, scope)
  async function finish(visible, scope = signal) {
    signal.throwIfAborted()
    scope.throwIfAborted()
    if (visible) await afterCoverFrame(win, scope)
    scope.throwIfAborted()
    signal.throwIfAborted()
  }
  if (guard) return guard(signal, begin, finish)
  return finish(await begin())
}
