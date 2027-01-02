// Use the server's safe categories and omit vendor payloads, request data
// and connection details from presenter notifications.
export const delayedOutline = '实时整理有延迟，原话已保留，画面暂时保持。'
export const delayedDraft = '听写有延迟，上一句仍在等定稿。已确认的画面会保留。'
export const delayedAudio = '语音传输有延迟，请先停顿，核对刚才的原话。'

// The local speech relay reports elapsed time once per second, including
// during silence. That confirms transport to the relay, not a cloud result.
// Track a pending draft separately without retaining any of its text.
export function cloudProgress(report, now = () => performance.now()) {
  let timer, lastSignal, draftId, notice
  let slowDraft = false, slowRelay = false, slowProvider = false
  function publish() {
    const next = slowRelay || slowProvider ? delayedAudio : slowDraft ? delayedDraft : undefined
    if (notice === next) return
    const previous = notice
    notice = next
    report(next ? { captureNotice: true, warning: next } : { clearCaptureNotice: previous })
  }
  function clearDraft() {
    clearTimeout(timer)
    draftId = undefined
    slowDraft = false
  }
  return {
    frame() {
      const at = now()
      if (lastSignal == null) lastSignal = at
      if (!slowRelay && at - lastSignal >= 3000) {
        slowRelay = true
        publish()
      }
    },
    receive(item) {
      const speech = 'partial' in item || 'final' in item
      if (speech || Number.isFinite(item.elapsed)) {
        lastSignal = now()
        slowRelay = false
      }
      if (typeof item.speechBacklog === 'boolean') slowProvider = item.speechBacklog
      if ('partial' in item) {
        clearDraft()
        if (item.partial && !item.private && !item.final) {
          draftId = item.id
          timer = setTimeout(() => {
            slowDraft = true
            publish()
          }, 3000)
        }
      } else if ('final' in item && (item.id == null || item.id === draftId)) clearDraft()
      publish()
    },
    reset() {
      clearDraft()
      slowProvider = slowRelay = false
      notice = lastSignal = undefined
    },
  }
}

export function outlineFailure(message, trial = false) {
  const text = String(message || '')
  const reason =
    trial && /用量上限|额度用尽|消费上限/.test(text) ? '整理服务额度用尽，请检查用量上限' :
    trial && /余额不足/.test(text) ? '整理服务余额不足' :
    trial && /429.*原因未明/.test(text) ? '整理服务拒绝请求（429），请核对限流与额度' :
    /限流|请求过多|过于频繁|\b429\b/.test(text) ? '整理服务已限流' :
    /超时|timeout|\b(?:408|504)\b/i.test(text) ? '实时整理超时' :
    /服务.*(?:不可用|无法响应|繁忙)|\b50[023]\b/.test(text) ? '整理服务暂时不可用' :
    /余额|额度不足|\b402\b/.test(text) ? '整理服务余额不足' :
    /密钥|权限|\b40[13]\b/.test(text) ? '请检查整理服务的密钥和权限' :
    /网络|无法连接|failed to fetch/i.test(text) || (trial && /连接中断/.test(text)) ? '整理服务连接中断' :
    '本段整理失败'
  return reason + '。原话已保留，可稍后单独重试。'
}

// Aborting fetch is advisory. Settle the caller even if the transport (or
// the response body) never acknowledges cancellation. Consume late rejects.
export async function withinDeadline(ms, run, parent) {
  parent?.throwIfAborted()
  const controller = new AbortController()
  let timer, stop
  const interrupted = new Promise((_, reject) => {
    const finish = (error) => {
      reject(error)
      controller.abort(error)
    }
    stop = () => finish(parent.reason)
    parent?.addEventListener('abort', stop, { once: true })
    timer = setTimeout(() => finish(new DOMException('实时整理超时', 'TimeoutError')), ms)
  })
  try {
    const operation = async () => run(controller.signal)
    return await Promise.race([interrupted, operation()])
  } finally {
    clearTimeout(timer)
    parent?.removeEventListener('abort', stop)
  }
}

// Trial and production get their edition from the desktop bridge / host,
// never from speech data. Credential lookup and reading the response count
// towards the same deadline on the presenter.
export const trialDraftMs = 15_000
export function timedOutline(request, body, live, trial = false) {
  if (!live || body.provider !== 'deepseek') return request('outline', body)
  return withinDeadline(trial ? trialDraftMs : 7500, signal =>
    request('outline', { ...body, liveDraft: true, singleAttempt: true }, signal))
}

// Carry a small, closed set of outcomes across the desktop boundary. An
// arbitrary vendor message is never a command to stop or restart the lane.
export function draftObstacle(error) {
  if (error?.authError || [401, 403].includes(error?.status)) return 'access'
  if (error?.quotaError || error?.balanceError || error?.status === 402) return 'funds'
  if (error?.unspecifiedLimit) return 'unknown-limit'
  if (error?.rateLimited || error?.status === 429) return 'rate'
  if (error?.name === 'TimeoutError' || [408, 504].includes(error?.status)) return 'timeout'
  if (error?.transient || (error?.status >= 500 && error.status < 600) ||
      (error instanceof TypeError && (error.cause || /fetch/i.test(error.message)))) return 'outage'
}

export function checkDraftDelivery(response) {
  if (response.draftTimeout === true) throw new DOMException('实时整理超时', 'TimeoutError')
  if (response.writerFallback !== true) return
  const error = Error(response.warning || '整理服务暂时不可用')
  error.obstacle = response.draftObstacle
  if (error.obstacle === 'rate') error.retryAfterMs = response.retryAfterMs
  throw error
}

export function draftRecovery(now = () => performance.now()) {
  let owner, strikes = 0, until = 0, limitedUntil = 0
  function reset() {
    owner = undefined
    strikes = until = limitedUntil = 0
  }
  function active(id) {
    return !!id && owner === id && now() < until
  }
  // Keep sub-millisecond precision for the gate. Subtracting two
  // fractional timestamps can turn an exact 32 s delay into 32.000…01.
  function secondsLeft(end, at) {
    if (end <= at) return 0
    const whole = Math.floor((end - at) / 1000)
    return whole + Number(at + whole * 1000 < end)
  }
  function retryDelay(id) {
    return !!id && owner === id ? secondsLeft(limitedUntil, now()) : 0
  }
  function fail(id, error, canPause = false) {
    if (!id) return
    const cause = error?.obstacle || draftObstacle(error)
    if (owner !== id) reset()
    const rate = cause === 'rate'
    const requested = rate && Number.isFinite(error.retryAfterMs) ? Math.ceil(error.retryAfterMs) : 0
    const needsCheck = ['access', 'funds', 'unknown-limit'].includes(cause) || (rate && requested > 120000)
    if (!needsCheck && !rate && cause !== 'timeout' && cause !== 'outage') return
    owner = id
    const at = now()
    if (rate && requested > 0) limitedUntil = Math.max(limitedUntil, at + requested)
    if (needsCheck && canPause) {
      strikes = until = 0
      return { pause: true }
    }
    strikes++
    if (rate) strikes = Math.max(strikes, 2)
    if (!needsCheck && strikes < 2) return
    const wait = Math.min(60000, 12000 * 2 ** Math.min(3, Math.max(0, strikes - 2)))
    until = Math.max(until, at + Math.max(wait, requested, needsCheck ? 60000 : 0))
    return { seconds: secondsLeft(until, at) }
  }
  return {
    reset, active, fail, retryDelay,
    timeout(id) {
      fail(id, { name: 'TimeoutError' })
      return active(id)
    },
  }
}

export function recoveryNotice(failure, action, retained) {
  const local = retained ? '已显示本机摘录。' : ''
  if (!action) return failure + local
  const reason = failure.split('。', 1)[0]
  if (action.pause) return reason + '。已暂停实时提炼，听写继续。核对后可手动恢复。'
  return reason + '。接下来 ' + action.seconds + ' 秒改用本机摘录，之后只发送新发言。已发请求仍可能计费。'
}
