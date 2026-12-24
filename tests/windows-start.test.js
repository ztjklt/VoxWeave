import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

const starter = readFileSync(new URL('../start.bat', import.meta.url), 'utf8')
test('Windows 启动脚本调用 npm 后返回，安装失败时终止', () => {
  assert.match(starter, /^ *call npm\.cmd ci\s*$/im)
  assert.match(starter, /^ *call npm\.cmd run dev -- --open\s*$/im)
  assert.match(starter, /if errorlevel 1 \([^)]*exit \/b 1/i)
})

test('Windows cmd 首次安装、再次启动、安装失败和服务报错', { skip: process.platform !== 'win32' }, (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'canvas launch '))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(join(dir, 'start.bat'), starter)
  // Substitute only local commands. No real install, service or browser.
  writeFileSync(join(dir, 'netstat.cmd'), '@exit /b 0\r\n')
  writeFileSync(join(dir, 'npm.cmd'), [
    '@echo off',
    'echo mock %*',
    'if "%1"=="ci" (',
    '  if defined FAIL_CI exit /b 12',
    '  mkdir node_modules',
    '  exit /b 0',
    ')',
    'exit /b %DEV_CODE%',
  ].join('\r\n'))
  const run = (env) => spawnSync('cmd.exe', ['/d', '/c', 'start.bat'], {
    cwd: dir, env: { ...process.env, CI: '1', DEV_CODE: '0', FAIL_CI: '', ...env },
    input: 'x\r\n', encoding: 'utf8', timeout: 10000,
  })
  const failed = run({ FAIL_CI: '1' })
  assert.equal(failed.status, 1)
  assert.match(failed.stdout, /mock ci/)
  assert.doesNotMatch(failed.stdout, /mock run dev/)
  const first = run()
  assert.equal(first.status, 0)
  assert.match(first.stdout, /mock ci[\s\S]*mock run dev -- --open/)
  const second = run({ DEV_CODE: '7' })
  assert.doesNotMatch(second.stdout, /mock ci/)
  assert.match(second.stdout, /mock run dev -- --open/)
  assert.equal(second.status, 7)
})
