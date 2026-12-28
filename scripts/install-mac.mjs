import { existsSync, lstatSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { bundleId, checkUpdate, runningPid, verifyApp } from './mac-app.mjs'
import { installedApp, releaseArchive, replaceBundle } from './mac-distribution.mjs'
const apps = join(homedir(), 'Applications')
const target = installedApp(false)
const speech = join(homedir(), 'Library/Application Support/织语/Speech')
mkdirSync(apps, { recursive: true })
const run = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8' }).trim()
const installedId = () => lstatSync(target, { throwIfNoEntry: false })?.ino
const original = installedId()
const wait = process.argv.includes('--when-closed')
async function waitForQuit(pid) {
  console.log('新版已就绪，等待织语正常退出后安装。')
  for (;;) {
    await delay(500)
    try {
      process.kill(pid, 0) // Signal 0 only checks existence. Never stop a live session.
    } catch (error) {
      if (error.code === 'ESRCH') return
      throw error
    }
  }
}
if (!existsSync(releaseArchive)) throw Error('请先运行 npm run build:mac:release 生成正式版压缩包。')
if (original !== undefined) {
  if (!lstatSync(target).isDirectory()) throw Error('正式版位置已有同名文件或链接，已保留原文件。')
  const id = run(
    '/usr/bin/plutil',
    '-extract',
    'CFBundleIdentifier',
    'raw',
    join(target, 'Contents/Info.plist'),
  )
  if (id !== bundleId) throw Error('应用目录中已存在其他同名 App，已保留原文件。')
  if (!process.argv.includes('--update'))
    throw Error('已安装。退出当前版本后可用 npm run install:mac -- --update 升级。')
  if (!wait && runningPid(target)) throw Error('请先退出织语再升级，或加 --when-closed 等待退出')
}
const tmp = mkdtempSync(join(apps, '.zhiyu-'))
const copy = join(tmp, '织语.app')
const previous = join(tmp, 'previous.app')
try {
  run('/usr/bin/ditto', '-x', '-k', releaseArchive, tmp)
  if (!lstatSync(copy).isDirectory()) throw Error('正式版压缩包中没有可安装的应用。')
  verifyApp(copy)
  if (original !== undefined) checkUpdate(target, copy)
  // An optional local speech environment stays outside the code-signed app.
  // Reuse the Mac's existing Python runtime and model cache, with no network requests.
  mkdirSync(speech, { recursive: true, mode: 0o700 })
  for (const name of ['.venv', '.models/speaker.onnx']) {
    const dest = join(speech, name)
    if (!existsSync(name) || existsSync(dest)) continue
    if (name.includes('/')) mkdirSync(join(speech, '.models'), { recursive: true })
    run('/usr/bin/ditto', name, dest)
  }
  // Stage a private copy now so another build cannot change a queued update.
  for (;;) {
    const pid = runningPid(target)
    if (pid && !wait) throw Error('请先退出织语再升级')
    if (pid) await waitForQuit(pid)
    verifyApp(copy)
    if (installedId() !== original) throw Error('等待期间安装目录已更改，已取消本次更新')
    if (original !== undefined) checkUpdate(target, copy)
    if (!runningPid(target)) break
  }
  replaceBundle(copy, target, previous, original)
  console.log('已安装', target)
} finally {
  if (!existsSync(previous)) rmSync(tmp, { recursive: true, force: true })
}
