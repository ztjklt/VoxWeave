import test from 'node:test'
import assert from 'node:assert/strict'
import { talkModels, talkModelState, saveModelChoices } from '../src/modelPreferences.js'
import { routeDefaults, prefKey } from '../src/ai.js'
import { drawingOffer } from '../src/artProvider.js'
import { group2, liveOptions } from '../src/modelGroup.js'
import { launchChanges } from '../src/launchReview.js'
import { routesFor } from '../src/launch.js'
import { presets } from '../server/setupGuide.js'
import { liveKeyPlan, requestAccounts } from '../src/accountScope.js'

const ready = { modelGroups: [group2], openai: true, gemini: true, aliyun: true, deepseek: true, whisper: true }
function storage(t) {
  let saved = { minutes: 'gemini', unrelated: true, art: 'local' }, writes = 0
  const mock = {
    getItem(key) { assert.equal(key, prefKey); return JSON.stringify(saved) },
    setItem(key, data) { assert.equal(key, prefKey); saved = JSON.parse(data); writes++ },
    state() { return { writes, saved } },
  }
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { value: mock, configurable: true })
  t.after(() => old ? Object.defineProperty(globalThis, 'localStorage', old) : delete globalThis.localStorage)
  return mock
}

test('演讲组合 · 一次写入三个选择，保留纪要设置，不包含配图授权', t => {
  const s = storage(t)
  assert.equal(talkModelState(ready, routeDefaults(ready)).selected, false)
  saveModelChoices(talkModels, ready)
  assert.deepEqual(s.state(), { writes: 1, saved: { ...talkModels, minutes: 'gemini', unrelated: true } })
  assert.deepEqual(routesFor(ready, 'voice'), { speech: 'aliyun', writer: 'deepseek' })
  assert.equal(talkModelState(ready, routeDefaults(ready)).selected, true)
  assert.equal(drawingOffer(['openai', 'gemini', 'deepseek'], routeDefaults).provider, 'gemini')
  assert.equal(presets(ready)[0].routes.speech, 'aliyun')
  assert.equal(routeDefaults(ready).minutes, 'gemini')
  saveModelChoices({ writer: group2 }, ready)
  assert.equal(routesFor(ready, 'voice').writer, group2)
  assert.equal(s.state().saved.art, 'gemini')
})

test('演讲组合 · 缺少任何服务不部分改写，丢失生图连接不会改推另一家', t => {
  const s = storage(t)
  for (const id of Object.values(talkModels)) {
    const unavailable = { ...ready, [id]: false }
    assert.deepEqual(talkModelState(unavailable, talkModels), { selected: false, missing: [id] })
    assert.throws(() => saveModelChoices(talkModels, unavailable))
  }
  assert.equal(s.state().writes, 0)
  saveModelChoices(talkModels, ready)
  assert.equal(drawingOffer(['openai', 'deepseek'], routeDefaults), null)
  const dropped = { ...ready, aliyun: false, deepseek: false }
  assert.deepEqual(launchChanges(dropped, 'voice', routesFor(dropped, 'voice'), {}).map(c => c.task),
    ['speech', 'writer'])
  assert.deepEqual(s.state().saved, { ...talkModels, unrelated: true, minutes: 'gemini' })
})

test('开场准备 · 旧钥匙串里有四家服务也不会自动改成三方联用', t => {
  const box = storage(t)
  const ids = ['aliyun', 'openai', 'gemini', 'deepseek']
  const credentials = Object.fromEntries(ids.map(id => [id, { enabled: true, deferred: true, source: 'keychain' }]))
  const status = { ...ready, credentials, keyPreparation: true }
  for (const profile of [status, { ...status, runtime: 'trial' }, { ...status, localWebKeys: true }]) {
    assert.equal(presets(profile)[0].routes.writer, 'deepseek')
    for (const mode of ['voice', 'text', 'file']) assert.equal(routesFor(profile, mode).writer, 'deepseek')
    const { speech, writer } = routesFor(profile, 'voice')
    assert.deepEqual(liveKeyPlan(profile, speech, writer), { ids: ['aliyun', 'deepseek'], waiting: true })
    assert.deepEqual(liveKeyPlan(profile, speech, writer, { grant: { provider: 'gemini' } }).ids,
      ['aliyun', 'deepseek', 'gemini'])
    assert.equal(routeDefaults(profile).art, 'local')
  }
  for (const item of Object.values(credentials)) item.deferred = false
  assert.equal(routeDefaults(status).writer, 'deepseek')
  assert.equal(box.state().writes, 0)
  assert.equal(routesFor(status, 'voice', { writer: group2 }).writer, group2)
  assert.equal(routesFor(status, 'voice', { writer: 'excerpt' }).writer, 'excerpt')
  saveModelChoices({ writer: group2 }, status)
  const { speech, writer } = routesFor(status, 'voice')
  assert.equal(writer, group2)
  assert.deepEqual(liveKeyPlan(status, speech, writer),
    { ids: ['aliyun', 'deepseek', 'openai', 'gemini'], waiting: false })
  assert.equal(routesFor({ ...status, openai: false }, 'voice').writer, 'deepseek')
  assert.equal(box.state().saved.writer, group2)
})

test('开场准备 · 空偏好、异常本机存储和无联网配置都可安全选择', t => {
  const box = storage(t)
  const profile = { ...ready, keyPreparation: true }
  for (const raw of [null, '{', '{"writer":"not-a-provider"}']) {
    box.getItem = () => raw
    assert.deepEqual(routeDefaults(profile), { ...talkModels, minutes: 'deepseek-flash' })
  }
  box.getItem = () => { throw Error('denied') }
  assert.equal(routeDefaults(profile).writer, 'deepseek')
  assert.equal(routeDefaults({ keyPreparation: true, qwen: true }).writer, 'qwen')
  assert.equal(routeDefaults({ keyPreparation: true }).writer, 'excerpt')
  assert.equal(box.state().writes, 0)
})

const profiles = [
  { runtime: 'web' },
  { runtime: 'local' },
  { runtime: 'local', keyPreparation: true, localWebKeys: true },
  { runtime: 'local', keyPreparation: true, desktopProfile: 'ready' },
]
test('浏览器和桌面端 · 新用户不因服务齐全而增加整理服务或复核费用', t => {
  const box = storage(t)
  box.getItem = () => null
  for (const profile of profiles) {
    for (const [services, writer] of [
      [ready, 'deepseek'],
      [{ ...ready, gemini: false }, 'deepseek'],
      [{ deepseek: true }, 'deepseek'],
      [{ openai: true }, 'excerpt'],
      [{ gemini: true }, 'excerpt'],
      [{ qwen: true, openai: true }, 'qwen'],
      [{}, 'excerpt'],
    ]) {
      const status = { ...services, ...profile }
      assert.equal(presets(status)[0].routes.writer, writer)
      assert.equal(routeDefaults(status).writer, writer)
      for (const mode of ['voice', 'text', 'file']) {
        const route = routesFor(status, mode)
        assert.equal(route.writer, writer)
        assert.deepEqual(requestAccounts('outline', { provider: route.writer }), writer === 'deepseek' ? [writer] : [])
        const plan = liveOptions(route.writer, true)
        assert.equal(plan.reviewStructure, false)
        assert.equal(plan.reviewRelations, false)
      }
    }
  }
  assert.equal(box.state().writes, 0)
})

test('浏览器和桌面端 · 旧偏好与本场选择独立，服务失效时提示改动并保留原偏好', t => {
  const box = storage(t)
  for (const profile of profiles) {
    const status = { ...ready, ...profile, qwen: true }
    for (const writer of [group2, 'openai', 'gemini', 'deepseek', 'qwen', 'excerpt']) {
      box.getItem = () => JSON.stringify({ writer })
      assert.equal(routeDefaults(status).writer, writer)
      for (const mode of ['voice', 'text', 'file']) {
        assert.equal(routesFor(status, mode).writer, writer)
        assert.equal(routesFor(status, mode, { writer: 'excerpt' }).writer, 'excerpt')
        assert.equal(routesFor(status, mode, { writer: group2 }).writer, group2)
      }
    }
    box.getItem = () => JSON.stringify({ writer: group2 })
    const dropped = { ...status, gemini: false }
    const proposal = routesFor(dropped, 'voice')
    assert.deepEqual(launchChanges(dropped, 'voice', proposal, {}),
      [{ task: 'writer', before: group2, after: 'deepseek' }])
    assert.equal(routesFor(status, 'voice').writer, group2)
  }
  assert.equal(box.state().writes, 0)
})
