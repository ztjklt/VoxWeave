// Receipts concern only the captured browser connections. No device,
// account, speech, room link or screen content is part of a receipt.
const warnings = {
  phone: '手机端未能全部确认清空。分享已结束，投影保持锁定。可重试刚才的操作。',
  stage: '展示窗口清空尚未确认。手机分享已结束，请检查投影或讲者窗口后重试。',
  local: '讲者窗口未能完成遮挡。分享已结束，投影保持锁定。返回讲者窗口后可重试。',
  outputs: '各端清空未能全部确认。分享已结束，请检查投影或手机分享后重试。',
}
const noReceipt = () => new Error('无法确认展示端清空')
const validCount = n => Number.isInteger(n) && n >= 0 && n <= 100

// Reserve the room before the synchronous local mask. The ordinary publish
// effect must not deduplicate this request, or send a live map while waiting.
export async function coverMapRoom(state, signal, mask, onFailure, clock = globalThis, finish) {
  if (!state) {
    const visible = await mask()
    await finish?.(visible)
    return visible
  }
  if (state.cover) {
    state.cover.cancel()
    throw noReceipt()
  }
  let complete, interrupt, timer, cover
  let settled = false, sent = false, mobile = false, stage = false
  const local = new AbortController()
  const received = new Promise(resolve => { complete = resolve })
  const interrupted = new Promise((_, reject) => { interrupt = reject })
  const started = clock.Date.now()
  const timeout = 1800 // matches the archive write queue, never a grant
  const valid = () => {
    const now = clock.Date.now()
    return !signal.aborted && state.ws.readyState === 1 && now >= started &&
      now - started < timeout && Number.isFinite(state.expiresAt) && now < state.expiresAt
  }
  const version = state.version + 1
  const request = {
    cancel(reason) {
      if (settled || state.cover !== request) return
      settled = true
      state.cover = null
      state.ready = false
      local.abort()
      interrupt(signal.aborted ? signal.reason : noReceipt())
      const target = reason === 'phone' ? 'phone' :
        mobile ? (stage ? 'local' : 'stage') : stage ? 'phone' : 'outputs'
      onFailure(warnings[target])
    },
    accept(receipt) {
      if (!sent || mobile || settled || state.cover !== request || !receipt ||
          receipt.version !== version || receipt.cover !== cover) return
      if (!valid() || receipt.complete !== true || !validCount(receipt.total) ||
          receipt.confirmed !== receipt.total || Object.keys(receipt).length !== 5)
        return request.cancel('phone')
      mobile = true
      complete(receipt.total)
    },
  }
  state.cover = request
  signal.addEventListener('abort', request.cancel, { once: true })
  try {
    const projection = (async () => {
      const visible = await mask(local.signal)
      stage = true
      return visible
    })()
    const both = Promise.race([Promise.all([projection, received]), interrupted])
    try {
      if (!state.ready || !valid()) request.cancel('phone')
      else {
        cover = clock.crypto.randomUUID()
        timer = clock.setTimeout(request.cancel, timeout)
        Object.assign(state, { version, graph: undefined, focus: undefined, black: true })
        sent = true
        state.ws.send(JSON.stringify({ type: 'blackout', version, cover }))
      }
    } catch { request.cancel('phone') }
    const [presenting, count] = await both
    const visible = presenting || count > 0
    // A cancellation during the last local presentation opportunity must
    // still retire this share before the archive reader resumes.
    if (finish && !settled) await Promise.race([finish(visible, local.signal), interrupted])
    if (settled || state.cover !== request || !valid() || state.version !== version) throw noReceipt()
    state.exposed = false
    return visible
  } catch (error) {
    request.cancel()
    throw error
  } finally {
    clock.clearTimeout(timer)
    signal.removeEventListener('abort', request.cancel)
    settled = true
    if (state.cover === request) state.cover = null
  }
}
