import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  appendFileSync,
  copyFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const workspace = fileURLToPath(new URL('../', import.meta.url))
const cli = join(workspace, 'scripts/check-mac-resources.mjs')
const book = '/art/book-fair.mp3'
const wetland = '/art/wetland-story.mp3'

function fixture(t) {
  const temp = mkdtempSync(join(realpathSync(tmpdir()), '织语 资源核验-'))
  t.after(() => rmSync(temp, { recursive: true, force: true }))
  const app = join(temp, '织语.app')
  const file = (path) => join(app, 'Contents/Resources/app', path)
  function copy(path) {
    mkdirSync(dirname(file(path)), { recursive: true })
    copyFileSync(join(workspace, path), file(path))
  }
  for (const dir of ['desktop', 'server', 'src']) {
    for (const path of readdirSync(join(workspace, dir), { recursive: true })) {
      if (path !== 'railway.js' && /\.(?:[cm]?js|py|html)$/.test(path)) copy(join(dir, path))
    }
  }
  cpSync(join(workspace, 'node_modules/ws'), file('node_modules/ws'), { recursive: true })
  writeFileSync(file('package.json'), JSON.stringify({ type: 'module', main: 'desktop/main.js' }))
  mkdirSync(file('site/art'), { recursive: true })
  mkdirSync(file('site/assets'))
  for (const path of [book, wetland]) copyFileSync(join(workspace, 'public' + path), file('site' + path))
  writeFileSync(file('site/index.html'), '<script type="module" crossorigin src="/assets/app.js"></script>')
  writeFileSync(file('site/assets/app.js'), `import './book.js'; import('./wetland.js')`)
  writeFileSync(file('site/assets/book.js'), `export default {audio: '${book}'}`)
  writeFileSync(file('site/assets/wetland.js'), `export default {audio: '${wetland}'}`)
  function run(expected, flags = []) {
    // Deny writes, child processes (including security) and native keyring bindings.
    const args = ['--permission', '--allow-fs-read=' + workspace, '--allow-fs-read=' + temp]
    if (process.allowedNodeEnvironmentFlags.has('--allow-net')) args.push('--allow-net')
    const child = spawnSync(process.execPath, [...args, cli, ...flags, app], {
      cwd: temp,
      timeout: 15000,
      encoding: 'utf8',
      env: { HOME: temp },
    })
    assert.ifError(child.error)
    const log = child.stdout + child.stderr
    assert.equal(child.status, expected, log)
    assert.doesNotMatch(log, /[a-f0-9]{64}|X-Zhiyu-Session|SECRET_SENTINEL/i)
    return log
  }
  return { file, run }
}

test('a package with production identifiers cannot pass the isolated trial check', (t) => {
  const { run } = fixture(t)
  const log = run(1, ['--trial'])
  assert.match(log, /独立试用版清单/)
  assert.match(log, /跳过 Range/)
})

test('two linked audio chunks match public bytes and both private range requests finish', (t) => {
  const { run } = fixture(t)
  const log = run(0)
  for (const path of [book, wetland]) {
    assert.ok(log.includes('引用 ' + path))
    assert.ok(log.includes(path + ' Range 206 audio/mpeg 1 字节'))
  }
})

test('report all missing and stale runtime files without loading unverified code', (t) => {
  const { file, run } = fixture(t)
  const missing = [
    'desktop/preload.cjs',
    'server/mapViewer.html',
    'src/fieldWires.js',
    'src/engine/transcript.js',
    'src/engine/readingGuard.js',
    'src/engine/documentWords.js',
    'node_modules/ws/wrapper.mjs',
    'site' + wetland,
  ]
  const stale = ['server/local_asr.py', 'server/speech.js', 'src/visuals.js', 'desktop/service.js']
  for (const path of missing) unlinkSync(file(path))
  for (const path of stale) appendFileSync(file(path), '\nconsole.log("SECRET_SENTINEL")')
  const log = run(1)
  for (const path of missing) assert.ok(log.includes('缺失或不是普通文件 ' + path), log)
  for (const path of stale) assert.ok(log.includes('内容不一致 ' + path), log)
  assert.match(log, /跳过 Range/)
})

test('ignore orphan chunks and comments, detect equal-size corruption beyond and at byte zero', (t) => {
  const { file, run } = fixture(t)
  copyFileSync(file('site/assets/wetland.js'), file('site/assets/orphan.js'))
  writeFileSync(file('site/assets/wetland.js'), `// "${wetland}"`)
  for (const path of [book, wetland]) {
    const audio = readFileSync(file('site' + path))
    audio[path === book ? audio.length - 1 : 0] ^= 1
    writeFileSync(file('site' + path), audio)
  }
  const log = run(1)
  assert.ok(log.includes('前端未引用 ' + wetland))
  for (const path of [book, wetland]) assert.ok(log.includes('与 public 内容不一致 site' + path))
  assert.ok(log.includes(book + ' Range 206'))
  assert.ok(log.includes(wetland + ' Range 不符（首字节）'))
})

test('a link to workspace audio cannot mask a missing packaged file', (t) => {
  const { file, run } = fixture(t)
  unlinkSync(file('site' + book))
  symlinkSync(join(workspace, 'public' + book), file('site' + book))
  const log = run(1)
  assert.ok(log.includes('缺失或不是普通文件 site' + book))
  assert.ok(!log.includes(book + ' Range'))
  assert.ok(log.includes(wetland + ' Range 206'))
})
