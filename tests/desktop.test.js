import { desktopFiles } from '../scripts/desktop-files.mjs'
import { speechHomeFor } from '../server/speechHome.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, normalize } from 'node:path'
import { serveDesktop } from '../desktop/service.js'
import { menus, shortcut } from '../desktop/menu.js'
import { makeMeter } from '../server/usage.js'

function temp(t) {
  const folder = mkdtempSync(join(tmpdir(), 'zhiyu-test-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  return folder
}
test('Desktop serves only built files to the private session, with range requests for playback', async (t) => {
  const folder = temp(t)
  writeFileSync(join(folder, 'index.html'), '织语')
  const api = await serveDesktop(folder, { port: 0, test: true })
  t.after(api.close)
  const headers = { 'X-Zhiyu-Session': api.token }
  assert.equal((await fetch(api.url)).status, 403)
  const home = await fetch(api.url, { headers })
  assert.equal(await home.text(), '织语')
  assert.match(home.headers.get('content-security-policy'), /frame-ancestors 'none'/)
  for (const path of [
    '.env',
    'server/credentials.js',
    'assets/..%2F.env',
    'art/../package.json',
    'art/lineart/../package.json',
    'art/secret/file.gif',
  ]) {
    assert.equal((await fetch(api.url + path, { headers })).status, 404)
  }
  const endpoint = api.url + 'api/forma/usage'
  const args = {
    method: 'POST',
    body: '{}',
    headers: { 'content-type': 'application/json', origin: new URL(api.url).origin },
  }
  assert.equal((await fetch(endpoint, args)).status, 403)
  Object.assign(args.headers, headers)
  const usage = await fetch(endpoint, args)
  assert.equal((await usage.json()).providers.deepseek.calls, 0)
  args.headers.origin = 'https://example.org'
  assert.equal((await fetch(endpoint, args)).status, 403)
})
test('Desktop serves curated line-art clips from art/lineart', async (t) => {
  const local = await serveDesktop('public', { port: 0, test: true })
  t.after(local.close)
  const headers = { 'X-Zhiyu-Session': local.token }
  const gif = await fetch(local.url + 'art/lineart/explain.gif', { headers })
  assert.equal(gif.status, 200)
  assert.equal(gif.headers.get('content-type'), 'image/gif')
  assert.equal(
    Buffer.from(await gif.arrayBuffer())
      .subarray(0, 6)
      .toString('ascii'),
    'GIF89a',
  )
  const webp = await fetch(local.url + 'art/lineart/soyjak.webp', { headers })
  assert.equal(webp.status, 200)
  assert.equal(webp.headers.get('content-type'), 'image/webp')
  const duel = await fetch(local.url + 'art/duel/standoff.png', { headers })
  assert.equal(duel.status, 200)
  assert.equal(duel.headers.get('content-type'), 'image/png')
  assert.equal(
    Buffer.from(await duel.arrayBuffer())
      .subarray(1, 4)
      .toString('ascii'),
    'PNG',
  )
  assert.equal((await fetch(local.url + 'art/duel/../package.json', { headers })).status, 404)
})
test('Desktop audio accepts seeks, including from the start', async (t) => {
  const local = await serveDesktop('public', { port: 0, test: true })
  t.after(local.close)
  const get = (range) =>
    fetch(local.url + 'art/interview.mp3', { headers: { 'X-Zhiyu-Session': local.token, range } })
  const partial = await get('bytes=4-9')
  assert.equal(partial.status, 206)
  assert.equal((await partial.arrayBuffer()).byteLength, 6)
  assert.equal((await get('bytes=0-0')).status, 206)
  assert.equal((await get('bytes=999999999-')).status, 416)
})
test('Web and Mac meters retain each other’s usage as providers finish', (t) => {
  const file = join(temp(t), 'shared.json')
  const web = makeMeter(file)
  const mac = makeMeter(file)
  const item = { provider: 'openai', model: 'gpt-4o-mini', usage: { input_tokens: 10, output_tokens: 5 } }
  web.add(item)
  mac.add(item)
  web.add(item)
  assert.equal(mac.report().providers.openai.tokens, 45)
  assert.equal(web.report().providers.openai.calls, 3)
  assert.equal(makeMeter(file).report().providers.openai.calls, 3)
})
test('Desktop menu dispatches all five focus targets, usage and projection commands', () => {
  const log = []
  const commands = menus((id) => log.push(id))
    .flatMap((entry) => entry.submenu)
    .filter((entry) => entry.accelerator)
  assert.equal(new Set(commands.map((c) => c.accelerator)).size, commands.length)
  const keys = ['Cmd+0', 'Cmd+1', 'Cmd+2', 'Cmd+3', 'Cmd+4', 'Shift+Cmd+U', 'Shift+Cmd+P'].map(shortcut)
  for (const key of keys) {
    commands.find((c) => c.accelerator === key).click()
  }
  assert.deepEqual(log, ['scene-0', 'scene-1', 'scene-2', 'scene-3', 'scene-4', 'usage', 'audience'])
})
test('Windows and Mac bundles include every module on the desktop startup import chain', () => {
  for (const target of ['win', 'mac']) {
    const source = readFileSync('scripts/build-' + target + '.mjs', 'utf8')
    assert.match(source, /import \{ desktopFiles \} from '\.\/desktop-files\.mjs'/)
    assert.match(source, /for \(const file of desktopFiles\) include\(file\)/)
  }
  const packed = new Set(desktopFiles)
  assert.equal(packed.size, desktopFiles.length)
  for (const path of packed) assert.ok(readFileSync(path).length, path)
  for (const path of [
    'desktop/preload.cjs',
    'server/local_asr.py',
    'server/photo_verify.py',
    'server/mapViewer.js',
    'src/fieldWires.js',
  ]) {
    assert.ok(packed.has(path), path)
  }
  const seen = new Set()
  const visit = (file) => {
    if (seen.has(file)) return
    seen.add(file)
    assert.ok(packed.has(file), `${file} must be included in both desktop bundles`)
    const text = readFileSync(file, 'utf8')
    for (const m of text.matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)) {
      visit(normalize(join(dirname(file), m[1])).replace(/\\/g, '/'))
    }
  }
  visit('desktop/main.js')
  assert.ok(seen.has('server/speech.js'))
  assert.ok(seen.has('server/speechPrivacy.js'))
  assert.ok(seen.has('server/previewLane.js'))
  assert.ok(packed.has('server/preview_asr.py'))
  assert.ok(seen.has('server/asrContext.js'))
  assert.ok(seen.has('desktop/edition.js'))
  assert.ok(seen.has('server/animationDirector.js'))
  assert.ok(seen.has('server/photoVerifier.js'))
  assert.ok(seen.has('server/accountLease.js'))
  assert.ok(seen.has('src/outlineText.js'))
  for (const shared of ['transcript', 'documentWords', 'readingGuard'])
    assert.ok(seen.has('src/engine/' + shared + '.js'), shared)
  for (const renderer of ['documentTotal', 'evidence', 'storage', 'valueProjection'])
    assert.ok(!packed.has('src/engine/' + renderer + '.js'), renderer)
  assert.ok(!seen.has('src/engine/project.js'), 'the local service should not load the renderer')
})

test('Windows installer and desktop agree on the per-user Speech home; overrides remain explicit', (t) => {
  const root = temp(t)
  const env = { APPDATA: join(root, 'Roaming') }
  const app = join(env.APPDATA, '织语', 'Speech')
  assert.equal(speechHomeFor(root, env, 'win32', true), app)
  assert.equal(speechHomeFor(root, env, 'win32'), app)
  assert.equal(speechHomeFor(root, env, 'darwin'), root)
  env.ZHIYU_SPEECH_HOME = join(root, 'custom')
  assert.equal(speechHomeFor(root, env, 'win32', true), env.ZHIYU_SPEECH_HOME)
  assert.equal(speechHomeFor(root, env, 'win32'), env.ZHIYU_SPEECH_HOME)
})
