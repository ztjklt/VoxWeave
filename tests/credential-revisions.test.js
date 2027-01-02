import test from 'node:test'
import assert from 'node:assert/strict'
import { accountLease } from '../server/accountLease.js'
import { keyStore } from '../server/credentials.js'
import { accountHeader, accountProviders, createAccountScope } from '../src/accountScope.js'
import { createKeyActions, currentPreparationNotice, keyIdentity, preparationResult, preparationState } from '../src/keyActions.js'
import { mockCredential } from './fixtures/privacy.js'

const provider = 'deepseek'
const version = (revision = 0, other = 0, server = 'a') => [server.repeat(36), 0, revision, other, 0].join('.')
const profile = (accountVersion, desktopProfile = 'ready') => ({
  accountVersion, desktopProfile, keyPreparation: true,
  credentials: { [provider]: { source: 'keychain', enabled: true, deferred: true } },
})
const approve = provider => ({ provider, approved: true })

test('整份解锁绑定四个服务，单项操作只绑定当前服务，全程沿用讲者看到的版本', async () => {
  const accounts = createAccountScope()
  const calls = []
  const { manual } = createKeyActions(accounts, async (route, body, signal, headers) => {
    calls.push({ route, headers, fields: Object.keys(body).sort() })
    return { ready: true }
  })
  const before = version()
  accounts.observe(before)
  accounts.observe(version(0, 1))
  const locked = profile(before, 'locked')
  await assert.rejects(manual('stage-keys', approve('desktop'), undefined, locked), /配置已变更/)
  await manual('stage-keys', approve(provider), undefined, profile(before))
  assert.deepEqual(calls, [{
    route: 'stage-keys', headers: { [accountHeader]: before }, fields: ['approved', 'provider'],
  }])
  for (const next of [version(1, 1), version(2, 1), version(0, 0, 'b')]) {
    accounts.observe(next)
    assert.notEqual(keyIdentity(next, provider), keyIdentity(before, provider))
    for (const action of ['save', 'test', 'remove'])
      await assert.rejects(manual('credentials', { provider, action }, undefined, profile(before)), /配置已变更/)
  }
  assert.equal(calls.length, 1)
})

test('已授权的旧按钮不重复询问，迟到的版本不能把面板切回旧账号', async () => {
  const accounts = createAccountScope()
  let calls = 0
  const keys = createKeyActions(accounts, async () => { ++calls; return { ready: true } })
  const shown = profile(version(), 'locked')
  keys.observe(undefined, shown, accounts.observe, true)
  await keys.manual('stage-keys', approve('desktop'), undefined, shown)
  await keys.manual('stage-keys', approve('desktop'), undefined, shown)
  assert.equal(calls, 1)
  keys.observe(version(), profile(version(1)), accounts.observe, true)
  assert.throws(() => keys.observe(version(), shown, accounts.observe, true), /配置已变更/)
  assert.equal(accounts.capture([]).token, version(1))
})

test('未解锁、损坏和组件不可用时不借用宿主账号，首次载入前也不暴露尾号', async () => {
  for (const state of ['locked', 'damaged', 'unavailable']) {
    const base = { DASHSCOPE_WORKSPACE: 'test-only', DASHSCOPE_API_KEY: mockCredential(),
      DEEPSEEK_API_KEY: mockCredential(), OPENAI_API_KEY: mockCredential(), GEMINI_API_KEY: mockCredential() }
    const vault = keyStore(base, {}, { prepareOnly: true, desktop: { state } })
    const check = () => {
      assert.ok(Object.keys(base).every(name => !vault.env[name]))
      const status = vault.status()
      for (const id of accountProviders) {
        assert.equal(status[id].enabled, false)
        assert.equal(status[id].canPersist, false)
        assert.equal(status[id].tail, '')
      }
    }
    check()
    await vault.load(accountProviders)
    check()
  }
})

test('不完整的新密钥测试不能退回已保存项，异常服务标识不能写入', async t => {
  let reads = 0, sends = 0
  const vault = keyStore({}, {
    [provider]: { async getPassword() { ++reads; return mockCredential() } },
  }, { prepareOnly: true })
  t.mock.method(globalThis, 'fetch', async () => { ++sends; return { ok: true, json: () => ({ data: [] }) } })
  await vault.load([provider])
  for (const secret of ['', '  ', false, null, {}])
    await assert.rejects(vault.change({ provider, action: 'test', secret }), /请输入新密钥/)
  await assert.rejects(vault.change({
    provider: [provider], action: 'save', secret: mockCredential(), persist: false,
  }), /服务商/)
  assert.equal(reads, 0)
  assert.equal(sends, 0)
  assert.equal(vault.status()[provider].deferred, true)
  await vault.change({ provider, action: 'test' })
  assert.equal(reads, 1)
  assert.equal(sends, 1)
})

test('等待授权时更换账号，旧连接测试在发送前停止且新选择仍然可用', async t => {
  const opened = Promise.withResolvers()
  const approval = Promise.withResolvers()
  let sends = 0
  const vault = keyStore({}, {
    [provider]: { getPassword() { opened.resolve(); return approval.promise } },
  }, { prepareOnly: true })
  await vault.load([provider])
  const accounts = accountLease()
  const original = accounts.bind(accounts.version(), [provider])
  const change = input => accounts.change(vault, { provider, ...input }, () => {}, original.check)
  t.mock.method(globalThis, 'fetch', async () => { ++sends; return { ok: true, json: () => ({ data: [] }) } })
  const old = change({ action: 'test' })
  await opened.promise
  const update = change({ action: 'save', secret: mockCredential(), persist: false })
  approval.resolve(mockCredential())
  await assert.rejects(old, /账号已变更/)
  await update
  assert.equal(sends, 0)
  assert.equal(original.valid(), false)
  const current = accounts.bind(accounts.version(), [provider])
  await accounts.change(vault, { provider, action: 'test' }, () => {}, current.check)
  assert.equal(sends, 1)
})

test('旧准备被阻止后，刷新仍给出可见原因，不把新账号当成本次准备成功', () => {
  const ids = [provider]
  const shown = profile(version())
  const changed = profile(version(1))
  const refused = preparationResult(shown, changed, ids, '上一版操作失败')
  assert.equal(refused.prepared, false)
  assert.equal(refused.notice.permission, preparationState(changed, ids).permission)
  assert.notEqual(refused.notice.permission, preparationState(shown, ids).permission)
  assert.match(refused.notice.text, /服务配置已变更/)
  assert.doesNotMatch(refused.notice.text, /上一版/)
  changed.credentials[provider].deferred = false
  assert.equal(preparationResult(shown, changed, ids, '').prepared, false)
  const other = profile(version(0, 1))
  assert.equal(preparationResult(shown, other, ids, '未完成授权').notice.text, '未完成授权')
  other.credentials[provider].deferred = false
  assert.deepEqual(preparationResult(shown, other, ids, ''), { prepared: true, notice: null })
})

test('删项提示只保留本次版本里已移除的服务，改选默认后不借用其他项', () => {
  const before = profile(version())
  const next = profile(version(1))
  next.credentials[provider] = { enabled: false, source: 'none' }
  next.credentials.gemini = { enabled: true, source: 'keychain', deferred: true }
  const { prepared, notice } = preparationResult(before, next, [provider], '')
  assert.equal(prepared, false)
  assert.deepEqual(notice.removed, ['deepseek'])
  assert.match(notice.text, /密钥已移除/)
  const newScope = preparationState(next, ['gemini'])
  assert.deepEqual(newScope.pending, ['gemini'])
  assert.notEqual(newScope.permission, notice.permission)
  assert.equal(currentPreparationNotice(notice, next, newScope.permission), notice)
  assert.equal(currentPreparationNotice(notice, { ...next, accountVersion: version(2) }, newScope.permission), null)
  assert.equal(currentPreparationNotice(notice, profile(version(1)), newScope.permission), null)
  const locked = { ...next, desktopProfile: 'locked' }
  assert.equal(preparationResult(before, locked, [provider], '').notice.removed, undefined)
})

test('等待中的服务换成其他来源后，只说明原项，并在来源或账号再次改变时清除', () => {
  const before = profile(version())
  for (const [source, text] of [
    ['env', /环境变量/], ['memory', /临时密钥.*本次有效/], ['keychain', /已保存的密钥已变更/],
  ]) {
    const next = profile(version(1))
    next.credentials[provider] = { enabled: true, deferred: false, source }
    const { prepared, notice } = preparationResult(before, next, [provider], '')
    assert.equal(prepared, false)
    assert.deepEqual(notice.replaced, [provider])
    assert.match(notice.text, text)
    assert.equal(currentPreparationNotice(notice, next, 'different-route'), notice)
    assert.equal(currentPreparationNotice(notice, { ...next, accountVersion: version(2) }, ''), null)
    assert.equal(currentPreparationNotice(notice, { ...next, desktopProfile: 'locked' }, ''), null)
    next.credentials[provider].source = source === 'env' ? 'memory' : 'env'
    assert.equal(currentPreparationNotice(notice, next, ''), null)
  }
})
