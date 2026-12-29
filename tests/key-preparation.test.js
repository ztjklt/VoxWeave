import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { keyStore, settleClosing } from '../server/credentials.js'
import { liveKeyPlan, requestAccounts, stageProviders } from '../src/accountScope.js'
import { group2 } from '../src/modelGroup.js'
import { mockCredential } from './fixtures/privacy.js'

function setup(providerNames, read) {
  const entries = Object.fromEntries(providerNames.map(p => [p, { getPassword: () => read(p) }]))
  return keyStore({}, entries, { prepareOnly: true })
}

test('opening, displaying inventory and unsolicited or repeated requests cannot prompt for a password', async () => {
  const names = ['deepseek', 'gemini', 'openai']
  const reads = []
  const vault = setup(names, p => { reads.push(p); return 'sample-material-only' })
  await vault.load(names)
  assert.equal(vault.status().deepseek.deferred, true)
  for (const name of names) {
    await assert.rejects(vault.unlock(name), /一键准备/)
    assert.equal(vault.status()[name].tail, '')
  }
  assert.deepEqual(reads, [])
  await Promise.all(Array.from({length: 3}, () => vault.unlock('deepseek', { retry: true })))
  for (let i = 0; i < 10; i++) await vault.unlock('deepseek')
  assert.deepEqual(reads, ['deepseek'])
  assert.equal(vault.status().deepseek.deferred, false)
  assert.doesNotMatch(JSON.stringify(vault.status()), /sample-material/)
})

test('a cancelled system prompt stays quiet and only a new manual preparation can retry', async () => {
  let calls = 0
  const vault = setup(['deepseek'], () => {
    if (++calls === 1) throw Error('private error')
    return 'only-a-fixture'
  })
  await vault.load(['deepseek'])
  await assert.rejects(vault.unlock('deepseek', { retry: true }), /已停止准备/)
  assert.equal(vault.status().deepseek.locked, true)
  await Promise.all(Array.from({length: 12}, () => assert.rejects(vault.unlock('deepseek'), /一键准备/)))
  assert.equal(calls, 1)
  await vault.unlock('deepseek', { retry: true })
  assert.equal(vault.status().deepseek.locked, false)
  assert.equal(calls, 2)
})

test('an open dialog cannot stall the live queue or be reused as permission for another provider', async () => {
  let complete, started = 0
  const vault = setup(['gemini', 'deepseek'], () => new Promise(resolve => { ++started; complete = resolve }))
  await vault.load(['gemini', 'deepseek'])
  const job = vault.unlock('gemini', { retry: true })
  await assert.rejects(vault.unlock('gemini'), /一键准备/)
  await assert.rejects(vault.unlock('deepseek'), /一键准备/)
  assert.equal(started, 1)
  complete('only-a-fixture')
  await job
  assert.equal(vault.status().deepseek.deferred, true)
})

test('only selected routes, granted supplements and the explicit group participate', async () => {
  const providers = ['aliyun','deepseek','gemini','openai']
  const vault = setup(providers, () => 'only-a-fixture')
  await vault.load(providers)
  const state = {keyPreparation:true, credentials:vault.status()}
  const plan = (...args) => liveKeyPlan(state, ...args)
  assert.deepEqual(plan('whisper', 'excerpt'), {ids:[], waiting:false})
  assert.deepEqual(plan('aliyun','deepseek').ids, ['aliyun','deepseek'])
  assert.deepEqual(plan('aliyun','deepseek',{photos:true,grant:{provider:'gemini'}}).ids, ['aliyun','deepseek','gemini'])
  assert.deepEqual(plan('whisper',group2).ids, ['deepseek','openai','gemini'])
  assert.deepEqual(stageProviders({credentials:state.credentials},providers), [])
  assert.deepEqual(requestAccounts('stage-keys',{provider:'deepseek'}), ['deepseek'])
  await vault.unlock('deepseek',{retry:true})
  state.credentials = vault.status()
  assert.equal(plan('whisper','deepseek').waiting,false)
  assert.equal(plan('aliyun','deepseek').waiting,true)
})

test('a temporary key never causes a new prompt when it is cleared', async () => {
  let reads = 0
  const entries = { deepseek: { async getPassword() { ++reads; return 'local-credential-for-test' } } }
  for (const inventory of [[], ['deepseek']]) {
    const vault = keyStore({}, entries, { prepareOnly: true })
    await vault.load(inventory)
    await vault.change({ provider: 'deepseek', action: 'save', secret: mockCredential(), persist: false })
    await vault.change({ provider: 'deepseek', action: 'remove' })
    assert.equal(reads, 0)
    assert.equal(vault.status().deepseek.deferred, !!inventory.length)
    assert.equal(vault.status().deepseek.enabled, !!inventory.length)
    assert.equal(vault.status().deepseek.tail, '')
  }
})

test('deleting an item cannot immediately read it back or cause a second prompt', async () => {
  let reads = 0, removed = 0
  const entries = { gemini: {
    async getPassword() { ++reads; return 'do-not-return-deleted-entry' },
    async deleteCredential() { ++removed },
  } }
  const vault = keyStore({}, entries, { prepareOnly: true })
  await vault.load(['gemini'])
  await vault.change({provider:'gemini',action:'remove'})
  assert.equal(removed, 1)
  assert.equal(reads, 0)
  assert.equal(vault.status().gemini.source, 'none')
  assert.equal(vault.status().gemini.enabled, false)
})

test('two overlapping presenter actions cannot stack native prompts', async () => {
  let ok
  const calls = []
  const vault = setup(['deepseek','gemini'], id => {
    calls.push(id)
    if (id === 'deepseek') return new Promise(resolve => { ok = resolve })
    return 'fake-and-never-sent'
  })
  await vault.load(['deepseek','gemini'])
  const first = vault.unlock('deepseek', {retry:true})
  await assert.rejects(vault.unlock('gemini', {retry:true}), /上一个/)
  assert.deepEqual(calls, ['deepseek'])
  ok('fake-and-never-sent')
  await first
  await vault.unlock('gemini', {retry:true})
  assert.deepEqual(calls, ['deepseek','gemini'])
})

for (const [title, bad] of [
  ['damaged JSON', 'not a valid local profile'],
  ['missing key', '{"workspace":"testing"}'],
  ['invalid workspace', '{"workspace":"example.org","key":"fake-placeholder-value"}'],
  ['invalid key', '{"workspace":"testing","key":"not valid"}'],
]) test('invalid saved Bailian entry remains repairable without a retry loop · ' + title, async () => {
  let reads = 0
  const vault = setup(['aliyun'], () => {
    ++reads
    return reads === 1 ? bad : '{"workspace":"testing","key":"fake-placeholder-value"}'
  })
  await vault.load(['aliyun'])
  await assert.rejects(vault.unlock('aliyun', {retry:true}), /本机保存的配置/)
  const status = vault.status().aliyun
  assert.equal(status.deferred, true)
  assert.equal(status.invalid, true)
  assert.equal(status.canPersist, true)
  assert.equal(status.tail, '')
  assert.ok(!vault.env.DASHSCOPE_API_KEY && !vault.env.DASHSCOPE_WORKSPACE)
  await assert.rejects(vault.unlock('aliyun'), /一键准备/)
  assert.equal(reads, 1)
  await vault.unlock('aliyun', {retry:true})
  assert.equal(vault.status().aliyun.deferred, false)
  assert.ok(!vault.status().aliyun.invalid)
  assert.equal(reads, 2)
})

test('pasted text and local excerpts never ask for a speech-only service', async () => {
  const vault = setup(['deepseek'], () => { throw Error('unexpected call') })
  await vault.load(['deepseek'])
  const state = { keyPreparation:true, deepseek:true, credentials:vault.status(), asrAI:true, animationAI:true }
  assert.deepEqual(liveKeyPlan(state,'local','excerpt',null,false).ids, [])
  assert.deepEqual(liveKeyPlan(state,'whisper','excerpt',null,false).ids, ['deepseek'])
  assert.deepEqual(liveKeyPlan(state,'local','deepseek',null,false).ids, ['deepseek'])
})

test('a missing native entry is never reported ready and cannot silently fall back to another account', async () => {
  const vault = keyStore({DEEPSEEK_API_KEY: mockCredential()}, {
    deepseek: { getPassword: async () => null },
  }, { prepareOnly: true })
  await vault.load(['deepseek'])
  await assert.rejects(vault.unlock('deepseek', {retry:true}), /本机保存的配置/)
  const status = vault.status().deepseek
  assert.equal(status.tail, '')
  assert.equal(status.deferred, true)
  assert.equal(status.invalid, true)
  await assert.rejects(vault.unlock('deepseek'), /一键准备/)
})

test('missing inventory cannot turn startup into an interactive keyring scan', async () => {
  let reads = 0
  const vault = setup(['aliyun','deepseek','gemini','openai'], () => { ++reads; return null })
  await vault.load()
  assert.equal(reads, 0)
  assert.ok(Object.values(vault.status()).every(entry => !entry.enabled))
})

for (const phase of ['response', 'body']) test('explicit connection check stops at 10s during '+phase+' without rotating or opening any other saved key', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const reads = []
  const vault = setup(['deepseek', 'openai'], p => {
    reads.push(p)
    return 'sample-old-saved-value'
  })
  await vault.load(['deepseek', 'openai'])
  const before = vault.status()
  const asked = []
  let release
  const held = new Promise(resolve => { release = resolve })
  const ok = { ok: true, json: async () => ({ data: [{ id: 'deepseek-flash' }] }) }
  t.mock.method(globalThis, 'fetch', (_url, opts) => {
    asked.push(opts.signal)
    if (asked.length > 1) return Promise.resolve(ok)
    return phase === 'response' ? held : Promise.resolve({ ok: true, json: () => held })
  })
  const request = { provider: 'deepseek', action: 'test', secret: mockCredential() }
  const pending = vault.change(request)
  await Promise.resolve()
  t.mock.timers.tick(9999)
  assert.equal(asked[0].aborted, false)
  const failure = assert.rejects(pending, e => /连接测试超时/.test(e.message) && !/value/.test(e.message))
  t.mock.timers.tick(1)
  assert.equal(asked[0].aborted, true)
  await failure
  assert.deepEqual(vault.status(), before)
  assert.deepEqual(reads, [])
  assert.equal(asked.length, 1)
  const checks = await vault.change(request)
  assert.equal(checks[0].listed, true)
  release(phase === 'response' ? ok : { data: [] })
  await Promise.resolve()
  assert.equal(asked.length, 2)
  assert.deepEqual(reads, [])
  assert.deepEqual(vault.status(), before)
})

test('server keeps the provider error for refused connection checks and never waits for its body', async t => {
  const vault = setup([], () => assert.fail('unexpected native read'))
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    calls++
    return { ok: false, status: 429, json: () => assert.fail('provider body') }
  })
  await assert.rejects(vault.change({ provider: 'gemini', action: 'test', secret: mockCredential() }),
    e => e.rateLimited && e.status === 429 && !/value/.test(e.message))
  assert.equal(calls, 1)
  assert.equal(vault.status().gemini.enabled, false)
})

function listener(readyState = 2) {
  return Object.assign(new EventEmitter(), { readyState })
}

test('key preparation never waits on a live, connecting or mixed set of listeners', () => {
  for (const states of [[], [0], [1], [1, 2], [2, 3]]) {
    const clients = new Set(states.map(listener))
    assert.equal(settleClosing(clients), undefined)
    for (const ws of clients) assert.equal(ws.listenerCount('close'), 0)
  }
})

test('the last server socket releases a shared wait without touching a new listener', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const first = listener(), last = listener(), next = listener(1)
  const clients = new Set([first, last])
  const pending = settleClosing(clients)
  assert.ok(pending)
  assert.equal(settleClosing(clients), pending)
  assert.equal(first.listenerCount('close'), 1)
  let ready = false
  pending.then(() => { ready = true })
  clients.delete(first)
  first.emit('close')
  await Promise.resolve()
  assert.equal(ready, false)
  clients.add(next)
  assert.equal(settleClosing(clients), undefined)
  clients.delete(last)
  last.emit('close')
  await pending
  assert.equal(ready, true)
  assert.equal(clients.size, 1)
  for (const ws of [first, last, next]) assert.equal(ws.listenerCount('close'), 0)
})

test('a closing socket that never drains is still present after the bounded wait', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const ws = listener()
  const clients = new Set([ws])
  const pending = settleClosing(clients)
  t.mock.timers.tick(89)
  assert.equal(ws.listenerCount('close'), 1)
  t.mock.timers.tick(1)
  await pending
  assert.equal(ws.listenerCount('close'), 0)
  assert.equal(clients.has(ws), true)
  const later = settleClosing(clients)
  assert.notEqual(later, pending)
  clients.delete(ws)
  ws.emit('close')
  await later
})

test('a pending manual prompt blocks speech only until the OS settles', async () => {
  let release
  const vault = setup(['deepseek'], () => new Promise(resolve => { release = resolve }))
  await vault.load(['deepseek'])
  assert.equal(vault.preparing(), false)
  const prep = vault.unlock('deepseek', { retry: true })
  assert.equal(vault.preparing(), true)
  await Promise.resolve()
  release('sample-saved-test-value')
  await prep
  assert.equal(vault.preparing(), false)
})

test('an explicit unlock of the shared Mac configuration also keeps the microphone waiting', async () => {
  let stop
  const desktop = {
    state: 'locked',
    authorize: () => new Promise((_, reject) => { stop = reject }),
  }
  const vault = keyStore({}, {}, { prepareOnly: true, desktop })
  await vault.load([])
  assert.equal(vault.preparing(), false)
  const failure = vault.authorizeDesktop()
  assert.equal(vault.preparing(), true)
  stop(Error('user declined'))
  await assert.rejects(failure, /user declined/)
  assert.equal(vault.preparing(), false)
})
