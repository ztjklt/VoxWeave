import test from 'node:test'
import assert from 'node:assert/strict'
import { keyStore, keychainService } from '../server/credentials.js'
import { desktopKeys, profileAccount } from '../server/desktopKeys.js'
import { accountProviders, liveKeyPlan } from '../src/accountScope.js'

const example = id => 'fixture-only-value-' + id
const saved = id => id === 'aliyun'
  ? JSON.stringify({ key: example(id), workspace: 'test-only' })
  : example(id)
const request = (provider, secret = example(provider)) => ({
  action: 'save', persist: true, provider, secret, workspace: 'test-only',
})

function device() {
  const disk = { data: null, prompts: [], reads: [], legacy: {}, locked: false, refused: false, writeFailure: false }
  async function start() {
    const entries = Object.fromEntries(accountProviders.map(id => [id, {
      async getPassword() {
        disk.prompts.push(id)
        if (disk.refused) throw Error()
        return disk.legacy[id]
      },
    }]))
    const desktop = desktopKeys(index => {
      disk.reads.push(index)
      if (disk.locked || index > 0) throw Error('interaction not allowed')
      return disk.data
    }, {
      async getPassword() {
        disk.prompts.push('profile')
        if (disk.refused) throw Error('denied')
        return disk.data
      },
      async setPassword(data) {
        if (disk.writeFailure) throw Error('not persisted')
        disk.data = data
      },
    })
    const vault = keyStore({}, entries, { prepareOnly: true, desktop })
    await vault.load(Object.keys(disk.legacy))
    return { vault, desktop }
  }
  return { disk, start }
}

test('Mac saves all four settings once and reopens with one quiet read even after concurrent saves', async () => {
  const { disk, start } = device()
  const { vault } = await start()
  await Promise.all(accountProviders.map(id => vault.change(request(id))))
  for (let i = 0; i < 4; ++i) {
    const next = (await start()).vault
    const state = { credentials: next.status(), keyPreparation: true }
    for (const id of accountProviders) {
      assert.equal(state.credentials[id].enabled, true)
      assert.equal(state.credentials[id].deferred, false)
      await next.unlock(id)
      assert.equal(JSON.stringify(state).includes(example(id)), false)
    }
    assert.equal(next.env.DASHSCOPE_WORKSPACE, 'test-only')
    assert.equal(next.env.DASHSCOPE_API_KEY, example('aliyun'))
    assert.equal(liveKeyPlan(state, 'aliyun', 'deepseek', { grant: { provider: 'gemini' } }).waiting, false)
  }
  assert.deepEqual(disk.reads, [0, 0, 0, 0, 0])
  assert.deepEqual(disk.prompts, [])
  assert.notEqual(keychainService(false), keychainService(true))
  assert.ok(!accountProviders.includes(profileAccount))
})

test('Mac never falls back to a legacy account while locked, stops after denial, and merges concurrent unlocks', async () => {
  const { disk, start } = device()
  const { vault } = await start()
  await Promise.all(accountProviders.map(id => vault.change(request(id))))
  disk.legacy.deepseek = 'fixture-legacy-account'
  disk.locked = true
  disk.refused = true
  const next = await start()
  assert.equal(next.desktop.state, 'locked')
  assert.ok(!next.vault.env.DEEPSEEK_API_KEY)
  await assert.rejects(next.vault.change(request('deepseek')), /解锁/)
  assert.deepEqual(disk.prompts, [])
  await assert.rejects(next.vault.authorizeDesktop(), /未解锁/)
  assert.deepEqual(disk.prompts, ['profile'])
  assert.equal(next.desktop.state, 'locked')
  disk.refused = false
  await Promise.all([next.vault.authorizeDesktop(), next.vault.authorizeDesktop()])
  assert.equal(next.desktop.state, 'ready')
  assert.deepEqual(disk.prompts, ['profile', 'profile'])
  assert.equal(next.vault.env.DEEPSEEK_API_KEY, example('deepseek'))
  assert.deepEqual(disk.reads, [0, 0])
})

test('one legacy authorization is migrated without opening any other service, even after a restart', async () => {
  const { disk, start } = device()
  disk.legacy = { deepseek: saved('deepseek'), gemini: saved('gemini') }
  const { vault } = await start()
  assert.deepEqual(disk.prompts, [])
  assert.equal(vault.status().gemini.deferred, true)
  await vault.unlock('gemini', { retry: true })
  assert.equal(vault.status().deepseek.deferred, true)
  const next = await start()
  assert.equal(next.vault.status().gemini.deferred, false)
  assert.equal(next.vault.env.GEMINI_API_KEY, saved('gemini'))
  assert.deepEqual(disk.prompts, ['gemini'])
  await next.vault.change({ provider: 'gemini', action: 'remove' })
  assert.equal((await start()).vault.status().gemini.enabled, false)
  assert.deepEqual(disk.prompts, ['gemini'])
})

test('removing, replacing and temporarily overriding a key do not reset other providers', async () => {
  const { disk, start } = device()
  const { vault } = await start()
  await Promise.all(accountProviders.map(id => vault.change(request(id))))
  await vault.change({ ...request('deepseek', 'fixture-temporary-only'), persist: false })
  await vault.change(request('gemini', 'fixture-saved-change'))
  await vault.change({ provider: 'openai', action: 'remove' })
  assert.ok(!disk.data.includes('fixture-temporary-only'))
  const next = (await start()).vault
  assert.equal(next.env.DEEPSEEK_API_KEY, saved('deepseek'))
  assert.equal(next.env.GEMINI_API_KEY, 'fixture-saved-change')
  assert.equal(next.env.DASHSCOPE_WORKSPACE, 'test-only')
  assert.ok(!next.status().openai.enabled)
  assert.deepEqual(disk.prompts, [])
})

test('write failure keeps the last complete copy, corrupt data never triggers an overwrite', async () => {
  const { disk, start } = device()
  const { vault } = await start()
  await vault.change(request('gemini'))
  const before = disk.data
  disk.writeFailure = true
  await assert.rejects(vault.change(request('gemini', 'fixture-failed-change')), /写入失败/)
  assert.equal(disk.data, before)
  assert.equal(vault.env.GEMINI_API_KEY, saved('gemini'))
  disk.writeFailure = false
  await vault.change(request('aliyun'))
  assert.equal((await start()).vault.env.GEMINI_API_KEY, saved('gemini'))
  disk.data = '{"keys":null,"version":1}'
  const broken = await start()
  assert.equal(broken.desktop.state, 'damaged')
  await assert.rejects(broken.vault.change(request('gemini')), /解锁/)
  assert.equal(disk.data, '{"keys":null,"version":1}')
  assert.deepEqual(disk.prompts, [])
})
