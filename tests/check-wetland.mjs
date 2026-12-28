// Pass a local development URL or the path to the exported HTML.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { voiceRehearsal } from '../src/voiceRehearsal.js'

const target = process.argv[2]
assert.ok(target, 'Pass a localhost URL or an offline HTML path')
const url = /^https?:/.test(target) ? new URL(target) : pathToFileURL(target)
const offline = url.protocol === 'file:'
assert.ok(offline || ['localhost', '127.0.0.1'].includes(url.hostname))
const browser = await chromium.launch(
  process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', (route) => {
    const request = new URL(route.request().url())
    if (request.protocol === 'data:' || request.href === url.href) return route.continue()
    if (!offline && request.origin === url.origin) {
      if (!request.pathname.startsWith('/api/')) return route.continue()
      if (request.pathname === '/api/forma/status') return route.fulfill({ json: {} })
    }
    errors.push('Unexpected request to ' + request.pathname)
    return route.abort()
  })
  await page.routeWebSocket('**/*', (ws) => ws.close())
  await page.goto(url.href)
  if (!offline) {
    await page.getByRole('button', { name: '示例画布' }).click()
    await page.getByRole('button', { name: /湿地的变化/ }).click()
  } else {
    assert.equal(await page.locator('html').getAttribute('data-start'), 'wetland')
  }
  const rehearsal = voiceRehearsal('wetland')
  const demo = page.getByRole('group', { name: rehearsal.label, exact: true })
  const audio = demo.locator('audio')
  const click = (name) => demo.getByRole('button', { name, exact: true }).click()
  const current = () => demo.locator('[aria-current="step"]').textContent()
  const src = await audio.getAttribute('src')
  if (offline) {
    const mp3 = await readFile(new URL('../public' + rehearsal.audio, import.meta.url))
    assert.ok(src === 'data:audio/mpeg;base64,' + mp3.toString('base64'), 'Wrong embedded narration')
  } else assert.equal(src, rehearsal.audio)
  await click('播放试讲')
  const playingAt = (start) =>
    page.waitForFunction((start) => {
      const audio = document.querySelector('.voice-demo audio')
      return !audio.paused && audio.currentTime > start && audio.currentTime < start + 4
    }, start)
  await playingAt(0)
  await demo.getByRole('button', { name: '暂停' }).waitFor()
  const expected = [
    ['intact', 'intact'],
    ['damaged', 'intact'],
    ['damaged', 'damaged'],
    ['damaged', 'damaged', 'survivor'],
    ['damaged', 'damaged', 'plan'],
    ['damaged', 'repairing'],
    ['restored', 'restored'],
  ]
  for (const [i, [start, , chapter]] of rehearsal.lines.slice(1).entries()) {
    await click(chapter)
    await playingAt(start / 1000)
    assert.equal(await current(), chapter)
    const [water, trees, signal] = expected[i]
    await page
      .locator(
        `.story-scene .wet-plate[data-water="${water}"][data-trees="${trees}"]${signal ? `[data-signal="${signal}"]` : ''}`,
      )
      .waitFor()
  }
  await click('全图')
  await demo.getByRole('button', { name: '重新试讲' }).waitFor()
  assert.equal(await current(), '全图')
  assert.ok(await audio.evaluate((a) => a.paused))
  assert.equal(
    await page.getByRole('button', { name: '查看全图', exact: true }).getAttribute('aria-pressed'),
    'true',
  )
  await click('重新试讲')
  await playingAt(0)
  assert.equal(await current(), rehearsal.lines[0][2])
  assert.equal(
    await page.getByRole('button', { name: '跟随发言', exact: true }).getAttribute('aria-pressed'),
    'true',
  )
  await click('暂停')
  if (!offline) {
    // Exercise the export's direct entry using the dev server before a release build.
    await page.route(url.href, async (route) => {
      const response = await route.fetch()
      const body = (await response.text()).replace('<html ', '<html data-start="wetland" ')
      return route.fulfill({ response, body })
    })
    await page.reload()
    await demo.getByRole('button', { name: '播放试讲' }).waitFor()
    const legacy = new URL('?open=voice', url)
    await page.goto(legacy.href)
    await page.getByRole('group', { name: voiceRehearsal('book').label, exact: true }).waitFor()
  }
  assert.deepEqual(errors, [])
  console.log('湿地试讲通过：旁白播放、逐章跳转、全图和重播。')
} finally {
  await browser.close()
}
