import { createRequire } from 'node:module'
import { accountProviders } from '../src/accountScope.js'

export const profileAccount = 'desktop-settings-v1'
const readIndex = { aliyun: 1, deepseek: 2, openai: 3, gemini: 4 }

export async function openDesktopKeys(service) {
  const read = createRequire(import.meta.url)('../desktop/keychain.node')
  const { AsyncEntry } = await import('@napi-rs/keyring')
  return desktopKeys(read, new AsyncEntry(service, profileAccount))
}

// One signed edition, one Keychain item. There is no file, renderer storage,
// or fallback to a different edition. Null keeps a removed legacy key from
// silently returning when an older installation still has its own copy.
export function desktopKeys(read, entry) {
  let state = 'locked'
  let keys = {}
  let writing = Promise.resolve()
  let opening
  function unpack(value) {
    if (value === null) {
      keys = {}
      state = 'ready'
      return
    }
    try {
      const parsed = JSON.parse(value)
      if (parsed?.version !== 1 || !parsed.keys || typeof parsed.keys !== 'object' ||
        Array.isArray(parsed.keys) || !Object.entries(parsed.keys).every(([name, item]) =>
          accountProviders.includes(name) && (item === null || (typeof item === 'string' && item.length <= 4096)))) {
        throw Error()
      }
      keys = parsed.keys
      state = 'ready'
    } catch {
      state = 'damaged'
    }
  }
  // Never try a second account or bring up a dialog on failure.
  try {
    unpack(read(0))
  } catch {
    state = 'locked'
  }
  return {
    get state() { return state },
    async authorize() {
      if (state === 'ready') return
      if (state === 'damaged') throw Error('已保存的配置无法解析，已保留原件。')
      opening ??= entry.getPassword().then(value => {
        if (!value) throw Error()
        unpack(value)
        if (state !== 'ready') throw Error()
      }).catch(() => {
        throw Error('未解锁本机配置。可继续使用本机模型，稍后再试。')
      }).finally(() => { opening = undefined })
      return opening
    },
    lookup(provider, legacy) {
      if (state !== 'ready' || !accountProviders.includes(provider)) return null
      if (Object.hasOwn(keys, provider)) return keys[provider]
      if (!legacy) return null
      try {
        return read(readIndex[provider])
      } catch {
        return undefined // Old item exists but needs a deliberate user action.
      }
    },
    has(provider) {
      return state === 'ready' && Object.hasOwn(keys, provider)
    },
    save(provider, value) {
      if (state !== 'ready' || !accountProviders.includes(provider))
        throw Error('请先解锁已保存的本机配置。')
      // Two independent settings panels may save different services in parallel.
      // Only publish a snapshot after the OS has accepted it.
      const operation = writing.then(async () => {
        const next = { ...keys, [provider]: value }
        await entry.setPassword(JSON.stringify({ version: 1, keys: next }))
        keys = next
      })
      writing = operation.catch(() => {})
      return operation
    },
  }
}
