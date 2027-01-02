import { withinDeadline } from '../src/liveRecovery.js'
import { spawnSync } from 'node:child_process'
import { dashHost } from './funAsr.js'
export const keychainService = (trial) => (trial === true ? '织语试用版 · API' : 'Forma Canvas · API')
// Only inspect existence. Never request password output or capture any attributes.
export function savedProviders(trial = false) {
  // Other native keyrings are queried once by vault.load().
  if (process.platform !== 'darwin') return null
  const service = keychainService(trial)
  return Object.keys(names).filter(
    (p) =>
      spawnSync('/usr/bin/security', ['find-generic-password', '-s', service, '-a', p], {
        stdio: 'ignore',
        timeout: 1500,
      }).status === 0,
  )
}
const names = {
  aliyun: 'DASHSCOPE_API_KEY',
  deepseek: 'DEEPSEEK_API_KEY',
  openai: 'OPENAI_API_KEY',
  gemini: 'GEMINI_API_KEY',
}
const endpoints = {
  deepseek: 'https://api.deepseek.com/models',
  openai: 'https://api.openai.com/v1/models',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/models',
}

// Use native bindings so a key is never put on a command line or in a file served by Vite.
export async function macEntries(trial = false) {
  const service = keychainService(trial)
  try {
    const { AsyncEntry } = await import('@napi-rs/keyring')
    return Object.fromEntries(Object.keys(names).map((p) => [p, new AsyncEntry(service, p)]))
  } catch {
    return null
  }
}
// The desktop can observe close just before ws releases its last server socket.
// Only wait for sockets already closing. Never signal them or start a retry.
// The caller checks live clients, disconnection and the account again afterwards.
const closing = new WeakMap()
export function settleClosing(clients) {
  const sockets = [...clients]
  if (!sockets.length || !sockets.every(ws => ws.readyState === 2 /* CLOSING */)) return
  const previous = closing.get(clients)
  if (previous) return previous
  const wait = new Promise(resolve => {
    const timer = setTimeout(done, 90)
    function done() {
      clearTimeout(timer)
      for (const ws of sockets) ws.off('close', onClose)
      closing.delete(clients)
      resolve()
    }
    function onClose() {
      if (sockets.every(ws => !clients.has(ws))) done()
    }
    for (const ws of sockets) ws.once('close', onClose)
  })
  closing.set(clients, wait)
  return wait
}

export function keyStore(base, entries, { prepareOnly = false, desktop } = {}) {
  const env = { ...base },
    source = {},
    issues = new Set()
  const deferred = new Map()
  const pending = new Map()
  // Track presence, never the previous secret, under a temporary override.
  const saved = new Set()
  function defer(p) {
    source[p] = 'keychain'
    deferred.set(p, 'saved')
    if (prepareOnly) {
      // A different environment account must not appear in the UI or be
      // selected by a background task while the saved item is pending.
      env[names[p]] = ''
      if (p === 'aliyun') env.DASHSCOPE_WORKSPACE = ''
    }
  }
  const storeLabel = process.platform === 'win32' ? 'Windows 凭据管理器' : process.platform === 'darwin' ? 'Mac 钥匙串' : '系统钥匙串'
  const deniedMessage = '未获' + storeLabel + '访问权限。请到「AI 设置 → API 密钥」选择该服务，点「测试连接」重试。'
  function parseStored(p, value) {
    // Commit both fields together only after the whole entry is usable.
    const data = p === 'aliyun' ? JSON.parse(value) : { key: value }
    if (p === 'aliyun') dashHost(data.workspace)
    if (prepareOnly && (typeof data.key !== 'string' || !/^[!-~]{12,1024}$/.test(data.key)))
      throw Error('密钥格式不正确')
    return data
  }
  function stored(p, value) {
    const data = parseStored(p, value)
    if (p === 'aliyun') env.DASHSCOPE_WORKSPACE = data.workspace
    env[names[p]] = data.key
    deferred.delete(p)
    issues.delete(p)
    saved.add(p)
    source[p] = 'keychain'
  }
  function restore(p) {
    deferred.delete(p)
    // A locked, damaged or unavailable profile cannot silently select a
    // different account inherited from its host, even before lazy loading.
    const fallback = desktop && desktop.state !== 'ready' ? {} : base
    if (p === 'aliyun') env.DASHSCOPE_WORKSPACE = fallback.DASHSCOPE_WORKSPACE || ''
    const field = names[p]
    env[field] = fallback[field] || ''
    source[p] = env[field] ? 'env' : 'none'
  }
  if (desktop) for (const p of Object.keys(names)) restore(p)
  let inventory = []
  async function load(discovered = null) {
    // A missing inventory is never permission to try all passwords.
    if (prepareOnly && !Array.isArray(discovered)) discovered = []
    inventory = discovered
    await Promise.all(
      Object.keys(names).map(async (p) => {
        restore(p)
        if (desktop) {
          if (desktop.state !== 'ready') return
          const value = desktop.lookup(p, discovered.includes(p))
          if (value === undefined) defer(p)
          else if (value !== null) {
            try {
              stored(p, value)
            } catch {
              defer(p)
              deferred.set(p, 'invalid')
            }
          }
          return
        }
        if (!entries) return
        if (discovered) {
          if (discovered.includes(p)) {
            saved.add(p)
            defer(p)
          }
          return
        }
        try {
          const secret = await entries[p].getPassword()
          if (secret) stored(p, secret)
        } catch {
          issues.add(p)
        }
      }),
    )
  }
  let restoring
  async function authorizeDesktop() {
    if (!desktop || desktop.state === 'ready') return
    restoring ??= desktop.authorize().then(() => load(inventory)).finally(() => { restoring = undefined })
    return restoring
  }
  async function unlock(p, { retry = false } = {}) {
    if (!deferred.has(p)) return
    // A pending OS dialog must never hold up audio or a later draft. Only
    // the dedicated host action or an explicit connection test may ask.
    if (prepareOnly && !retry)
      throw Error('密钥还未就绪。请在首页或「API 密钥」点「一键准备」，也可选用本机模型。')
    if (!pending.has(p)) {
      if (prepareOnly && pending.size) throw Error('请先处理上一个钥匙串请求，再准备下一项。')
      // A cancelled request stays paused until the next explicit user action.
      if (deferred.get(p) === 'denied' && !retry) throw Error(deniedMessage)
      pending.set(
        p,
        Promise.resolve()
          .then(async () => {
            let value
            try {
              if (desktop) {
                value = desktop.lookup(p, inventory.includes(p))
                if (value === undefined) value = await entries[p].getPassword()
              } else value = await entries[p].getPassword()
            } catch {
              deferred.set(p, 'denied')
              throw Error(prepareOnly ? '未获钥匙串授权。已停止准备，可重试或选用本机模型。' : deniedMessage)
            }
            if (prepareOnly) {
              try {
                parseStored(p, value)
              } catch {
                deferred.set(p, 'invalid')
                throw Error('本机保存的配置不完整。请在「模型设置 → API 密钥」中更新这项服务。')
              }
              if (desktop && !desktop.has(p)) {
                try {
                  await desktop.save(p, value)
                } catch {
                  throw Error('未能保存长期配置，旧密钥已保留。请检查钥匙串。')
                }
              }
              stored(p, value)
            } else if (value) stored(p, value)
            else restore(p)
          })
          .finally(() => pending.delete(p)),
      )
    }
    return pending.get(p)
  }
  function status() {
    return Object.fromEntries(
      Object.keys(names).map((p) => {
        const key = env[names[p]] || ''
        return [
          p,
          {
            enabled: deferred.has(p) || (!!key && (p !== 'aliyun' || !!env.DASHSCOPE_WORKSPACE)),
            deferred: deferred.has(p),
            source: source[p],
            storeLabel,
            tail: key.length >= 12 ? key.slice(-4) : '',
            canPersist: !!entries && !issues.has(p) && (!desktop || desktop.state === 'ready'),
            locked: issues.has(p) || deferred.get(p) === 'denied',
            ...(deferred.get(p) === 'invalid' && { invalid: true }),
          },
        ]
      }),
    )
  }
  async function change(command, checkAccount) {
    const { provider: p, action, secret, persist, workspace } = command
    if (typeof p !== 'string' || !Object.hasOwn(names, p)) throw Error('请选择支持的服务商')
    if (desktop && (desktop.state !== 'ready' || restoring))
      throw Error('请先解锁已保存的本机配置。')
    const field = names[p]
    if (pending.has(p)) await pending.get(p)
    if (action === 'remove') {
      if (source[p] === 'keychain') {
        try {
          if (desktop?.has(p)) await desktop.save(p, null)
          else await entries[p].deleteCredential()
          saved.delete(p)
        } catch {
          throw Error('未能从' + storeLabel + '移除，请解锁后重试')
        }
      } else if (source[p] !== 'memory') throw Error('环境变量中的密钥需要在原配置中移除')
      restore(p)
      if (prepareOnly) {
        // Removing a replacement never grants access to the saved account.
        if (saved.has(p)) defer(p)
        return
      }
      // A temporary override may have covered a previously saved credential.
      if (entries && !issues.has(p)) {
        try {
          const saved = await entries[p].getPassword()
          if (saved) stored(p, saved)
        } catch {
          issues.add(p)
        }
      }
      return
    }
    const input = typeof secret === 'string' ? secret.trim() : ''
    if (input && !/^[!-~]{12,1024}$/.test(input)) throw Error('密钥格式不正确，请粘贴完整的 API Key')
    if (action === 'test') {
      // Only an omitted field means "test the saved account". A cleared
      // draft must never open a prompt or test another credential.
      if (!input && Object.hasOwn(command, 'secret')) throw Error('请输入新密钥后再测试。')
      // A pending read or a prompt can yield to a replacement. Check the
      // original lease after each wait, before selecting or sending a key.
      checkAccount?.()
      if (!input) {
        await unlock(p, { retry: true })
        checkAccount?.()
      }
    }
    const space = input ? workspace : env.DASHSCOPE_WORKSPACE
    const api = p === 'aliyun' ? 'https://' + dashHost(space) + '/api/v1/models' : endpoints[p]
    if (action === 'test') {
      const key = input || env[field]
      if (!key) throw Error('请先输入密钥')
      // The connection test must stop even when headers have arrived
      // but the model list is incomplete. Never retry or replace the key.
      let data
      try {
        data = await withinDeadline(10000, async signal => {
          const res = await fetch(api, {
            method: 'GET',
            redirect: 'error',
            headers: p === 'gemini' ? { 'x-goog-api-key': key } : { Authorization: 'Bearer ' + key },
            signal,
          })
          if (!res.ok)
            throw Object.assign(
              Error(
                res.status === 401 || res.status === 403
                  ? '密钥无效或权限不足（' + res.status + '），请检查服务商和密钥'
                  : res.status === 429
                    ? '服务商限流（429），请求过于频繁，请稍后再测试连接'
                    : res.status === 402
                      ? '账户余额不足（402），请检查服务商余额'
                      : '连接测试未通过（' + res.status + '），请检查网络或账户状态',
              ),
              { status: res.status, rateLimited: res.status === 429 },
            )
          return await res.json()
        })
      } catch (error) {
        if (error?.name === 'TimeoutError') throw Error('连接测试超时，请检查网络后重试')
        throw error
      }
      if (p === 'aliyun') {
        if (!Array.isArray(data.output?.models)) throw Error('模型列表不可用，请核对工作空间和密钥')
        return []
      }
      if (!Array.isArray(p === 'gemini' ? data.models : data.data)) throw Error('模型列表不可用，请重试')
      const models = (p === 'gemini' ? data.models : data.data).map((m) =>
        p === 'gemini' ? m.name?.replace(/^models\//, '') : m.id,
      )
      const desired =
        p === 'openai'
          ? [
              ['实时转写', 'gpt-live-transcribe'],
              ['文字整理', env.OPENAI_TEXT_MODEL || 'gpt-4o-mini'],
              ['生图', env.OPENAI_IMAGE_MODEL || 'gpt-image-2.5-flare'],
            ]
          : p === 'gemini'
            ? [
                ['分段转写', env.GEMINI_AUDIO_MODEL || 'gemini-3.5-flash-lite'],
                ['文字整理', env.GEMINI_TEXT_MODEL || 'gemini-3.5-flash-lite'],
                ['生图', env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-image'],
              ]
            : [
                ['Flash', 'deepseek-flash'],
                ['V4 Pro', 'deepseek-v4-pro'],
              ]
      // Return only the configured capabilities, never the full account or provider response.
      return desired.map(([label, id]) => ({ label, listed: models.includes(id) }))
    }
    if (action !== 'save' || !input || typeof persist !== 'boolean') throw Error('请输入有效密钥')
    if (persist) {
      if (!entries || issues.has(p)) throw Error(storeLabel + '不可用，可改用临时密钥')
      try {
        const value = p === 'aliyun' ? JSON.stringify({ key: input, workspace: space }) : input
        if (desktop) await desktop.save(p, value)
        else await entries[p].setPassword(value)
      } catch {
        throw Error(storeLabel + '写入失败，可改用临时密钥')
      }
    }
    if (p === 'aliyun') env.DASHSCOPE_WORKSPACE = space
    deferred.delete(p)
    env[field] = input
    if (persist) saved.add(p)
    source[p] = persist ? 'keychain' : 'memory'
  }
  const preparing = () => prepareOnly && (!!restoring || pending.size > 0)
  return { env, load, change, status, unlock, authorizeDesktop, preparing }
}
