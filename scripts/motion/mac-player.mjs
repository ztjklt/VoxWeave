import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runningPid, signingIdentity, verifyApp } from '../mac-app.mjs'
import { installedApp } from '../mac-distribution.mjs'

// Only the runtime is shared. The recording code never enters either installed application.
export async function withPlayer({ id, name, background }, prepare, use) {
  const trial = existsSync(installedApp(true))
  const donor = installedApp(trial)
  verifyApp(donor, trial)
  const source = join(donor, 'Contents')
  const parent = realpathSync(tmpdir())
  const prefix = id + '-'
  const filename = name + '.app'
  if (use) {
    for (const entry of readdirSync(parent)) {
      if (entry.startsWith(prefix) && runningPid(join(parent, entry, filename)))
        throw Error('隔离录制已在运行')
    }
  }
  const tmp = mkdtempSync(join(parent, prefix))
  try {
    const bundle = join(tmp, filename)
    const contents = join(bundle, 'Contents')
    const target = join(contents, 'Resources/app')
    mkdirSync(target, { recursive: true })
    const locales = readdirSync(join(source, 'Resources'))
      .filter((s) => s.endsWith('.lproj'))
      .map((s) => 'Resources/' + s)
    for (const part of ['Frameworks', 'Info.plist', 'MacOS', 'Resources/Zhiyu.icns', ...locales])
      execFileSync('/usr/bin/ditto', [join(source, part), join(contents, part)])
    const plist = join(contents, 'Info.plist')
    for (const [key, value] of Object.entries({
      CFBundleIdentifier: id,
      CFBundleName: name,
      CFBundleDisplayName: name,
    }))
      execFileSync('/usr/bin/plutil', ['-replace', key, '-string', value, plist])
    if (background) execFileSync('/usr/bin/plutil', ['-replace', 'LSUIElement', '-bool', 'YES', plist])
    await prepare(target)
    execFileSync('/usr/bin/codesign', [
      '--force',
      '--sign',
      signingIdentity() || '-',
      '--timestamp=none',
      bundle,
    ])
    execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', bundle])
    if (use) await use(join(contents, 'MacOS/Zhiyu'))
    else console.log(name + '已构建并验证，临时应用将在退出时清理。')
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

export function runLocalPlayer(executable) {
  execFileSync(executable, [], { stdio: 'inherit' })
}
