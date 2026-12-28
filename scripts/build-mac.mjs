import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { signApp, signingIdentity } from './mac-app.mjs'
import { macBuildEdition, packageRelease, publishTrial } from './mac-distribution.mjs'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  rmSync,
  cpSync,
  mkdtempSync,
} from 'node:fs'

if (process.platform !== 'darwin' || process.arch !== 'arm64') throw Error('请在 Apple 芯片 Mac 上构建')
const product = macBuildEdition(process.argv.slice(2), process.env)
const examples = process.env.ZHIYU_LOCAL_EXCERPTS === '1'
const identity = signingIdentity()
if (!identity) console.warn('未找到 Apple Development 证书，仅使用临时签名。更新后可能需要重新授权钥匙串。')
const version = '44.2.0'
const archive = 'electron-v' + version + '-darwin-arm64.zip'
const expected = 'f906dff5d054b1b92e5711781b13cc206fd7139ce66467503b9d0a3e6fbc9b02'
const cache = join(homedir(), 'Library/Caches/electron', archive)
const zip = existsSync(cache) ? cache : join('release', archive)
const run = (command, ...args) => execFileSync(command, args, { stdio: ['ignore', 'pipe', 'pipe'] })
if (!existsSync(zip))
  run(
    '/usr/bin/curl',
    '-fsSL',
    '--retry',
    '2',
    '-o',
    zip,
    'https://github.com/electron/electron/releases/download/v' + version + '/' + archive,
  )
if (createHash('sha256').update(readFileSync(zip)).digest('hex') !== expected)
  throw Error('Electron SHA256 校验失败')
const staging = mkdtempSync('release/.package-')
const bundle = join(staging, 'Electron.app')
const content = join(bundle, 'Contents')
const resources = join(content, 'Resources')
const root = join(resources, 'app')
const plist = join(content, 'Info.plist')
const { version: appVersion } = JSON.parse(readFileSync('package.json'))
try {
  run('/usr/bin/ditto', '-x', '-k', zip, staging)
  mkdirSync(root, { recursive: true })
  rmSync(join(resources, 'default_app.asar'))
  rmSync(join(resources, 'electron.icns'))
  cpSync('release/Zhiyu.icns', join(resources, 'Zhiyu.icns'))
  renameSync(join(content, 'MacOS/Electron'), join(content, 'MacOS/Zhiyu'))
  for (const [key, value] of Object.entries({
    CFBundleName: product.name,
    CFBundleDisplayName: product.name,
    CFBundleExecutable: 'Zhiyu',
    CFBundleIconFile: 'Zhiyu.icns',
    CFBundleIdentifier: product.id,
    CFBundleShortVersionString: appVersion,
    CFBundleVersion: appVersion,
    LSApplicationCategoryType: 'public.app-category.productivity',
    NSMicrophoneUsageDescription: '点击开始收音后，织语会使用麦克风生成实时转写和演讲画布。',
    NSLocalNetworkUsageDescription:
      '开启观众浏览或手机遥控后，同一局域网内的观众可查看公开画布，已配对的遥控器可切换话题。',
  }))
    run('/usr/bin/plutil', '-replace', key, '-string', value, plist)
  for (const key of [
    'ElectronAsarIntegrity',
    'NSCameraUsageDescription',
    'NSAudioCaptureUsageDescription',
    'NSBluetoothAlwaysUsageDescription',
    'NSBluetoothPeripheralUsageDescription',
  ])
    run('/usr/bin/plutil', '-remove', key, plist)
  writeFileSync(
    join(root, 'package.json'),
    JSON.stringify({
      name: product.trial ? 'zhiyu-trial' : 'zhiyu',
      productName: product.name,
      ...(product.trial && { zhiyuTrial: true }),
      version: appVersion,
      type: 'module',
      main: 'desktop/main.js',
    }),
  )
  // Only runtime dependencies and production assets can enter the app bundle.
  const include = (path) => cpSync(path, join(root, path), { recursive: true })
  for (const name of ['main.js', 'menu.js', 'service.js', 'preload.cjs', 'edition.js'])
    include('desktop/' + name)
  for (const name of [
    'ai',
    'modelGroup',
    'motion/feelings',
    'motion/pictureNames',
    'fieldWires',
    'assetVectors',
    'sceneEvidence',
    'statementChecks',
    'artDirection',
    'model',
    'visuals',
    'visualSystem',
    'terms',
    'live',
    'spokenExcerpt',
    'series',
    'overview',
    'speechRelations',
    'meetingGraph',
    'engine/proposals',
    'engine/evidence',
    'engine/enrichment',
    'engine/dictated',
    'engine/surveyNotes',
    'engine/clauseCoverage',
    'engine/publicTerms',
  ])
    include('src/' + name + '.js')
  for (const name of [
    'archive',
    'architecture',
    'relationReview',
    'backend',
    'visualStrategy',
    'credentials',
    'funAsr',
    'fieldProposals',
    'fieldDraft',
    'shortClauses',
    'mapRoom',
    'mapProtocol',
    'mapViewer',
    'formulaReview',
    'enrichment',
    'secondPass',
    'illustration',
    'listening',
    'local',
    'minutes',
    'providers',
    'remote',
    'speech',
    'usage',
    'topicEvents',
  ])
    include('server/' + name + '.js')
  include('server/phone.html')
  include('server/mapViewer.html')
  include('server/contribute.html')
  include('server/local_asr.py')
  for (const name of ['ws', '@napi-rs/keyring', '@napi-rs/keyring-darwin-arm64'])
    include('node_modules/' + name)
  cpSync('release/site', join(root, 'site'), { recursive: true })
  if (examples) {
    const { embedTrialClips } = await import('./lecture-replay/trial-examples.mjs')
    embedTrialClips(join(root, 'site'))
  }
  mkdirSync(join(root, 'notices'))
  for (const name of ['LICENSE', 'LICENSES.chromium.html'])
    cpSync(join(staging, name), join(root, 'notices', name))
  for (const name of [
    'react',
    'react-dom',
    'html-to-image',
    'qrcode',
    'lucide-react',
    'scheduler',
    'katex',
    'decimal.js',
  ]) {
    const license = ['LICENSE', 'LICENSE.txt', 'LICENSE.md', 'LICENCE.md']
      .map((file) => 'node_modules/' + name + '/' + file)
      .find(existsSync)
    if (license) cpSync(license, join(root, 'notices', name + '.txt'))
  }
  cpSync('src/fonts/OFL.txt', join(root, 'notices/handwriting-OFL.txt'))
  signApp(bundle, identity, product.trial)
  const target = product.trial ? publishTrial(bundle) : packageRelease(bundle, staging)
  console.log('已构建并验证签名', identity ? 'Apple Development' : '临时签名', target)
} finally {
  rmSync(staging, { recursive: true, force: true })
}
