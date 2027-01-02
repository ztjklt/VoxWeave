import { randomUUID } from 'node:crypto'
import { accountChanged, accountProviders, decodeAccountVersion } from '../src/accountScope.js'

export function accountLease() {
  const server = randomUUID()
  const revisions = Object.fromEntries(accountProviders.map(p => [p, 0]))
  const changing = new Set()
  const version = () => [server, ...accountProviders.map(p => revisions[p])].join('.')

  function bind(value, providers) {
    const expected = decodeAccountVersion(value)
    // Before any switch, the unversioned local protocol remains usable.
    // Never take a missing or malformed version as consent to a new account.
    const valid = () => providers.every(p =>
      !changing.has(p) && (value == null ? !revisions[p] :
        expected?.server === server && expected[p] === revisions[p]))
    function check() {
      if (!valid()) throw Error(accountChanged)
    }
    function environment(env) {
      check()
      // Copy after lazy unlock; future changes to the vault cannot re-route
      // a retry, a multi-model review, or an already attached speech socket.
      return { ...env, checkAccount: check, photoRevision: revisions.deepseek }
    }
    return { valid, check, environment, providers }
  }

  async function change(vault, input, onChange, checkAccount) {
    const provider = input.provider
    if (!['save', 'remove'].includes(input.action) || !accountProviders.includes(provider))
      return vault.change(input, checkAccount)
    if (changing.has(provider)) throw Error('正在更换该服务的密钥，请稍后重试')
    changing.add(provider)
    try {
      const result = await vault.change(input)
      revisions[provider]++
      onChange(provider)
      return result
    } finally {
      changing.delete(provider)
    }
  }
  return { version, bind, change }
}
