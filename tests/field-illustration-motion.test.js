import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { build } from 'vite'
import { chromium } from 'playwright-core'

const executablePath =
  process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

// Seek actual SVG animations on a paused timeline instead of relying on wall
// clock sleeps, which are prone to skipping the first stroke on a busy machine.
test(
  '六种插画按路径落笔，再填色，导出、减弱动效与回看都显示完整图',
  {
    skip: !existsSync(executablePath) && 'Set CHROME_BIN to run Chromium interactions',
    timeout: 30000,
  },
  async (t) => {
    const input = resolve('tests/virtual-illustrations.jsx')
    const source = `
    import React from 'react'
    import { createRoot } from 'react-dom/client'
    import { FieldIllustration } from '../src/FieldIllustration.jsx'
    createRoot(document.querySelector('main')).render(
      <div className="field-root" data-motion="true">
        <div className="field-node is-near">
          {['book','hall','seat','gate','calendar','route'].map(kind =>
            <FieldIllustration key={kind} illustration={{kind, cancelled:kind==='calendar', ratio:kind==='hall'?0.5:undefined}}/>
          )}
        </div>
      </div>
    )
  `
    const { output } = await build({
      configFile: false,
      envFile: false,
      logLevel: 'error',
      plugins: [
        {
          name: 'field-illustrations',
          resolveId: (id) => (id === input ? input : null),
          load: (id) => (id === input ? source : null),
        },
      ],
      build: { write: false, rollupOptions: { input, output: { inlineDynamicImports: true } } },
    })
    const browser = await chromium.launch({ executablePath })
    t.after(() => browser.close())
    const page = await browser.newPage({
      reducedMotion: 'no-preference',
      viewport: { width: 900, height: 155 },
    })
    await page.setContent('<style>.field-miniature svg{width:132px;height:132px}</style><main></main>')
    await page.addStyleTag({ content: output.find((x) => x.fileName.endsWith('.css')).source })
    await page.addScriptTag({ content: output.find((x) => x.type === 'chunk').code })
    await page.waitForSelector('.field-miniature')
    const still = await page.screenshot()
    const first = await page.evaluate(() => {
      const node = document.querySelector('.field-node')
      const initial = node.getAnimations({ subtree: true }).length
      node.dataset.drawing = 'play'
      const strokes = node.getAnimations({ subtree: true })
      for (const a of strokes) {
        a.pause()
        a.currentTime = 180
      }
      const paths = [...document.querySelectorAll('.field-miniature')].map((icon) => {
        const pen = [...icon.querySelectorAll('.field-contour')].find(
          (path) => path.style.getPropertyValue('--pen-at') === '0ms',
        )
        const s = getComputedStyle(pen)
        return [Number(s.fillOpacity), parseFloat(s.strokeDashoffset), Number(s.strokeOpacity)]
      })
      return {
        initial,
        paths,
        duration: Math.max(...strokes.map((a) => a.effect.getComputedTiming().endTime)),
      }
    })
    assert.equal(first.initial, 0)
    assert.equal(first.paths.length, 6)
    for (const [fill, dash, ink] of first.paths) assert.ok(fill === 0 && dash > 0 && dash < 1 && ink > 0)
    assert.ok(first.duration >= 1500 && first.duration <= 2100)
    const strokes = await page.evaluate(() => {
      const node = document.querySelector('.field-node')
      const live = node.getAnimations({ subtree: true })
      const root = node.closest('.field-root')
      const outline = node.querySelector('.field-contour')
      const light = getComputedStyle(outline).stroke
      root.classList.add('field-dark')
      const dark = getComputedStyle(outline).stroke
      root.classList.remove('field-dark')
      for (const a of live) a.currentTime = 1370
      const route = [...node.querySelectorAll('.field-route-dash')].map((d) =>
        Number(getComputedStyle(d).opacity),
      )
      const bar = node.querySelector('[data-motif=hall] rect:last-child').getAttribute('width')
      for (const a of live) a.currentTime = 1710
      const cross = [...node.querySelectorAll('[data-motif=calendar] path[stroke=white]')].map((d) =>
        parseFloat(getComputedStyle(d).strokeDashoffset),
      )
      return { route, bar, cross, light, dark }
    })
    assert.notEqual(strokes.light, strokes.dark)
    assert.equal(strokes.route.at(0), 1)
    assert.equal(strokes.route.at(-1), 0)
    assert.equal(strokes.bar, '56')
    assert.ok(strokes.cross[0] < 1 && strokes.cross[1] === 1)
    // Same operation as the stage export during an unfinished animation.
    await page.evaluate(() => {
      const root = document.querySelector('.field-root')
      const snapshot = root.cloneNode(true)
      snapshot.dataset.motion = 'false'
      root.replaceWith(snapshot)
    })
    assert.ok((await page.screenshot()).equals(still))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.evaluate(() => (document.querySelector('.field-root').dataset.motion = 'true'))
    assert.equal(await page.evaluate(() => document.getAnimations().length), 0)
    assert.ok((await page.screenshot()).equals(still))
    await page.evaluate(() => document.querySelector('.field-node').removeAttribute('data-drawing'))
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.evaluate(() => {
      const node = document.querySelector('.field-node')
      node.classList.remove('is-near')
      node.getBoundingClientRect()
      node.classList.add('is-near')
    })
    assert.equal(await page.evaluate(() => document.getAnimations().length), 0)
  },
)
