import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { chromium } from 'playwright-core'
import { build } from 'vite'

const executablePath =
  process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

async function capturePhase(page) {
  // After a transform transition ends, Chromium can reuse antialiased SVG
  // edges from its previous paint. Repaint both sides of the comparison
  // from their current styles without remounting nodes or finishing motion.
  await page.evaluate(async () => {
    const painted = () =>
      new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    document.body.style.visibility = 'hidden'
    await painted()
    document.body.style.removeProperty('visibility')
    await painted()
  })
  return page.screenshot()
}

test(
  '街巷与林地在原地拆除、补种与恢复，减少动效和导出始终得到当前完成态',
  {
    skip: !existsSync(executablePath) && 'Set CHROME_BIN to run Chromium interactions',
    timeout: 60000,
  },
  async (t) => {
    const input = resolve('tests/virtual-city-grove.jsx')
    const source = `
    import React from 'react'
    import {createRoot} from 'react-dom/client'
    import {flushSync} from 'react-dom'
    import {CityGrove} from '../src/CityGrove.jsx'
    const app = createRoot(document.querySelector('main'))
    window.change = (phase, motion=true) => flushSync(() => app.render(
      ['town','grove'].map(subject => <section key={subject}>
        <CityGrove {...{subject, phase, motion}}/>
      </section>)
    ))
    window.change('intact')
    window.route = () => flushSync(() => app.render(
      <section key="route"><CityGrove subject="town" route /></section>
    ))
    window.finish = () => document.getAnimations().forEach(a => a.finish())
    window.roof = document.querySelector('.cg-tiles')
    window.tree = document.querySelector('.cg-trunk')
    window.sprout = document.querySelector('.cg-seedling')
    window.measure = el => new DOMMatrix(getComputedStyle(el).transform)
  `
    const { output } = await build({
      configFile: false,
      envFile: false,
      logLevel: 'error',
      plugins: [
        {
          name: 'city-grove',
          resolveId: (id) => (id === input ? input : null),
          load: (id) => (id === input ? source : null),
        },
      ],
      build: { write: false, rollupOptions: { input, output: { inlineDynamicImports: true } } },
    })
    const browser = await chromium.launch({ executablePath })
    t.after(() => browser.close())
    const page = await browser.newPage({
      viewport: { width: 960, height: 288 },
      reducedMotion: 'no-preference',
    })
    await page.setContent(
      '<style>body{margin:0}main{display:flex}section{width:50%}</style><main class="field-root" data-motion="true"></main>',
    )
    await page.addStyleTag({ content: output.find((x) => x.fileName.endsWith('.css')).source })
    await page.addScriptTag({ content: output.find((x) => x.type === 'chunk').code })
    const intro = await page.evaluate(() => {
      const moves = document.getAnimations()
      const bounds = [...document.querySelectorAll('svg')].map((el) => [el.clientWidth, el.clientHeight])
      finish()
      return {
        count: moves.length,
        finite: moves.every((a) => Number.isFinite(a.effect.getComputedTiming().endTime)),
        bounds,
      }
    })
    assert.ok(intro.count > 4 && intro.finite)
    assert.deepEqual(intro.bounds, [
      [480, 288],
      [480, 288],
    ])
    assert.equal(await page.locator('svg [id], svg text, svg image, svg foreignObject').count(), 0)
    const intact = await capturePhase(page)
    const mid = await page.evaluate(() => {
      change('damaged')
      const moves = document.getAnimations()
      for (const a of moves) {
        a.pause()
        a.currentTime = 380
      }
      return {
        same: roof === document.querySelector('.cg-tiles') && tree === document.querySelector('.cg-trunk'),
        branch: Math.abs(measure(tree).b),
        tiles: measure(roof).d,
        longest: Math.max(...moves.map((a) => a.effect.getComputedTiming().endTime)),
      }
    })
    assert.ok(mid.same)
    assert.ok(mid.branch > 0 && mid.branch < 1 && mid.tiles > 0 && mid.tiles < 1)
    assert.ok(mid.longest > 1100 && mid.longest < 2800)
    // An export clone is made while a tree is still falling.
    await page.evaluate(() => {
      const root = document.querySelector('main')
      const copy = root.cloneNode(true)
      copy.dataset.motion = 'false'
      root.style.display = 'none'
      root.after(copy)
    })
    const damaged = await capturePhase(page)
    assert.ok(!damaged.equals(intact))
    await page.evaluate(() => {
      const root = document.querySelector('main')
      root.nextElementSibling.remove()
      change('damaged', false)
      root.style.display = ''
    })
    assert.equal(await page.evaluate(() => document.getAnimations().length), 0)
    assert.ok(damaged.equals(await capturePhase(page)))
    const sprout = await page.evaluate(() => {
      change('repairing')
      finish()
      return measure(window.sprout).a
    })
    assert.ok(sprout > 0.1 && sprout < 0.7)
    const repairing = await capturePhase(page)
    assert.ok(!repairing.equals(damaged))
    const mature = await page.evaluate(() => {
      change('restored')
      const moves = document.getAnimations()
      for (const a of moves) {
        a.pause()
        a.currentTime = 570
      }
      const halfway = measure(sprout).a
      finish()
      return [halfway, measure(sprout).a]
    })
    assert.ok(mature[0] > sprout && mature[0] < mature[1])
    const restored = await capturePhase(page)
    assert.ok(!restored.equals(repairing) && !restored.equals(intact))
    // A correction that arrives during a second felling should retarget
    // the new tree at its current angle instead of remounting it upright.
    const interrupt = await page.evaluate(() => {
      const sapling = sprout.closest('.cg-sapling')
      change('damaged')
      for (const a of document.getAnimations()) {
        a.pause()
        a.currentTime = 380
      }
      const before = measure(sapling).b
      change('repairing')
      const after = measure(sapling).b
      return [before, after]
    })
    assert.ok(Math.abs(interrupt[0]) > 0.05)
    assert.ok(Math.abs(interrupt[0] - interrupt[1]) < 0.01)
    await page.evaluate(() => {
      document.querySelector('main').dataset.motion = 'false'
      change('intact')
    })
    assert.equal(await page.evaluate(() => document.getAnimations().length), 0)
    assert.ok(intact.equals(await capturePhase(page)))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.evaluate(() => {
      document.querySelector('main').dataset.motion = 'true'
      change('restored')
    })
    assert.equal(await page.evaluate(() => document.getAnimations().length), 0)
    assert.ok(restored.equals(await capturePhase(page)))
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    const railway = await page.evaluate(() => {
      route()
      const town = document.querySelector('[data-route="true"]')
      const moves = town.getAnimations({ subtree: true })
      const readLine = () =>
        [...town.querySelectorAll('.cg-tunnel')].map((el) => getComputedStyle(el).clipPath)
      for (const a of moves) {
        a.pause()
        a.currentTime = 240
      }
      const startOpacity = Number(getComputedStyle(town).opacity)
      const before = readLine()
      for (const a of moves) a.currentTime = 690
      const midOpacity = Number(getComputedStyle(town).opacity)
      const first = readLine()
      const assembled = [...town.querySelectorAll('.cg-enter,.cg-ground')].every(
        (el) => Number(getComputedStyle(el).opacity) === 1,
      )
      const parts = moves.filter((a) => a.effect.target.matches('.cg-tunnel'))
      const fade = moves.find((a) => a.effect.target === town && a.transitionProperty === 'opacity')
      const count = moves.filter((a) => a.effect.target.matches('.cg-enter,.cg-ground')).length
      finish()
      return {
        before, startOpacity, midOpacity,
        first,
        last: readLine(),
        assembled,
        count,
        fade: !!fade,
        delays: parts.map((a) => a.effect.getTiming().delay),
      }
    })
    assert.ok(railway.fade && railway.assembled)
    assert.equal(railway.count, 0)
    assert.ok(railway.startOpacity > 0 && railway.startOpacity < .6)
    assert.ok(railway.midOpacity > .85 && railway.midOpacity < 1)
    assert.equal(new Set(railway.before).size, 1)
    assert.deepEqual(railway.delays.map(Math.round), [540, 870, 1200])
    assert.notEqual(railway.first[0], railway.first[1])
    assert.equal(railway.first[1], railway.first[2])
    assert.equal(new Set(railway.last).size, 1)
  },
)
