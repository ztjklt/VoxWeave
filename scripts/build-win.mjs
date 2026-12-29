import { desktopFiles } from './desktop-files.mjs'
import { execFileSync } from 'node:child_process'
import { homedir, platform, arch } from 'node:os'
import { join, dirname } from 'node:path'
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  rmSync,
  cpSync,
  mkdtempSync,
  createWriteStream,
  readdirSync,
  statSync,
} from 'node:fs'
import { pipeline } from 'node:stream/promises'

if (platform() !== 'win32' || arch() !== 'x64') throw Error('请在 64 位 Windows 上构建')
const version = '44.2.0'
const archive = `electron-v${version}-win32-x64.zip`
const expected = '4021363e3090d67a144ebedb90765cf193b0e61f300c519c83f0174502a481da'
const sources = [
  `https://npmmirror.com/mirrors/electron/${version}/${archive}`,
  `https://github.com/electron/electron/releases/download/v${version}/${archive}`,
]
const cacheDir = join(homedir(), 'AppData', 'Local', 'electron')
const cache = join(cacheDir, archive)
mkdirSync(cacheDir, { recursive: true })

async function download(url, dest) {
  const response = await fetch(url)
  if (!response.ok) throw Error('HTTP ' + response.status)
  await pipeline(response.body, createWriteStream(dest))
}
if (!existsSync(cache)) {
  let ok = false
  for (const url of sources) {
    try {
      console.log('下载 Electron:', url)
      await download(url, cache)
      ok = true
      break
    } catch (error) {
      console.warn('下载失败，尝试下一个源:', error.message.split('\n')[0])
      rmSync(cache, { force: true })
    }
  }
  if (!ok) throw Error('Electron 下载失败，请检查网络')
}
if (createHash('sha256').update(readFileSync(cache)).digest('hex') !== expected)
  throw Error('Electron SHA256 校验失败')

const staging = mkdtempSync('release/.winpkg-')
const appDir = join(staging, 'resources', 'app')
const edition = process.env.ZHIYU_BUILD_EDITION
if (edition && !/^[\p{Script=Han}a-zA-Z0-9_-]{1,32}$/u.test(edition)) throw Error('无效版本目录')
if (edition) mkdirSync(join('release', edition), { recursive: true })
const target = join('release', edition || '', '织语-win32-x64')
try {
  // Windows ships a bsdtar at System32 that handles .zip; a GNU tar on PATH
  // may not, so prefer the absolute system path when present.
  const bsdTar = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')
  const tar = existsSync(bsdTar) ? bsdTar : 'tar'
  console.log('解压 Electron…')
  execFileSync(tar, ['-xf', cache, '-C', staging], { stdio: 'inherit', windowsHide: true })
  const electronExe = join(staging, 'electron.exe')
  if (!existsSync(electronExe)) throw Error('Electron 解压结构异常：缺少 electron.exe')
  mkdirSync(appDir, { recursive: true })
  rmSync(join(staging, 'resources', 'default_app.asar'), { force: true })
  const { version: appVersion } = JSON.parse(readFileSync('package.json'))
  writeFileSync(
    join(appDir, 'package.json'),
    JSON.stringify({ name: 'zhiyu', productName: '织语', version: appVersion, type: 'module', main: 'desktop/main.js' }),
  )
  // cpSync on a directory can crash this Node build under Git Bash; do a
  // deterministic manual recursive copy instead.
  const copyTree = (from, to) => {
    mkdirSync(to, { recursive: true })
    for (const entry of readdirSync(from, { withFileTypes: true })) {
      const src = join(from, entry.name)
      const dst = join(to, entry.name)
      if (entry.isDirectory()) copyTree(src, dst)
      else cpSync(src, dst)
    }
  }
  const include = (path) => {
    const src = path
    const dst = join(appDir, path)
    if (statSync(src).isDirectory()) copyTree(src, dst)
    else {
      mkdirSync(dirname(dst), { recursive: true })
      cpSync(src, dst)
    }
  }
  for (const file of desktopFiles) include(file)
  const native = ['ws', '@napi-rs/keyring']
  const winKeyring = 'node_modules/@napi-rs/keyring-win32-x64-msvc'
  if (existsSync(winKeyring)) native.push('@napi-rs/keyring-win32-x64-msvc')
  else console.warn('缺少 @napi-rs/keyring-win32-x64-msvc，密钥保存将不可用')
  for (const name of native) include('node_modules/' + name)
  copyTree('release/site', join(appDir, 'site'))
  mkdirSync(join(appDir, 'notices'))
  for (const name of ['LICENSE', 'LICENSES.chromium.html'])
    if (existsSync(join(staging, name))) cpSync(join(staging, name), join(appDir, 'notices', name))
  for (const name of ['react', 'react-dom', 'html-to-image', 'qrcode', 'lucide-react', 'scheduler', 'katex', 'decimal.js', '@xmldom/xmldom', 'fflate', 'opencc-js', 'pdfjs-dist', 'tesseract.js-core']) {
    const license = ['LICENSE', 'LICENSE.txt', 'LICENSE.md', 'LICENCE.md']
      .map((file) => 'node_modules/' + name + '/' + file)
      .find(existsSync)
    if (license) cpSync(license, join(appDir, 'notices', name.replaceAll('/', '-') + '.txt'))
  }
  cpSync('node_modules/opencc-js/THIRD_PARTY_LICENSES.md', join(appDir, 'notices/opencc-data.md'))
  cpSync('node_modules/@tesseract.js-data/chi_sim/package.json', join(appDir, 'notices/chi_sim.json'))
  if (existsSync('src/fonts/OFL.txt')) cpSync('src/fonts/OFL.txt', join(appDir, 'notices/handwriting-OFL.txt'))
  // Rename the executable. Icon patching is optional and skipped when rcedit is absent.
  renameSync(electronExe, join(staging, '织语.exe'))
  let iconPatched = false
  if (existsSync('release/Zhiyu.ico')) {
    for (const candidate of [
      'node_modules/@electron/rcedit/lib/rcedit.js',
      'node_modules/rcedit/bin/rcedit.js',
    ]) {
      if (!existsSync(candidate)) continue
      try {
        execFileSync(process.execPath, [candidate, join(staging, '织语.exe'), '--set-icon', 'release/Zhiyu.ico'], {
          windowsHide: true,
        })
        iconPatched = true
        break
      } catch {
        /* keep default icon */
      }
    }
  }
  if (!iconPatched) console.warn('未写入 exe 图标（缺少 rcedit），使用默认 Electron 图标')
  rmSync(target, { recursive: true, force: true })
  renameSync(staging, target)
  console.log('已构建', target)
} finally {
  rmSync(staging, { recursive: true, force: true })
}
