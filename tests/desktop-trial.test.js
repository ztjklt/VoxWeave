import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { configureDesktop, desktopEdition, trialTitle } from '../desktop/edition.js'
import { menus } from '../desktop/menu.js'
import { serveDesktop } from '../desktop/service.js'
import { keychainService } from '../server/credentials.js'
import { bundleId } from '../scripts/mac-app.mjs'

function profileFixture(t, packaged = true) {
  const folder = mkdtempSync(join(tmpdir(), 'zhiyu-edition-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const paths = { appData: folder, userData: join(folder, '织语') }
  const app = {
    isPackaged: packaged,
    setName(name) {
      this.name = name
    },
    setPath(key, dir) {
      paths[key] = dir
    },
    getPath(key) {
      return paths[key]
    },
  }
  return { app, paths, folder }
}

test('The default signed build and the development entry retain the original profile and origin', (t) => {
  for (const [packaged, flag] of [
    [true, undefined],
    [true, '1'],
    [false, true],
  ]) {
    const { app, paths } = profileFixture(t, packaged)
    const initial = { ...paths }
    const stable = configureDesktop(app, { zhiyuTrial: flag })
    assert.deepEqual(paths, initial)
    assert.equal(stable.id, bundleId)
    assert.equal(stable.id, 'studio.zhiyu.canvas')
    assert.equal(app.name, '织语')
    assert.deepEqual(stable.options, { port: 48376 })
    assert.equal(stable.speechHome, join(initial.userData, 'Speech'))
    assert.equal(keychainService(stable.trial), 'Forma Canvas · API')
  }
})

test('The isolated package has a stable second profile, lock, keychain namespace and menu', (t) => {
  const { app, paths } = profileFixture(t)
  const original = paths.userData
  const trial = configureDesktop(app, { zhiyuTrial: true })
  assert.equal(trial.id, 'studio.zhiyu.canvas.trial')
  assert.notEqual(trial.id, desktopEdition(false).id)
  assert.notEqual(paths.userData, original)
  assert.equal(paths.sessionData, paths.userData)
  assert.equal(paths.userData, join(paths.appData, '织语试用版'))
  assert.equal(trial.speechHome, join(original, 'Speech'))
  assert.deepEqual(trial.options, { trialDir: paths.userData, port: 48377 })
  assert.notEqual(keychainService(trial.trial), keychainService(false))
  assert.equal(menus(() => {}, trial.name)[0].label, app.name)
  assert.deepEqual(configureDesktop(app, { zhiyuTrial: true }), trial)
})

test('The trial window titles follow the document, projection and home screen', () => {
  assert.equal(trialTitle('织语 · 投影'), '织语试用版 · 投影')
  assert.equal(trialTitle(trialTitle('织语 · 投影')), '织语试用版 · 投影')
  assert.equal(trialTitle('织语 · VoxWeave'), '织语试用版 · VoxWeave')
  assert.equal(trialTitle('湿地的变化 · 织语'), '湿地的变化 · 织语试用版')
  assert.equal(trialTitle('织语展 · 织语'), '织语展 · 织语试用版')
})

test('Two private services reject each other’s session and cannot share archived speech by request', async (t) => {
  const { folder } = profileFixture(t)
  const instances = []
  for (const id of ['one', 'two']) {
    const trialDir = join(folder, id)
    mkdirSync(join(trialDir, 'listening-v1'), { recursive: true })
    writeFileSync(join(trialDir, 'listening-v1', 'i1.json'), JSON.stringify({ id }))
    const api = await serveDesktop('public', { test: true, port: 0, trialDir })
    t.after(api.close)
    instances.push(api)
  }
  const [first, second] = instances
  assert.notEqual(first.url, second.url)
  const read = (api, token, id = 'i1') =>
    fetch(api.url + 'api/forma/listening', {
      method: 'POST',
      headers: {
        'X-Zhiyu-Session': token,
        origin: new URL(api.url).origin,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ id, part: 'rows', trialDir: join(folder, 'one') }),
    })
  assert.equal((await read(first, second.token)).status, 403)
  assert.equal((await read(second, first.token)).status, 403)
  assert.deepEqual(await (await read(first, first.token)).json(), { id: 'one' })
  assert.deepEqual(await (await read(second, second.token)).json(), { id: 'two' })
  assert.equal((await read(second, second.token, 'i2')).status, 404)
})
