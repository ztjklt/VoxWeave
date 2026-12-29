import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { syntheticMobile } from './fixtures/privacy.js'

const script = fileURLToPath(new URL('../scripts/check-staged.mjs', import.meta.url))
function sandbox(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'voxweave-index-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const env = { ...process.env }
  // Nested Git tests must never stage files in the outer repository.
  for (const key of Object.keys(env)) if (key.startsWith('GIT_')) delete env[key]
  env.GIT_CONFIG_NOSYSTEM = '1'
  env.GIT_CONFIG_GLOBAL = process.platform === 'win32' ? 'NUL' : '/dev/null'
  const git = (...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' })
  const write = (file, data) => writeFileSync(join(cwd, file), data)
  const check = () => spawnSync(process.execPath, [script], { cwd, env, encoding: 'utf8' })
  git('init', '-q')
  for (const file of ['.gitignore', '.env.example'])
    copyFileSync(new URL('../' + file, import.meta.url), join(cwd, file))
  git('add', '--', '.gitignore', '.env.example')
  return { git, write, check }
}

test('本机凭据、原始资料和生成文件默认忽略，公开样例、测试和源码可提交', (t) => {
  const { git, check } = sandbox(t)
  const local = [
    '.env',
    '.env.local',
    'nested/.env.test',
    'private/token.json',
    'credentials.json',
    'client.pem',
    'release/product.dmg',
    'data/学生名单.xlsx',
    'raw.csv',
    'events.ndjson',
    'camera.MOV',
    '交互日志.md',
    'notes/interaction-log-exclusions',
    ['test.noindex', 'sample.txt'].join('/'),
    'tmp/trace.ndjson',
    'logs/notes.md',
    'output/capture.json',
    'output/临时说明.md',
    'output/sub/report.md',
    'previews/多核心画布/私有说明.md',
    'previews/多核心画布/录屏/extra.html',
    'previews/raw.html',
    'recordings/a.mp3',
    '-.wav',
    'public/art/another.mp3',
    'debug.log',
    'app.exe',
    'test.zip',
    '.claude/settings.local.json',
  ]
  const share = [
    '.env.example',
    'public/art/interview.mp3',
    'src/interview.json',
    'server/credentials.js',
    'output/织语视觉引擎功能与优化方向.md',
    'previews/多核心画布/复盘说明.md',
    'CLAUDE.md',
    'PROJECT_FACTS.md',
    'tests/fixtures/speech/interview-v1.json',
    'tests/fixtures/engine/turns.ndjson',
  ]
  const ignored = git('-c', 'core.quotePath=false', 'check-ignore', '--no-index', '--', ...local, ...share)
  assert.deepEqual(ignored.trimEnd().split('\n').sort(), local.sort())
  assert.equal(check().status, 0)
})

test('读取实际暂存版本，拒绝强制加入的本机文件和大文件，不回显匹配内容', (t) => {
  const { git, write, check } = sandbox(t)
  const key = ['sk', 'x'.repeat(30)].join('-')
  const fakeId = ['110000', '19900101', '001X'].join('')
  write('a.txt', key)
  write('staff-' + syntheticMobile + '.txt', 'innocent contents')
  write('notes.txt', ['ACCESS_TOKEN', 'not-a-real-credential'].join('='))
  git('add', '--', 'staff-' + syntheticMobile + '.txt', 'notes.txt')
  write('b.txt', syntheticMobile)
  write('c.txt', fakeId)
  write('d.txt', '学号 ' + '2'.repeat(9))
  write('.env.example', 'OPENAI_API_KEY=' + 'abc')
  write('local.wav', 'no audio')
  write('large.bin', Buffer.alloc(10 * 1024 * 1024))
  git('add', '-f', '--', 'a.txt', 'b.txt', 'c.txt', 'd.txt', '.env.example', 'local.wav', 'large.bin')
  write('a.txt', 'clean working copy')
  write('.gitignore', '')
  const result = check()
  assert.equal(result.status, 1)
  for (const issue of [
    '配置凭据',
    '文件名',
    '令牌',
    '手机号',
    '身份证号',
    '学号',
    '模板',
    '本机保留',
    '10 MiB',
  ])
    assert.ok(result.stderr.includes(issue))
  for (const secret of [key, syntheticMobile, fakeId])
    assert.equal((result.stderr + result.stdout).includes(secret), false)
})

test('拦截开发机资料位置与部署管理链接，保留公开的使用说明', (t) => {
  const { git, write, check } = sandbox(t)
  write('public.md', 'https://railway.com/docs 和 ~/Applications')
  git('add', '--', 'public.md')
  assert.equal(check().status, 0)
  const id = [8, 4, 4, 4, 12].map(n => 'a'.repeat(n)).join('-')
  for (const [reason, location] of [
    ['本机资料路径', ['scratch.noindex', 'capture'].join('/')],
    ['本机资料路径', ['', 'Users', 'sample', 'Documents', 'notes'].join('/')],
    ['本机资料路径', ['C:', 'Users', 'sample', 'Desktop', 'notes'].join('\\')],
    ['部署控制台链接', 'https://railway.com/project/' + id],
  ]) {
    write('progress.md', location)
    git('add', '--', 'progress.md')
    const result = check()
    assert.equal(result.status, 1)
    assert.ok(result.stderr.includes(reason))
    assert.equal((result.stderr + result.stdout).includes(location), false)
  }
})
