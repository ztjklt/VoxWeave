import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { chromium } from 'playwright-core'
import { build } from 'vite'

const executablePath = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

async function mountPlate(page) {
  const input = resolve('tests/virtual-wetland-art.jsx')
  const source = `
    import React from 'react'
    import { flushSync } from 'react-dom'
    import { createRoot } from 'react-dom/client'
    import { WetlandPlate } from '../src/WetlandPlate.jsx'
    import { freezeStory } from '../src/StoryScene.jsx'
    const root = createRoot(document.querySelector('main'))
    window.freezeStory = freezeStory
    window.paint = ({ visit = 0, ...props }) => flushSync(() => root.render(<WetlandPlate key={visit} enter {...props} />))
  `
  const { output } = await build({
    envFile: false,
    configFile: false,
    logLevel: 'error',
    plugins: [{
      name: 'wetland-art-test',
      resolveId: id => id === input ? input : null,
      load: id => id === input ? source : null,
    }],
    build: { write: false, rollupOptions: { input } },
  })
  await page.setContent('<style>body{margin:0;background:#faf9f2}main{width:320px;height:212px}</style><main class="field-root"></main>')
  await page.addStyleTag({ content: output.find(asset => asset.fileName.endsWith('.css')).source })
  await page.addScriptTag({ content: output.find(asset => asset.type === 'chunk').code })
}

// Count visibly changed pixels at the audience thumbnail size. A CSS rule
// on a path painted behind opaque ground must not pass the risk checks.
async function changedPixels(page, before, after, area) {
  const images = [before, after].map(png => 'data:image/png;base64,' + png.toString('base64'))
  return page.evaluate(async ({ images, area }) => {
    const pixels = await Promise.all(images.map(async src => {
      const img = new Image()
      img.src = src
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = img.width
      canvas.height = img.height
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, 0, 0)
      return ctx.getImageData(...area).data
    }))
    let changed = 0
    for (let i = 0; i < pixels[0].length; i += 4) {
      if ([0, 1, 2].some(c => Math.abs(pixels[0][i + c] - pixels[1][i + c]) > 24)) changed++
    }
    return changed
  }, { images, area })
}

test('完好岸线的口头补种承诺只渐绘测量虚线和计划旗', {
  skip: !existsSync(executablePath) && 'Set CHROME_BIN to test wetland artwork',
}, async t => {
  const browser = await chromium.launch({ executablePath })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 212 }, reducedMotion: 'no-preference' })
  await mountPlate(page)
  const paint = props => page.evaluate(p => window.paint({ enter: false, ...p }), props)
  const plan = { signal: 'plan', plan: 'plant' }
  const bank = page.locator('.wet-bank-plan')
  await paint({})
  const before = await page.screenshot()
  await paint(plan)
  const draw = await bank.locator('.wet-survey').evaluate(path => {
    const animation = path.getAnimations().find(a => a.animationName === 'wet-unveil')
    animation.pause()
    animation.currentTime = 410
    return parseFloat(getComputedStyle(path).strokeDashoffset)
  })
  assert.ok(draw > 0 && draw < 1, 'measurement line is partway across the bank')
  assert.equal(await bank.locator('.wet-flag').count(), 2)
  await page.evaluate(() => document.getAnimations().forEach(a => a.finish()))
  const after = await page.screenshot()
  assert.ok(await changedPixels(page, before, after, [140, 130, 70, 36]) > 140, 'visible at audience thumbnail size')
  assert.equal(await changedPixels(page, before, after, [0, 0, 320, 130]), 0, 'the forest stays intact')
  for (const selector of ['.wet-stump', '.wet-sapling', '[data-cut=yes] .wet-plan-mark']) {
    assert.ok(await page.locator(selector).evaluateAll(nodes => nodes.every(n => getComputedStyle(n).opacity === '0')))
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await paint({ ...plan, visit: 1 })
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0)
  assert.ok(after.equals(await page.screenshot()))
  await paint({ ...plan, motion: false })
  assert.ok(after.equals(await page.screenshot()))
  const archived = await page.evaluate(() => {
    const copy = document.createElement('div')
    copy.innerHTML = '<figure class="story-scene" data-node="point"></figure>'
    copy.firstChild.append(document.querySelector('.wet-plate').cloneNode(true))
    window.freezeStory(copy, { stories: new Map([['point', { trees: 'intact', plan: 'plant' }]]) })
    return copy.querySelectorAll('.wet-bank-plan').length
  })
  assert.equal(archived, 0)
  for (const props of [{ plan: 'keep' }, {}, { ...plan, trees: 'damaged' }]) {
    await paint(props)
    assert.equal(await bank.count(), 0)
  }
})

test('湿地分句成画，局部风险和补种在缩图、动效完成与静态模式下均可辨认', {
  skip: !existsSync(executablePath) && 'Set CHROME_BIN to test wetland artwork',
  timeout: 60000,
}, async t => {
  const browser = await chromium.launch({ executablePath })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 212 }, reducedMotion: 'no-preference' })
  await mountPlate(page)
  const paint = props => page.evaluate(p => window.paint(p), props)
  const finish = () => page.evaluate(() => {
    const moves = document.getAnimations()
    for (const a of moves) a.finish()
    return moves.length
  })
  const style = (selector, property) => page.locator(selector).first().evaluate((el, p) => getComputedStyle(el)[p], property)
  const shot = () => page.screenshot()
  const still = async props => {
    await paint({ ...props, motion: false })
    return shot()
  }
  const intact = await still({})
  const site = { site: 'damaged' }
  const water = { ...site, water: 'damaged' }
  const damage = { ...water, trees: 'damaged' }
  const planting = { ...damage, signal: 'plan', plan: 'plant' }
  const repair = { water: 'repairing', trees: 'repairing', site: 'repairing' }
  const restored = { water: 'restored', trees: 'restored', site: 'restored' }
  const leftBank = [16, 18, 152, 133]
  const rightForest = [223, 58, 65, 52]

  for (const impact of ['water', 'trees', 'site']) {
    const mark = await still({ signal: 'risk', impact })
    assert.ok(await changedPixels(page, intact, mark, leftBank) > 100, impact + ' risk at audience size')
    assert.equal(await style('.wet-brown', 'opacity'), '0')
    assert.equal(await style('.wet-stump', 'opacity'), '0')
    if (impact !== 'site') assert.equal(await changedPixels(page, intact, mark, rightForest), 0)
    assert.equal(await style('.wet-water-risk', 'opacity'), impact === 'water' ? '1' : '0')
    assert.equal(await style('.wet-tree-risk', 'opacity'), impact === 'trees' ? '1' : '0')
  }

  const siteFrame = await still(site)
  assert.ok(await changedPixels(page, intact, siteFrame, leftBank) > 100)
  assert.equal(await style('.wet-mud-plug', 'opacity'), '0')
  assert.equal(await style('.wet-wader', 'opacity'), '1')
  assert.equal(await style('[data-cut=yes] .wet-crown', 'transform'), 'none')
  const waterFrame = await still(water)
  assert.ok(await changedPixels(page, siteFrame, waterFrame, [43, 118, 20, 16]) > 12, 'inlet and cut face')
  assert.equal(await style('.wet-channel', 'strokeDashoffset'), '0px')
  assert.equal(await style('.wet-stump', 'opacity'), '0')
  const cutFrame = await still(damage)
  assert.ok(await changedPixels(page, waterFrame, cutFrame, leftBank) > 1000)
  assert.equal(await changedPixels(page, intact, cutFrame, rightForest), 0)
  const planFrame = await still(planting)
  assert.ok(await changedPixels(page, cutFrame, planFrame, leftBank) > 70)
  assert.equal(await style('.wet-sapling', 'opacity'), '0')

  await paint(planting)
  await finish()
  await paint(repair)
  const growth = await page.evaluate(() => {
    const sapling = document.querySelector('.wet-sapling')
    const move = sapling.getAnimations().find(a => a.transitionProperty === 'transform')
    move.pause()
    move.currentTime = 700
    return new DOMMatrix(getComputedStyle(sapling).transform).a
  })
  assert.ok(growth > .25 && growth < 1)
  // Turning motion off during growth must immediately give the final drawing.
  const repairFrame = await still(repair)
  assert.equal(await style('.wet-sapling', 'opacity'), '1')
  assert.equal(await style('.wet-inlet-wader', 'opacity'), '0')
  assert.ok(await changedPixels(page, planFrame, repairFrame, leftBank) > 500)

  // Reuse one mounted plate, as the stage does during speech and replay seeks.
  for (const state of [restored, { signal: 'risk', impact: 'site' }, damage, repair, planting, restored]) {
    await paint(state)
    assert.ok(await finish() > 0)
    const animated = await shot()
    const staticFrame = await still(state)
    assert.ok(animated.equals(staticFrame), 'animated vs static ' + JSON.stringify(state))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await paint(state)
    assert.equal(await finish(), 0)
    assert.ok((await shot()).equals(staticFrame), 'reduced vs static ' + JSON.stringify(state))
    await page.emulateMedia({ reducedMotion: 'no-preference' })
  }
  assert.ok((await still(restored)).equals(intact))

  const flights = () => page.evaluate(() => document.getAnimations().filter(a => a.animationName === 'wet-flight').length)
  await paint({ ...site, enter: false })
  assert.equal(await flights(), 0)
  await paint({ ...water, enter: false })
  assert.equal(await flights(), 2)
  const startFill = await page.evaluate(() => {
    for (const animation of document.getAnimations()) {
      animation.pause()
      animation.currentTime = 130
    }
    const css = s => getComputedStyle(document.querySelector(s))
    return [
      Number(css('.wet-side-trace').opacity),
      parseFloat(css('.wet-side-trace path').strokeDashoffset),
      parseFloat(css('.wet-channel').strokeDashoffset),
    ]
  })
  assert.ok(startFill[0] > .12 && startFill[1] > 0 && startFill[1] < 1 && startFill[2] > 1,
    'even a single complete ASR verb draws the river before earth covers it')
  await finish()
  assert.equal(await style('.wet-side-trace', 'opacity'), '0')
  await paint({ ...damage, enter: false })
  assert.equal(await flights(), 0)
  await paint({ ...damage, enter: false, visit: 1 })
  assert.equal(await finish(), 0, 'return directly to the damaged view')
  assert.ok((await shot()).equals(cutFrame))
})
