import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { photoRuntime } from '../server/photoModel.js'

function rig(t) {
  const home = mkdtempSync(join(tmpdir(), 'zhiyu-check-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const desktop = join(home, 'Library/Application Support/织语/Speech')
  const development = join(home, 'checkout')
  const run = (...args) => spawnSync(process.execPath, ['scripts/setup-photo-verifier.mjs', ...args], {
    env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home, ZHIYU_SPEECH_HOME: development },
    timeout: 5000, encoding: 'utf8',
  })
  return { home, development, desktop, run }
}

test('查看安装位置不会安装或发出网络请求，试用版与开发目录分开', t => {
  const { home, desktop, development, run } = rig(t)
  const help = run('--help')
  assert.equal(help.status, 0)
  assert.ok(help.stdout.includes(photoRuntime(development).model))
  if (process.platform === 'darwin') {
    const mac = run('--mac', '--help')
    assert.equal(mac.status, 0)
    assert.ok(mac.stdout.includes(photoRuntime(desktop).model))
    assert.ok(!mac.stdout.includes(development))
  }
  assert.deepEqual(readdirSync(home), [])
})

test('安装拒绝错版本，清理临时目录，已有模型即使不完整也不会被覆盖', t => {
  const { home, development, run } = rig(t)
  const bin = join(development, '.venv', process.platform === 'win32' ? 'Scripts' : 'bin')
  mkdirSync(bin, { recursive: true })
  writeFileSync(join(bin, process.platform === 'win32' ? 'python.exe' : 'python'), '')
  writeFileSync(join(home, 'tokenizer.json'), '{}')
  const { model } = photoRuntime(development)
  const bad = run(home)
  assert.notEqual(bad.status, 0)
  assert.match(bad.stderr, /模型校验失败/u)
  assert.ok(!existsSync(model))
  assert.deepEqual(readdirSync(join(development, '.models')), [])
  mkdirSync(model)
  const target = join(model, 'tokenizer.json')
  writeFileSync(target, 'original')
  const conflict = run(home)
  assert.notEqual(conflict.status, 0)
  assert.equal(readFileSync(target, 'utf8'), 'original')
})
