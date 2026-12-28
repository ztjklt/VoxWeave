import { lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs'
import { get } from 'node:http'
import { registerHooks } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parsers as js } from 'prettier/plugins/babel'
import { parsers as html } from 'prettier/plugins/html'
import { execFileSync } from 'node:child_process'
import { desktopEdition } from '../desktop/edition.js'
import { verifyApp } from './mac-app.mjs'
import { trialClips } from './lecture-replay/trial-examples.mjs'

const workspace = fileURLToPath(new URL('../', import.meta.url))
const tracks = ['book-fair.mp3', 'wetland-story.mp3']
const usage = '用法：node scripts/check-mac-resources.mjs [--trial [--original]] ~/Applications/织语试用版.app'

// Do not follow links into a different build, the workspace or a user's files.
function regular(root, path) {
  let file = root,
    info
  for (const part of path.split('/')) {
    if (!part || part === '.' || part === '..') throw Error()
    file = join(file, part)
    info = lstatSync(file)
    if (info.isSymbolicLink()) throw Error()
  }
  if (!info.isFile()) throw Error()
  return file
}

// Parse without executing the application entry point or any browser code.
function inspect(code, onString = () => {}) {
  const imports = new Set()
  function visit(node) {
    if (!node?.type) return
    if (node.type === 'StringLiteral') onString(node.value)
    if (node.type === 'TemplateLiteral' && !node.expressions.length) onString(node.quasis[0].value.cooked)
    if (node.source?.type === 'StringLiteral' && /^(Import|Export)/.test(node.type))
      imports.add(node.source.value)
    if (
      node.type === 'CallExpression' &&
      node.callee.name === 'require' &&
      node.arguments[0]?.type === 'StringLiteral'
    )
      imports.add(node.arguments[0].value)
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach(visit)
      else if (child?.type) visit(child)
    }
  }
  visit(js.babel.parse(code).program)
  return imports
}

function files(dir, pattern) {
  return readdirSync(join(workspace, dir), { recursive: true })
    .filter((file) => pattern.test(file))
    .map((file) => join(dir, file))
}

// Derive the required files independently of build-mac.mjs's copy lists.
function runtimeFiles() {
  const required = new Set([
    ...files('desktop', /\.[cm]?js$/),
    ...files('server', /\.(?:[cm]?js|html|py)$/),
    'desktop/main.js',
    'desktop/preload.cjs',
    'desktop/service.js',
    'server/local_asr.py',
  ])
  required.delete('server/railway.js') // Cloud-only entry point.
  for (const file of required) {
    if (!/\.[cm]?js$/.test(file)) continue
    for (const spec of inspect(readFileSync(regular(workspace, file), 'utf8'))) {
      if (!spec.startsWith('.')) continue
      // mapRoom.js serves this browser import from src at /fieldWires.js.
      const path =
        file === 'server/mapViewer.js' && spec === './fieldWires.js'
          ? 'src/fieldWires.js'
          : join(dirname(file), spec)
      required.add(path)
    }
  }
  return required
}

function frontend(root, fail) {
  const pending = new Set()
  const refs = new Map()
  function add(spec, base) {
    const url = new URL(spec, 'http://127.0.0.1/' + base)
    if (/^(?:\w+:|\/\/)/.test(spec) || !/^\/assets\/[\w-]+\.js$/.test(url.pathname))
      return fail('前端脚本路径不符合桌面服务规则')
    pending.add(url.pathname.slice(1))
  }
  function scripts(node) {
    if (node.name === 'script') {
      const { src, type } = Object.fromEntries(node.attrs.map((attr) => [attr.name, attr.value]))
      if (src && (!type || type === 'module' || type === 'text/javascript')) add(src, '')
    }
    if (node.name !== 'template') node.children?.forEach(scripts)
  }
  scripts(html.html.parse(readFileSync(regular(root, 'site/index.html'), 'utf8')))
  // Ignore old orphan chunks, source maps, HTML comments and JS comments.
  for (const path of pending) {
    const code = readFileSync(regular(root, 'site/' + path), 'utf8')
    const imports = inspect(code, (value) => {
      if (value?.startsWith('/art/') && value.endsWith('.mp3')) refs.set(value, path)
    })
    for (const spec of imports) add(spec, path)
  }
  return refs
}

// Use a direct numeric loopback address. No redirects, proxy, cookies or API requests.
function firstByte(port, token, path) {
  return new Promise((resolve, reject) => {
    const request = get(
      {
        hostname: '127.0.0.1',
        port,
        path,
        agent: false,
        signal: AbortSignal.timeout(5000),
        headers: { 'X-Zhiyu-Session': token, Range: 'bytes=0-0' },
      },
      (response) => {
        const chunks = []
        response.on('data', (chunk) => chunks.push(chunk))
        response.on('error', reject)
        response.on('end', () =>
          resolve({
            status: response.statusCode,
            headers: response.headers,
            body: Buffer.concat(chunks),
          }),
        )
      },
    )
    request.on('error', reject)
  })
}

async function probe(root, allowed, sources, fail) {
  // Even inside release/, Node must never fall back to a workspace dependency.
  const hook = registerHooks({
    resolve(spec, context, next) {
      const result = next(spec, context)
      if (!result.url.startsWith('node:') && !allowed.has(result.url)) throw Error()
      return result
    },
  })
  let service
  try {
    const { serveDesktop } = await import(pathToFileURL(join(root, 'desktop/service.js')).href)
    service = await serveDesktop(join(root, 'site'), { test: true, port: 0 })
    const { port, hostname, protocol } = new URL(service.url)
    if (protocol !== 'http:' || hostname !== '127.0.0.1' || !Number(port) || !service.token) throw Error()
    for (const [path, source] of sources) {
      try {
        const { status, headers, body } = await firstByte(port, service.token, path)
        const issues = []
        if (status !== 206) issues.push('HTTP ' + status)
        if (headers['content-type'] !== 'audio/mpeg') issues.push('Content-Type')
        if (headers['content-range'] !== 'bytes 0-0/' + source.length) issues.push('Content-Range')
        if (headers['content-length'] !== '1') issues.push('Content-Length')
        if (body.length !== 1) issues.push('收到 ' + body.length + ' 字节')
        else if (body[0] !== source[0]) issues.push('首字节')
        if (issues.length) fail(path + ' Range 不符（' + issues.join('、') + '）')
        else console.log('✓', path, 'Range 206 audio/mpeg 1 字节，首字节一致')
      } catch {
        fail(path + ' Range 请求失败或超时')
      }
    }
  } finally {
    try {
      await service?.close()
    } finally {
      hook.deregister()
    }
  }
}

function checkTrial(app, pkg) {
  const edition = desktopEdition(true)
  if (pkg.zhiyuTrial !== true || pkg.productName !== edition.name || pkg.name !== 'zhiyu-trial')
    throw Error('manifest')
  const value = (key) =>
    execFileSync('/usr/bin/plutil', ['-extract', key, 'raw', join(app, 'Contents/Info.plist')], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim()
  if (
    value('CFBundleIdentifier') !== edition.id ||
    value('CFBundleDisplayName') !== edition.name ||
    value('CFBundleName') !== edition.name ||
    value('CFBundleShortVersionString') !== pkg.version ||
    value('CFBundleExecutable') !== 'Zhiyu'
  )
    throw Error('plist')
  verifyApp(app, true)
  console.log('✓ 独立试用版清单、Info.plist、严格验签', edition.id, pkg.version)
}

async function check(bundle, trial) {
  const app = realpathSync(resolve(bundle))
  const root = join(app, 'Contents/Resources/app')
  if (realpathSync(root) !== root || !lstatSync(root).isDirectory()) throw Error()
  const errors = []
  const fail = (message) => errors.push(message)
  const required = runtimeFiles()
  const allowed = new Set()
  const ws = files('node_modules/ws', /(?:\.[cm]?js|^package\.json)$/)
  for (const file of [...required, ...ws]) {
    const source = readFileSync(regular(workspace, file))
    try {
      const target = regular(root, file)
      if (!readFileSync(target).equals(source)) fail('内容不一致 ' + file)
      else if (/\.[cm]?js$/.test(file)) allowed.add(pathToFileURL(target).href)
    } catch {
      fail('缺失或不是普通文件 ' + file)
    }
  }
  try {
    const pkg = JSON.parse(readFileSync(regular(root, 'package.json'), 'utf8'))
    if (pkg.type !== 'module' || pkg.main !== 'desktop/main.js') throw Error()
    if (trial) {
      try {
        checkTrial(app, pkg)
      } catch {
        fail('独立试用版清单、Info.plist 或签名检查失败')
      }
    }
  } catch {
    fail('package.json 缺失或桌面入口错误')
  }
  const codeVerified = !errors.length
  console.log(
    '已比对',
    ...['desktop', 'server', 'src'].map(
      (dir) => dir + ' ' + [...required].filter((file) => file.startsWith(dir + '/')).length,
    ),
    '及包内 ws',
  )
  let refs
  try {
    refs = frontend(root, fail)
  } catch {
    fail('site/index.html 或其引用的脚本缺失、不可读或解析失败')
  }
  const sources = new Map()
  for (const name of tracks) {
    const path = '/art/' + name
    if (refs?.has(path)) console.log('✓', 'site/' + refs.get(path), '引用', path)
    else fail('前端未引用 ' + path)
    let source
    try {
      source = readFileSync(regular(workspace, 'public' + path))
      if (!source.length) throw Error()
    } catch {
      fail('公源缺失或为空 public' + path)
      continue
    }
    try {
      const audio = readFileSync(regular(root, 'site' + path))
      sources.set(path, source)
      if (!audio.equals(source)) fail('与 public 内容不一致 site' + path)
      else console.log('✓', 'site' + path, audio.length, '字节，与 public 一致')
    } catch {
      fail('缺失或不是普通文件 site' + path)
    }
  }
  if (original && codeVerified) {
    try {
      const page = readFileSync(regular(root, 'site/index.html'), 'utf8')
      const payload = page.match(/<script id="local-rehearsals" type="application\/json">([^<]+)<\/script>/)
      const clips = trialClips()
      if (!payload || JSON.stringify(JSON.parse(payload[1])) !== JSON.stringify(clips)) throw Error()
      for (const { kind, duration, timeline, maps } of clips) {
        const path = '/art/local-' + kind + '.mp3'
        if (!refs?.has(path)) throw Error()
        const file = regular(root, 'site' + path)
        const meta = JSON.parse(
          execFileSync('ffprobe', [
            '-v',
            'error',
            '-show_entries',
            'stream=codec_name,duration',
            '-of',
            'json',
            file,
          ]),
        )
        const [stream] = meta.streams
        if (
          meta.streams.length !== 1 ||
          stream.codec_name !== 'mp3' ||
          !(Math.abs(stream.duration * 1000 - duration) < 80)
        )
          throw Error()
        sources.set(path, readFileSync(file))
        console.log('✓', path, duration / 1000, '秒，听写事件', timeline.length, '画布版本', maps.length)
      }
    } catch {
      fail('原声片段与本机听写、公开画布、音频引用或时长不一致')
    }
  }
  if (!codeVerified || !sources.size) console.log('跳过 Range，运行文件未通过核验或没有可用的音频')
  else {
    try {
      await probe(root, allowed, sources, fail)
    } catch (error) {
      const portError = ['EPERM', 'EACCES', 'EADDRINUSE'].includes(error.code)
      fail(
        portError ? '无法监听 127.0.0.1（' + error.code + '）' : '包内桌面测试服务异常，请检查包内运行依赖',
      )
    }
  }
  for (const error of errors) console.error('✗', error)
  if (errors.length) process.exitCode = 1
  else console.log('织语 Mac 包体资源核验通过')
}

const args = process.argv.slice(2)
const trial = args[0] === '--trial'
if (trial) args.shift()
const original = trial && args[0] === '--original'
if (original) args.shift()
if (args.length !== 1 || !/\.app\/?$/.test(args[0])) {
  console.log(usage)
  if (args.length !== 1 || !['-h', '--help'].includes(args[0])) process.exitCode = 2
} else {
  try {
    await check(args[0], trial)
  } catch {
    console.error('无法核验，请检查 .app/Contents/Resources/app 路径和工作区运行文件')
    process.exitCode = 1
  }
}
