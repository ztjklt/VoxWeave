import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { installedApp, macBuildEdition, publishTrial, replaceBundle } from '../scripts/mac-distribution.mjs'

function tempHome(t) {
  const before = process.env.HOME
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'zhiyu-build-'))
  process.env.HOME = dir
  t.after(() => {
    if (before === undefined) delete process.env.HOME
    else process.env.HOME = before
    rmSync(dir, { recursive: true, force: true })
  })
  return dir
}

test('普通构建和旧分版命令更新同一个试用版，正式版需显式选择', () => {
  for (const env of [
    {},
    { ZHIYU_BUILD_EDITION: '甲' },
    { ZHIYU_BUILD_EDITION: '乙', ZHIYU_ISOLATED_TRIAL: '1' },
  ]) {
    assert.equal(macBuildEdition([], env).id, 'studio.zhiyu.canvas.trial')
  }
  assert.equal(macBuildEdition(['--release'], {}).id, 'studio.zhiyu.canvas')
  assert.throws(() => macBuildEdition(['--release'], { ZHIYU_LOCAL_EXCERPTS: '1' }), /原声节选/)
  assert.throws(() => macBuildEdition(['--release'], { ZHIYU_ISOLATED_TRIAL: '1' }), /冲突/)
  assert.throws(() => macBuildEdition(['--relese'], {}), /未知/)
})

test('更新中出现同名文件，或新包移入失败，原件均保留', (t) => {
  const dir = tempHome(t)
  const target = join(dir, 'example.app')
  const previous = join(dir, 'previous.app')
  const missing = join(dir, 'missing.app')
  mkdirSync(target)
  writeFileSync(join(target, 'keep'), 'original')
  assert.throws(() => replaceBundle(missing, target, previous, undefined), /位置已更改/)
  assert.throws(() => replaceBundle(missing, target, previous, statSync(target).ino), /ENOENT/)
  assert.deepEqual(readdirSync(dir), ['example.app'])
  assert.equal(readFileSync(join(target, 'keep'), 'utf8'), 'original')
})

const mac = { skip: process.platform !== 'darwin' }
test('试用版位置指向正式版时拒绝覆盖', mac, (t) => {
  const dir = tempHome(t)
  const daily = join(dir, 'Applications/织语.app')
  assert.equal(installedApp(false), daily)
  assert.equal(installedApp(true), join(dir, 'Applications/织语试用版.app'))
  mkdirSync(daily, { recursive: true })
  symlinkSync(daily, installedApp(true))
  assert.throws(() => publishTrial('missing'), /同名文件或链接/)
  assert.equal(realpathSync(installedApp(true)), daily)
})

test('连续打包只留一个试用版，运行中拒绝替换，退出后可以原位更新', mac, async (t) => {
  const dir = tempHome(t)
  assert.equal(installedApp(true), join(dir, 'Applications/织语试用版.app'))
  const source = join(dir, 'source.app')
  const contents = join(source, 'Contents')
  const executable = 'Contents/MacOS/Zhiyu'
  mkdirSync(join(contents, 'MacOS'), { recursive: true })
  copyFileSync('/bin/cat', join(source, executable))
  writeFileSync(
    join(contents, 'Info.plist'),
    `<?xml version="1.0" encoding="UTF-8"?>
    <plist version="1.0"><dict>
      <key>CFBundleIdentifier</key><string>studio.zhiyu.canvas.trial</string>
      <key>CFBundleExecutable</key><string>Zhiyu</string>
      <key>CFBundlePackageType</key><string>APPL</string>
    </dict></plist>`,
  )
  execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', source])
  const target = publishTrial(source)
  const first = statSync(target).ino
  const child = spawn(join(target, executable))
  const closed = once(child, 'close')
  try {
    await once(child, 'spawn')
    assert.throws(() => publishTrial(source), /请保存并退出/)
    assert.equal(statSync(target).ino, first)
  } finally {
    child.stdin.end()
    await closed
  }
  assert.equal(publishTrial(source), target)
  assert.notEqual(statSync(target).ino, first)
  assert.deepEqual(readdirSync(join(dir, 'Applications')), ['织语试用版.app'])
})
