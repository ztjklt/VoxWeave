import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'

const name = process.argv[2] || '本机听写对照'
const file = resolve('output/语速迭代/' + name)
const url = pathToFileURL(file + '.html').href
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) errors.push('network access')
  })
  await page.goto(url, { timeout: 60000 })
  const buttons = page.locator('nav button')
  assert.equal(await buttons.count(), 4)
  for (let i = 0; i < 4; i++) {
    await buttons.nth(i).click()
    await page.waitForFunction(() => document.querySelector('audio').readyState >= 1)
    assert.equal(await page.locator('nav [aria-pressed=true]').count(), 1)
    const duration = await page.evaluate(() => audio.duration)
    assert.ok(duration > 10)
    await page.evaluate(() => {
      audio.currentTime = audio.duration - 0.3
    })
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.status')].every((s) => s.textContent.includes('定稿')),
    )
    assert.equal((await page.locator('.live').allTextContents()).filter(Boolean).length, 2)
  }
  await buttons.first().click()
  await page.evaluate(() => audio.play())
  await page.waitForFunction(() => audio.currentTime > 0.15)
  await page.evaluate(() => audio.pause())
  await page.evaluate(() => {
    audio.currentTime = 6.2
  })
  await page.waitForFunction(() => !audio.seeking)
  await page.screenshot({ path: file + '.jpg', quality: 90, fullPage: true })
  for (const width of [390, 960, 1360]) {
    await page.setViewportSize({ width, height: 900 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  }
  assert.deepEqual(errors, [])
  console.log('Verified 4 audio tracks, playback and seek, final captions, layout, and no external requests.')
} finally {
  await browser.close()
}
