import { accountHeader, accountProviders, decodeAccountVersion, stageProviders } from './accountScope.js'

function stale() {
  return Error('服务配置已变更，请重新打开设置核对后再操作。')
}

// Bind to the revision the user saw, including the server instance. A desktop
// unlock covers all providers. No form or permission follows a replacement.
export function keyIdentity(version, provider) {
  const value = decodeAccountVersion(version)
  if (!value) return ''
  return [value.server, ...(provider === 'desktop' ? accountProviders : [provider]).map(p => value[p])].join('.')
}

// A Keychain item can be present while the app still needs permission
// to load it. Neither storage nor an unlock tests the remote provider.
export function keyReadiness(status, ids) {
  let loaded = 0, waiting = 0
  for (const id of ids) {
    const item = status.credentials?.[id]
    if (!item?.enabled || item.invalid) continue
    if (item.deferred) waiting++
    else loaded++
  }
  return { loaded, waiting }
}

// A model-list response concerns one account and this open panel only.
// Keep no credentials, account suffixes, provider text or response data.
export function connectionReceipt(shown, id, result, draft) {
  const identity = keyIdentity(shown.accountVersion, id)
  if (draft || !identity || !accountProviders.includes(id)) return
  if (!result) return { id, identity, state: 'failed' }
  if (identity !== keyIdentity(result.accountVersion, id) ||
      !keyReadiness(result, [id]).loaded || !Array.isArray(result.checks)) return
  const missing = (!result.checks.length && id !== 'aliyun') ||
    result.checks.some(check => check?.listed !== true)
  return { id, identity, state: missing ? 'partial' : 'connected' }
}

export function connectionState(status, id, receipt) {
  if (!keyReadiness(status, [id]).loaded) return
  return receipt?.id === id && receipt.identity && receipt.identity === keyIdentity(status.accountVersion, id) ?
    receipt.state : 'untested'
}

export function preparationState(status, ids) {
  const services = stageProviders(status, ids)
  const pending = services.filter(id => status.credentials[id].deferred)
  return {
    services, pending,
    invalid: pending.filter(id => status.credentials[id].invalid),
    permission: [status?.accountVersion, ...services].join(':'),
  }
}

// A revision that is no longer waiting for this gesture cannot inherit it.
// Track only public provider IDs and source categories, never credential data.
function settledSource(status, id) {
  const item = status?.credentials?.[id]
  if (item?.enabled === false) return 'none'
  if (item?.enabled !== true || item.deferred !== false || item.invalid) return
  if (['env', 'memory', 'keychain'].includes(item.source)) return item.source
}

function stoppedNotice(next, revised, permission) {
  if (!decodeAccountVersion(next.accountVersion) ||
      (next.desktopProfile && next.desktopProfile !== 'ready')) return
  const stopped = revised.filter(id => settledSource(next, id))
  if (!stopped.length) return
  const sources = Object.fromEntries(stopped.map(id => [id, settledSource(next, id)]))
  const kinds = new Set(Object.values(sources))
  const kind = kinds.size === 1 ? sources[stopped[0]] : 'mixed'
  const explanation = {
    none: '密钥已移除。',
    env: '当前密钥来自环境变量。',
    memory: '已切换临时密钥，仅本次有效。',
    keychain: '已保存的密钥已变更。',
    mixed: '多项密钥配置已变更。',
  }[kind]
  return {
    permission, version: next.accountVersion,
    ...(kind === 'none' ? { removed: stopped } : { replaced: stopped, sources }),
    text: explanation + '请重新打开模型设置，核对当前服务。',
  }
}

// The status refresh after a rejected gesture may advance the revision.
// Keep an explanation for the new view without carrying over a grant.
export function preparationResult(before, next, ids, failure) {
  const { pending } = preparationState(before, ids)
  const { permission } = preparationState(next, ids)
  const revised = pending.filter(id => keyIdentity(before.accountVersion, id) !== keyIdentity(next.accountVersion, id))
  const notice = stoppedNotice(next, revised, permission)
  if (notice) return { prepared: false, notice }
  const text = revised.length ? '服务配置已变更，请核对当前服务后再准备。' : failure
  const prepared = !text && pending.length > 0 && pending.every(id =>
    next.credentials?.[id]?.enabled && !next.credentials[id].deferred)
  return { prepared, notice: text ? { permission, text } : null }
}

// Removal or replacement can change the visible routes in the same render.
// Preserve only the explanation for this exact revision and source snapshot.
export function currentPreparationNotice(notice, status, permission) {
  if (!notice) return null
  const stopped = notice.removed || notice.replaced
  if (!stopped) return notice.permission === permission ? notice : null
  if (notice.version !== status?.accountVersion ||
      (status.desktopProfile && status.desktopProfile !== 'ready')) return null
  return stopped.every(id => settledSource(status, id) === (notice.sources?.[id] || 'none')) ? notice : null
}

function stageState(status, id) {
  if (!status.keyPreparation) return
  if (id === 'desktop') {
    if (status.desktopProfile === 'locked') return 'pending'
    if (status.desktopProfile === 'ready') return 'ready'
    return
  }
  if (status.desktopProfile && status.desktopProfile !== 'ready') return
  if (!stageProviders(status, [id]).includes(id)) return
  const item = status.credentials[id]
  if (status.desktopProfile && item.invalid) return
  return item.deferred ? 'pending' : 'ready'
}

export function createKeyActions(accounts, send) {
  // Unlock and import need not rotate a revision. Remember only public, scoped
  // revisions, never the inventory or a draft. A hit can suppress a request,
  // never grant access or substitute for the caller's normal status refresh.
  const ready = new Map()
  function observe(sent, data, accept, snapshot) {
    const incoming = data.accountVersion
    const current = accounts.capture([]).token
    if (incoming != null && current !== sent &&
        decodeAccountVersion(current)?.server !== decodeAccountVersion(incoming)?.server) throw stale()
    if (snapshot && (incoming != null || current) && !decodeAccountVersion(incoming)) throw stale()
    accept(incoming)
    if (!snapshot) return
    // The scope ignores older counters. Don't return an ignored snapshot to React.
    if (incoming !== accounts.capture([]).token) throw stale()
    if (incoming && data.keyPreparation) {
      for (const id of ['desktop', ...accountProviders])
        if (stageState(data, id) === 'ready') ready.set(id, keyIdentity(incoming, id))
    }
  }

  // Shared by the home screen, settings and the pre-show panel. Never queue
  // another user gesture behind a pending prompt, even across a remount.
  let active = false
  async function manual(action, body, signal, shown) {
    if (active) throw Error('正在处理上一项密钥操作，请稍后再试。')
    const stage = action === 'stage-keys'
    const id = body.provider
    const profile = stage && id === 'desktop'
    if (!shown || (!profile && !accountProviders.includes(id))) throw stale()
    if (stage) {
      if (body.approved !== true || stageState(shown, id) !== 'pending') throw stale()
    } else {
      if (action !== 'credentials' || !['test', 'save', 'remove'].includes(body.action) ||
          !shown.credentials?.[id] || (shown.desktopProfile && shown.desktopProfile !== 'ready')) throw stale()
      // Empty draft input would otherwise select the saved account for testing.
      if (body.action === 'test') {
        if (Object.hasOwn(body, 'secret')) {
          if (typeof body.secret !== 'string' || !body.secret.trim()) throw Error('请输入新密钥后再测试。')
        } else if (!shown.credentials[id].enabled) throw stale()
      }
    }
    const version = shown.accountVersion
    const identity = keyIdentity(version, id)
    const scope = stage && accounts.capture(profile ? accountProviders : [id])
    function check() {
      signal?.throwIfAborted()
      if (scope && !scope.valid()) throw stale()
      const current = accounts.capture([]).token
      if (version === undefined && current === undefined) return
      if (!identity || identity !== keyIdentity(current, id)) throw stale()
    }
    check()
    if (stage && identity && ready.get(id) === identity) return
    active = true
    try {
      const result = await send(action, body, signal, version ? { [accountHeader]: version } : {})
      if (stage || body.action === 'test') check()
      else if (identity) {
        // A successful save/remove rotates its own counter exactly once.
        const before = decodeAccountVersion(version)
        const after = decodeAccountVersion(result.accountVersion)
        if (after?.server !== before.server || after[id] !== before[id] + 1 ||
            keyIdentity(accounts.capture([]).token, id) !== keyIdentity(result.accountVersion, id)) throw stale()
      }
      if (stage && identity && result.ready === true) ready.set(id, identity)
      return result
    } finally {
      active = false
    }
  }
  return { manual, observe }
}
