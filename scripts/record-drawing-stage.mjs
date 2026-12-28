// Record the actual standalone rehearsal in its second, audience-only window.
// All audio, ASR cues and public points come from the existing book fair demo.
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { resolve, join } from 'node:path'
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'

const out = resolve('previews/落笔成画')
const log = resolve('output/落笔验证')
mkdirSync(out, { recursive: true })
mkdirSync(log, { recursive: true })
const temp = mkdtempSync(join(log, 'rehearsal-'))
const sound = 'public/art/book-fair.mp3'
const duration = +execFileSync('ffprobe', [
  '-v',
  'error',
  '-show_entries',
  'format=duration',
  '-of',
  'csv=p=0',
  sound,
])
const browser = await chromium.launch({
  channel: 'chrome',
  args: [
    '--autoplay-policy=no-user-gesture-required',
    '--disable-backgrounding-occluded-windows',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
  ],
})
let frames = [],
  origin
try {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'no-preference',
  })
  ctx.setDefaultTimeout(6500)
  await ctx.route(/^https?:\/\//, (r) => r.abort())
  const p = await ctx.newPage()
  const errors = []
  ctx.on('weberror', (err) => errors.push(String(err.error())))
  await p.goto(pathToFileURL(resolve('previews/书展现场·跟随发言.html')).href)
  await p.getByRole('button', { name: '演示选项', exact: true }).click()
  const [screen] = await Promise.all([
    ctx.waitForEvent('page'),
    p.getByRole('button', { name: '打开独立投影窗口', exact: true }).click(),
  ])
  await screen.setViewportSize({ width: 1440, height: 900 })
  await screen.locator('.field-root').waitFor()
  await screen.evaluate(() => {
    window.arrivals = []
    const observer = new MutationObserver((entries) => {
      for (const { target } of entries) {
        if (target.dataset.drawing !== 'play') continue
        const motif = target.querySelector('[data-motif]')
        window.arrivals.push([
          Date.now(),
          target.dataset.id,
          motif?.dataset.motif,
          target.querySelectorAll('[pathLength]').length,
          target.getAnimations({ subtree: true }).length,
        ])
      }
    })
    observer.observe(document.body, { subtree: true, attributeFilter: ['data-drawing'] })
  })
  const cdp = await ctx.newCDPSession(screen)
  // A popup includes a title bar in its outer size. The screencast captures
  // the physical content area, which may be shorter than the CSS viewport.
  const { windowId } = await cdp.send('Browser.getWindowForTarget')
  await cdp.send('Browser.setContentsSize', { windowId, width: 1440, height: 900 })
  await screen.waitForTimeout(140)
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
    const at = metadata.timestamp * 1000
    if (at - (frames.at(-1)?.at || 0) < 24) return
    const name = frames.length + '.jpg'
    writeFileSync(join(temp, name), Buffer.from(data, 'base64'))
    frames.push({ at, name })
  })
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1 })
  await p.locator('.voice-run').click()
  const audio = p.locator('.voice-demo audio')
  await p.waitForFunction(() => document.querySelector('.voice-demo audio').currentTime >= 0.6)
  origin = await audio.evaluate((el) => Date.now() - el.currentTime * 1000)
  await p.waitForFunction(() => document.querySelector('.voice-demo audio').ended, null, { timeout: 61000 })
  await cdp.send('Page.stopScreencast')
  const arrivals = await screen.evaluate(() => window.arrivals)
  for (const row of arrivals) row[0] = +((row[0] - origin) / 1000).toFixed(3)
  console.log(JSON.stringify(arrivals))
  await screen.screenshot({ path: join(log, '书展全图.jpg'), quality: 91 })
  writeFileSync(
    join(log, '书展落笔.json'),
    JSON.stringify({ arrivals, errors, frames: frames.length }, null, 2),
  )
  assert.deepEqual(errors, [])
  for (const motif of ['book', 'hall', 'calendar'])
    assert(
      arrivals.some((r) => r[2] === motif && r[3] && r[4]),
      motif,
    )
} finally {
  await browser.close()
}
const choose = frames.filter((f, i) => !i || (f.at > origin && f.at < origin + duration * 1000))
choose[0].at = origin
let list = 'ffconcat version 1.0\n'
for (const [i, f] of choose.entries()) {
  list +=
    "file '" +
    f.name +
    "'\noption framerate 1000\nduration " +
    (((choose[i + 1]?.at ?? origin + duration * 1000) - f.at) / 1000).toFixed(6) +
    '\n'
}
list += "file '" + choose.at(-1).name + "'\noption framerate 1000\n"
writeFileSync(join(temp, 'frames.txt'), list)
execFileSync(
  'ffmpeg',
  [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    join(temp, 'frames.txt'),
    '-i',
    sound,
    '-vf',
    'fps=30:round=up,format=yuv420p',
    '-c:v',
    'libx264',
    '-threads',
    '4',
    '-preset',
    'veryfast',
    '-crf',
    '16',
    '-c:a',
    'aac',
    '-b:a',
    '144k',
    '-t',
    String(duration),
    '-movflags',
    '+faststart',
    join(out, '书展·随讲绘制.mp4'),
  ],
  { stdio: 'inherit' },
)
rmSync(temp, { recursive: true })
