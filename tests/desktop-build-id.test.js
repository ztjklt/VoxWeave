import test from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { readFileSync, mkdirSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { desktopBuildId } from '../scripts/desktop-build-id.mjs'
import { desktopFiles } from '../scripts/desktop-files.mjs'

const preload = readFileSync('desktop/preload.cjs', 'utf8')
function label(arg) {
  let bridge
  runInNewContext(preload, {
    process: { argv: ['binary', '--other-option', arg] },
    require: name => {
      assert.equal(name, 'electron')
      return {
        contextBridge: { exposeInMainWorld(slot, api) {
          assert.equal(slot, 'zhiyu')
          bridge = api
        } },
      }
    },
  })
  const exposed = JSON.parse(JSON.stringify(bridge))
  assert.equal(exposed.desktop, true)
  assert.ok(Object.keys(exposed).every(k => k === 'desktop' || k === 'build'))
  return exposed.build
}

test('讲者可以辨认试用、正式入口和同版本的构建号', () => {
  for (const trial of [true, false]) {
    const entry = trial ? 'trial' : 'desktop'
    const version = '0.1.1'
    for (const code of ['0123456789', '000feddcba', ''])
      assert.deepEqual(label('--zhiyu-build=' + entry + '/' + version + '/' + code), { version, trial, code })
  }
})
test('参数只有严格限定的版本字段能够出现在界面中', () => {
  for (const token of ['', '--other-option', '--zhiyu-build=trial/0.1.1/extra-data',
    '--zhiyu-build=trial/0.1.1/98765fedcb/unexpected', '--zhiyu-build=canvas/0.1.1/0011223344',
    '--zhiyu-build=trial/1.1/98765fedcb', '--zhiyu-build=trial/path/to/profile']) {
    assert.equal(label(token), undefined)
  }
})
test('构建号读入已发布的应用代码，忽略临时脚本、项目历史、录音和设置', () => {
  const root = mkdtempSync(join(tmpdir(), 'zhiyu-id-'))
  const put = (name, value) => {
    const file = join(root, name)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, value)
  }
  try {
    for (const file of desktopFiles) put(file, file)
    put('site/assets/ui.js', 'a')
    put('site/assets/ui.css', 'b')
    const code = desktopBuildId(root)
    assert.match(code, /^[a-f0-9]{10}$/u)
    for (const path of ['site/index.html', '.env', 'site/assets/clip.mp3', 'history.json', 'tests/run.js'])
      put(path, 'excluded')
    assert.equal(desktopBuildId(root), code)
    for (const path of ['desktop/preload.cjs', 'server/backend.js', 'site/assets/ui.js', 'site/assets/ui.css']) {
      const original = readFileSync(join(root, path))
      put(path, 'revised')
      assert.notEqual(desktopBuildId(root), code)
      put(path, original)
      assert.equal(desktopBuildId(root), code)
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
