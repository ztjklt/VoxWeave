// Loopback only, no credentials. Import the existing interview through Home,
// consume real local Whisper messages, and exercise the generated replay.
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { createBackend } from '../server/backend.js'

import reference from '../src/interview.json' with { type: 'json' }

// Same normalization as check-asr, but measured on actual file-upload finals.
function recognition(observed) {
  const chars = (text) => Array.from(text.toLowerCase().replace(/[\p{P}\s]/gu, ''))
  const expected = chars(reference.transcript.map((row) => row.text).join(''))
  const actual = chars(observed)
  let prev = Array.from({ length: actual.length + 1 }, (_, i) => i)
  for (const [i, c] of expected.entries()) {
    const row = [i + 1]
    for (const [j, d] of actual.entries())
      row.push(Math.min(row[j] + 1, prev[j + 1] + 1, prev[j] + Number(c !== d)))
    prev = row
  }
  return {
    chars: expected.length,
    observed: actual.length,
    errors: prev.at(-1),
    CER: prev.at(-1) / expected.length,
  }
}

const file = resolve('public/art/interview.mp3')
const shots = process.env.UI_SHOTS
if (shots) await mkdir(shots, { recursive: true })
assert.ok(process.env.CHROME_BIN)
const server = await createServer({
  configFile: false,
  envFile: false,
  logLevel: 'error',
  server: { host: '127.0.0.1', hmr: false, port: 0 },
  optimizeDeps: { entries: ['index.html'] },
  plugins: [
    {
      name: 'test-local-asr',
      async configureServer(s) {
        s.middlewares.use('/api/forma', await createBackend(s.httpServer, { base: {}, test: true }))
      },
    },
  ],
})
let browser, page
const ids = [],
  finals = new Map(),
  beats = [],
  errors = [],
  external = [],
  assets = new Set()
let complete = false
try {
  await server.listen()
  const origin = new URL(server.resolvedUrls.local[0]).origin
  browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--mute-audio'] })
  page = await browser.newPage({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(12000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('websocket', (ws) => {
    if (!ws.url().includes('/api/forma/listen')) return
    console.log('listen', new URL(ws.url()).searchParams.get('provider'))
    ws.on('framereceived', ({ payload }) => {
      const msg = JSON.parse(payload)
      if (msg.error) errors.push(msg.error)
      if (msg.final) {
        if (msg.id == null || finals.has(msg.id)) errors.push('Missing or duplicate speech ID')
        finals.set(msg.id, msg.final)
        console.log('Final', msg.id, msg.final.length, Object.keys(msg).join(', '))
      }
      if (msg.animation && msg.text) {
        if (finals.get(msg.id) !== msg.text) errors.push('Unmatched final ' + msg.id)
        console.log('Beat', msg.id, msg.animation.scene)
        ids.push(msg.id)
        beats.push(msg.animation.scene)
      }
      if (msg.end) complete = true
    })
  })
  await page.route('**/*', (r) => {
    const url = new URL(r.request().url())
    if (url.origin !== origin || (url.pathname.startsWith('/api/') && url.pathname !== '/api/forma/status')) {
      external.push(url.pathname)
      return r.abort()
    }
    return r.continue()
  })
  page.on('response', (res) => {
    const { pathname } = new URL(res.url())
    if (/^\/art\/(duel|lineart)\//.test(pathname)) {
      assets.add(pathname)
      if (res.status() !== 200) errors.push(pathname)
    }
  })
  await page.goto(origin)
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  await click('导入录音')
  await page.locator('input[accept^="audio/"]').setInputFiles(file)
  await click('本次模型')
  await page.getByLabel('输入方式').selectOption('whisper')
  await page.getByLabel('观点整理').selectOption('excerpt')
  await click('关闭')
  await click('更多设置')
  await page.getByRole('checkbox', { name: /2D 动画浮窗/ }).check()
  await click('转写并生成')
  await page.locator('.animation-replay').waitFor({ timeout: 180000 })
  await page.locator('.animation-source').waitFor()
  console.log({ complete, finals: finals.size, scenes: beats, errors, external })
  console.log('File transcription', recognition([...finals.values()].join('')))
  console.log(
    'Without a beat',
    [...finals.keys()].filter((id) => !ids.includes(id)),
  )
  assert.ok(complete && finals.size > 1 && beats.length > 1)
  assert.equal(await page.locator('.animation-progress').getAttribute('max'), String(beats.length))
  assert.deepEqual(
    ids,
    [...finals.keys()].filter((id) => ids.includes(id)),
    'no duplicates or out-of-order beats',
  )
  assert.equal(await page.locator('.animation-overlay').count(), 1)
  await click('暂停动画')
  if (shots) await page.screenshot({ path: resolve(shots, '导入回放.png') })
  await click('继续播放动画')
  await page.locator('.animation-overview').waitFor({ timeout: 120000 })
  const points = page.locator('.animation-overview-node')
  assert.ok((await points.count()) >= 2)
  if (shots) await page.screenshot({ path: resolve(shots, '回放总览.png') })
  await points.first().click()
  await page.locator('.animation-beat').waitFor()
  console.log('local assets', [...assets])
  assert.ok(assets.size > 0, 'local animation assets loaded')
  assert.deepEqual(errors, [])
  assert.deepEqual(external, [])
  console.log('PASS file import, local recognition, ordered beats, pause/resume, overview and revisit')
} catch (e) {
  console.log({ complete, finals: finals.size, scenes: beats, errors, external })
  if (page) console.log((await page.locator('body').innerText()).slice(0, 560))
  throw e
} finally {
  await browser?.close()
  await server.close()
}
