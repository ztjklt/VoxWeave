import assert from 'node:assert/strict'
import test from 'node:test'
import { connectionReceipt, connectionState, keyReadiness } from '../src/keyActions.js'

const ids = ['aliyun', 'deepseek', 'gemini']
const roster = (revision = '1.2.3.4', server = '00000000-0000-4000-8000-000000000001') => ({
  accountVersion: server + '.' + revision,
  credentials: Object.fromEntries(ids.map(id => [id, { enabled: true, deferred: false, source: 'keychain' }])),
})

test('已载入的计数不包含未授权、无效、缺失的服务，也不把本次有效重复计入', () => {
  for (let n = 0; n <= 3; n++) {
    const s = roster()
    for (const id of ids.slice(n)) s.credentials[id].deferred = true
    assert.deepEqual(keyReadiness(s, ids), { loaded: n, waiting: 3 - n })
  }
  const s = roster()
  s.credentials.aliyun.invalid = s.credentials.aliyun.deferred = true
  s.credentials.deepseek.source = 'memory'
  delete s.credentials.gemini
  assert.deepEqual(keyReadiness(s, ids), { loaded: 1, waiting: 0 })
  assert.equal(connectionState(s, 'deepseek'), 'untested')
  assert.equal(connectionState(s, 'aliyun'), undefined)
  assert.equal(connectionState(s, 'gemini'), undefined)
})

test('只有当前生效的账号可以记住这一次面板里的列表测试，新输入和切换服务不串用', () => {
  const s = roster()
  const result = { ...roster(), checks: [{ label: '仅供测试', listed: true }] }
  const receipt = connectionReceipt(s, 'deepseek', result)
  assert.deepEqual(Object.keys(receipt).sort(), ['id', 'identity', 'state'])
  assert.equal(connectionState(roster('2.2.2.2'), 'gemini', receipt), 'untested')
  assert.equal(connectionState(s, 'deepseek', receipt), 'connected')
  assert.equal(connectionState(roster('2.2.3.4'), 'deepseek', receipt), 'connected')
  assert.equal(connectionState(roster('1.3.3.4'), 'deepseek', receipt), 'untested')
  assert.equal(connectionReceipt(roster('1.3.3.4'), 'deepseek', result), undefined)
  assert.equal(connectionReceipt(s, 'deepseek', result, {}), undefined)
  assert.equal(connectionReceipt(s, 'deepseek', undefined, {}), undefined)
  assert.equal(connectionReceipt(s, 'deepseek', s), undefined)
  assert.equal(connectionReceipt({ ...s, accountVersion: '' }, 'deepseek', result), undefined)
  assert.equal(connectionState({ ...s, accountVersion: '' }, 'deepseek', receipt), 'untested')
  const restarted = roster('1.2.3.4', '00000000-0000-4000-8000-000000000002')
  assert.equal(connectionState(restarted, 'deepseek', receipt), 'untested')
  s.credentials.deepseek.deferred = true
  assert.equal(connectionState(s, 'deepseek', receipt), undefined)
})

test('连通但缺少候选模型、读表失败和未测试分别呈现，百炼可以只返回空核对表', () => {
  const status = roster()
  const check = (id, checks) => connectionState(status, id, connectionReceipt(status, id, { ...status, checks }))
  assert.equal(check('gemini', [{ listed: true }, { listed: false }]), 'partial')
  assert.equal(check('deepseek', []), 'partial')
  assert.equal(check('aliyun', []), 'connected')
  assert.equal(check('deepseek', undefined), 'untested')
  assert.equal(connectionState(status, 'aliyun', connectionReceipt(status, 'aliyun')), 'failed')
})
