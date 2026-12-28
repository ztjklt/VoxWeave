import { execFileSync } from 'node:child_process'
import { lstatSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { desktopEdition } from '../desktop/edition.js'
import { checkUpdate, runningPid, verifyApp } from './mac-app.mjs'

export const releaseArchive = join('release', '织语.zip')
export const installedApp = (trial) => join(homedir(), 'Applications', desktopEdition(trial).name + '.app')

// Publishing a regular build always replaces the same local trial. Recording
// directory names (including legacy ZHIYU_BUILD_EDITION) never name an app.
export function macBuildEdition(args, env) {
  if (args.length && (args.length !== 1 || args[0] !== '--release')) throw Error('未知的 Mac 构建参数')
  const trial = !args.includes('--release')
  if (!trial && env.ZHIYU_ISOLATED_TRIAL === '1') throw Error('试用版选项与正式版构建冲突')
  if (!trial && env.ZHIYU_LOCAL_EXCERPTS === '1') throw Error('原声节选仅可用于独立的本机试用包')
  return desktopEdition(trial)
}

const info = (path) => lstatSync(path, { throwIfNoEntry: false })

// Keep the previous bundle until the new one is in place. A failed rollback
// must leave the recovery copy intact, even if the destination was recreated.
export function replaceBundle(copy, target, previous, original) {
  if (info(previous) || info(target)?.ino !== original) throw Error('应用位置已更改，已取消更新。')
  if (original !== undefined) renameSync(target, previous)
  try {
    renameSync(copy, target)
  } catch (error) {
    if (info(previous) && !info(target)) renameSync(previous, target)
    throw error
  }
  if (info(previous)) rmSync(previous, { recursive: true })
}

export function publishTrial(bundle) {
  const target = installedApp(true)
  const apps = dirname(target)
  mkdirSync(apps, { recursive: true })
  const original = info(target)
  if (original) {
    if (!original.isDirectory()) throw Error('试用版位置已有同名文件或链接，已保留原文件。')
    verifyApp(target, true)
    checkUpdate(target, bundle)
  }
  // Stage on the destination volume, including when the project is on an external disk.
  const tmp = mkdtempSync(join(apps, '.zhiyu-trial-'))
  const copy = join(tmp, '织语试用版.app')
  const previous = join(tmp, 'previous.app')
  try {
    execFileSync('/usr/bin/ditto', [bundle, copy])
    verifyApp(copy, true)
    if (runningPid(target)) throw Error('请保存并退出织语试用版后重新打包，已保留原版。')
    replaceBundle(copy, target, previous, original?.ino)
    return target
  } finally {
    if (!info(previous)) rmSync(tmp, { recursive: true, force: true })
  }
}

export function packageRelease(bundle, staging) {
  const app = join(staging, '织语.app')
  const archive = join(staging, '织语.zip')
  renameSync(bundle, app)
  execFileSync('/usr/bin/ditto', ['-c', '-k', '--keepParent', '--sequesterRsrc', app, archive])
  renameSync(archive, releaseArchive)
  return releaseArchive
}
