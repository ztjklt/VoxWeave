import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { build } from 'vite'
import { chromium } from 'playwright-core'

const source = `
  import React, { useState } from 'react'
  import { createRoot } from 'react-dom/client'
  import { useStudio } from '../src/Studio.jsx'
  function App() {
    const [open, openPanel] = useState(false)
    const studio = useStudio({
      captionInput: { level() {}, text() {}, clear() {} },
      say: console.log, openPanel, panelOpen: open, width: 1100, infinite: true,
      visuals: { theme: 'ink' }, paused: true, positions: {}, resetCamera() {}, resetField() {},
      artBlocked: false,
    })
    window.studio = studio
    return <>
      <button onClick={() => studio.enter({
        title: '动效测试', writer: 'excerpt', speech: 'whisper', outline: [], records: [], sources: {},
        animation: true, startExploring: false, recordNow: true,
      })}>开始</button>
      {studio.bar}
      {studio.illustration}
    </>
  }
  createRoot(document.querySelector('main')).render(<App />)
`

async function client() {
  const entry = resolve('tests/virtual-import-animation.jsx')
  const { output } = await build({
    configFile: false,
    envFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'virtual-import-animation',
        resolveId: (id) => (id === entry ? entry : null),
        load: (id) => (id === entry ? source : null),
      },
    ],
    build: { write: false, rollupOptions: { input: entry, output: { inlineDynamicImports: true } } },
  })
  return {
    js: output.find((a) => a.type === 'chunk').code,
    css: output
      .filter((a) => a.type === 'asset' && String(a.fileName).endsWith('.css'))
      .map((a) => String(a.source))
      .join('\n'),
  }
}

const candidates = [
  process.env.CHROME_BIN,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean)
const executablePath = candidates.find((p) => existsSync(p))

function beat(i) {
  return {
    animation: {
      scene: 'trend',
      motion: 'rise',
      subjects: ['CPI'],
      emphasis: '9.3%',
      duration: 2.6,
      phase: i === 1 ? 'birth' : 'evolve',
      beat: i,
      transition: 'emerge',
      mode: 'data',
      cue: { verb: '上涨', kind: 'rise' },
      thread: { stage: 'chart', motif: 'CPI', beat: i, cast: [] },
      asset: { kind: 'chart', type: 'trend', label: '9.3%' + i, values: ['9.3%'], motion: 'rise' },
    },
    id: 'import-beat-' + i,
    at: i,
    text: 'CPI同比上涨9.3% 第' + i + '句',
  }
}

test(
  'imported audio replays from beat 1 with a live progress bar and manual dragging',
  {
    skip: !executablePath && 'Set CHROME_BIN to run Chromium interactions',
    timeout: 60000,
  },
  async (t) => {
    const { js, css } = await client()
    const browser = await chromium.launch({
      executablePath,
      args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
    })
    t.after(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    page.setDefaultTimeout(10000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (url.pathname === '/')
        return route.fulfill({
          contentType: 'text/html',
          body: '<style>' + css + '</style><main></main><script type=module src="/test.js"></script>',
        })
      if (url.pathname === '/test.js') return route.fulfill({ contentType: 'text/javascript', body: js })
      return route.fulfill({ contentType: 'text/plain', body: '' })
    })
    let send
    let importedFrames = 0
    await page.routeWebSocket('**/*', (ws) => {
      const importing = new URL(ws.url()).searchParams.get('live') === '0'
      let received = 0
      // Real speech sockets send the finalized record before its matching
      // animation. Orphaned or stale frames must never form a replay.
      send = (item) => {
        if (item.animation && item.text)
          ws.send(JSON.stringify({ final: item.text, id: item.id, at: item.at }))
        ws.send(JSON.stringify(item))
      }
      ws.onMessage((data) => {
        if (data === ' ') send({ ready: true })
        if (data === 'animation:1') page.evaluate(() => { window.__animationEnabled = true })
        if (importing && Buffer.isBuffer(data)) importedFrames++
        if (!importing && Buffer.isBuffer(data) && data.byteLength === 4800 && ++received % 10 === 0)
          ws.send(JSON.stringify({ elapsed: received / 10 }))
        if (importing && data === 'stop') {
          for (const i of [1, 2, 3]) send(beat(i))
          send({ end: true })
        }
      })
    })
    await page.goto('http://127.0.0.1:8279/')
    await page.getByText('开始').click()
    await page.waitForFunction(() => window.__animationEnabled === true)

    // Import a tiny valid WAV through the same enter({ audioFile }) path Home uses.
    const wav = await page.evaluate(() => {
      const samples = 24000
      const buf = new ArrayBuffer(44 + samples * 2)
      const v = new DataView(buf)
      const s = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)) }
      s(0, 'RIFF'); v.setUint32(4, 36 + samples * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true)
      v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 24000, true)
      v.setUint32(28, 48000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true)
      s(36, 'data'); v.setUint32(40, samples * 2, true)
      return Array.from(new Uint8Array(buf))
    })
    await page.evaluate((bytes) => {
      window.studio.enter({
        title: '导入测试', writer: 'excerpt', speech: 'whisper', outline: [], records: [], sources: {},
        animation: true, startExploring: false, audioFile: new File([new Uint8Array(bytes)], 'test.wav', { type: 'audio/wav' }),
      })
    }, wav)

    // After import + map settle, the animation replays from beat 1 with a progress bar.
    await page.locator('.animation-replay').waitFor()
    assert.equal(importedFrames, 10, 'imported WAV crossed the second socket as ten 100 ms frames')
    assert.equal(await page.locator('.animation-overlay').getAttribute('data-phase'), 'birth')
    assert.match(await page.locator('.animation-overlay').innerText(), /9\.3%1/)
    assert.equal(await page.locator('.animation-progress-text').textContent(), '1/3')
    assert.equal(await page.locator('.animation-chapter').count(), 3, 'all beats stay listed as chapters')

    // The bar advances smoothly inside the current beat, not only at beat boundaries.
    const first = Number(await page.locator('.animation-progress').inputValue())
    await page.waitForTimeout(650)
    const later = Number(await page.locator('.animation-progress').inputValue())
    assert.ok(later > first + 0.05, 'progress bar advances within a beat')

    // Dragging the bar jumps to the chosen beat and keeps playing.
    await page.locator('.animation-progress').fill('2')
    assert.equal(await page.locator('.animation-progress-text').textContent(), '3/3')
    assert.match(await page.locator('.animation-overlay').innerText(), /9\.3%3/)

    // A late waiting frame must not interrupt the replay.
    send({
      animation: { phase: 'waiting', beat: 3, transition: 'breathe', wait: true, duration: 0, thread: { cast: [] } },
      id: 'late-wait', at: 9, text: '',
    })
    assert.equal(await page.locator('.animation-wait').count(), 0)
    assert.equal(await page.locator('.animation-progress-text').textContent(), '3/3')

    // Manual dragging pins the card where the user put it.
    const head = page.locator('.animation-head')
    const box = await head.boundingBox()
    await page.mouse.move(box.x + 60, box.y + 10)
    await page.mouse.down()
    await page.mouse.move(700, 220, { steps: 8 })
    await page.mouse.up()
    await page.waitForFunction(() => document.querySelector('.animation-overlay')?.dataset.dock === 'pinned')
    const pinned = await page.locator('.animation-overlay').boundingBox()
    assert.ok(Math.abs(pinned.x - 640) < 60, 'card follows the pointer horizontally')
    await page.evaluate(() => {
      const layer = document.createElement('div')
      layer.className = 'field-layer'
      const piece = document.createElement('div')
      piece.className = 'field-piece'
      Object.assign(piece.style, { position: 'fixed', left: '20px', top: '420px', width: '300px', height: '180px' })
      layer.appendChild(piece)
      document.body.appendChild(layer)
    })
    await page.waitForTimeout(700)
    assert.equal(await page.locator('.animation-overlay').getAttribute('data-dock'), 'pinned')
    const still = await page.locator('.animation-overlay').boundingBox()
    assert.equal(Math.round(still.x), Math.round(pinned.x), 'pinned position is not overridden by auto docking')

    // Releasing returns control to automatic map avoidance.
    await page.getByRole('button', { name: '恢复自动避让' }).click()
    await page.waitForFunction(() => document.querySelector('.animation-overlay')?.dataset.dock !== 'pinned')

    // Once the whole run finishes, the stage shows opening -> middle -> ending
    // together instead of only the last beat, and any node jumps back to it.
    await page.waitForFunction(() => document.querySelector('.animation-overlay')?.dataset.summary === '1')
    const overview = page.locator('.animation-overview')
    assert.equal(await overview.count(), 1)
    assert.equal(await overview.locator('.animation-overview-node').count(), 3)
    const overviewText = await overview.innerText()
    assert.match(overviewText, /开头/)
    assert.match(overviewText, /中间/)
    assert.match(overviewText, /结尾/)
    assert.match(await page.locator('.animation-head').innerText(), /全片动画 · 已播完/)

    await overview.locator('.animation-overview-node').first().click()
    assert.equal(await overview.count(), 0)
    assert.equal(await page.locator('.animation-progress-text').textContent(), '1/3')
    assert.match(await page.locator('.animation-overlay').innerText(), /9\.3%1/)

    assert.deepEqual(errors, [])
  },
)

test(
  'per-sentence beats are saved during speech and joined with late frames at the end',
  {
    skip: !executablePath && 'Set CHROME_BIN to run Chromium interactions',
    timeout: 60000,
  },
  async (t) => {
    const { js, css } = await client()
    const browser = await chromium.launch({
      executablePath,
      args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
    })
    t.after(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    page.setDefaultTimeout(10000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (url.pathname === '/')
        return route.fulfill({
          contentType: 'text/html',
          body: '<style>' + css + '</style><main></main><script type=module src="/test.js"></script>',
        })
      if (url.pathname === '/test.js') return route.fulfill({ contentType: 'text/javascript', body: js })
      return route.fulfill({ contentType: 'text/plain', body: '' })
    })
    let send
    await page.routeWebSocket('**/*', (ws) => {
      // Real speech sockets send the finalized record before its matching
      // animation. Orphaned or stale frames must never form a replay.
      send = (item) => {
        if (item.animation && item.text)
          ws.send(JSON.stringify({ final: item.text, id: item.id, at: item.at }))
        ws.send(JSON.stringify(item))
      }
      let received = 0
      ws.onMessage((data) => {
        if (data === ' ') send({ ready: true })
        if (data === 'animation:1') page.evaluate(() => { window.__animationEnabled = true })
        if (Buffer.isBuffer(data) && data.byteLength === 4800 && ++received % 10 === 0)
          ws.send(JSON.stringify({ elapsed: received / 10 }))
        // Let the last animation frames arrive before the socket's end frame,
        // matching the server's animation-queue drain before { end: true }.
        if (data === 'stop') setTimeout(() => send({ end: true }), 300)
      })
    })
    await page.goto('http://127.0.0.1:8281/')
    await page.getByText('开始').click()
    await page.waitForFunction(() => window.__animationEnabled === true)

    // Beats arrive one by one while speech is still running, each saved as a segment.
    for (const i of [1, 2, 3]) send(beat(i))
    await page.waitForFunction(
      () => document.querySelector('.animation-head')?.innerText.includes('已保存 3 段'),
      null,
      { timeout: 10000 },
    )

    // Frames from the draining animation queue arrive after stop, before end.
    await page.getByRole('button', { name: '停止收音' }).click()
    for (const i of [4, 5]) send({ ...beat(i), id: 'late-' + i })

    // All five saved segments are joined into one continuous piece.
    await page.waitForFunction(
      () => document.querySelector('.animation-replay')?.innerText.includes('1/5'),
      null,
      { timeout: 10000 },
    )
    assert.equal(await page.locator('.animation-chapter').count(), 5)

    // Replaying from the toolbar uses the same joined list of all 5 segments.
    await page.getByRole('button', { name: '重播动画' }).count()
    assert.deepEqual(errors, [])
  },
)
