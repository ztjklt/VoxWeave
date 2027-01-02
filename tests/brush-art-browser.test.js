import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { build } from 'vite'
import { chromium } from 'playwright-core'

const executablePath =
  process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

// A solid source makes a diagonal paint edge distinguishable from a fade.
// Use the production Artwork and a real CSS mask, with no external media.
async function pageSource() {
  const entry = resolve('tests/virtual-brush.jsx')
  const source = `
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Artwork } from '../src/Media.jsx'
import { observeDrawing } from '../src/fieldDrawing.js'
window.beginDrawing=()=>{
  const root=document.querySelector('.field-root')
  const drawing=observeDrawing(root, root)
  const point={id:'n',x:0,y:0,w:240,h:180}
  const world={activeId:'n',byId:new Map([['n',point]])}
  drawing.camera({world,view:{x:0,y:0},width:240,height:180,scale:1,settled:true})
  window.endDrawing=()=>drawing.stop()
}
const canvas=document.createElement('canvas')
canvas.width=canvas.height=16
canvas.getContext('2d').fillRect(0,0,16,16)
const png=canvas.toDataURL()
const root=createRoot(document.getElementById('app'))
window.show=(src=png,motion=true,photo=png)=>root.render(
  <main className="app">
    <div className="viewport">
      <div className="field-root" data-motion={String(motion)}>
        <div className="field-node" data-id="n">
          <Artwork src={src} alt="" fieldClass="field-art" visuals={{motion}} />
        </div>
      </div>
      <Artwork src={photo} alt="photo" visuals={{motion}} />
    </div>
    <aside><Artwork src={png} alt="preview" visuals={{motion}} /></aside>
  </main>)
show()`
  const { output } = await build({
    configFile: false,
    envFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'brush-test',
        resolveId: (id) => (id === entry ? entry : null),
        load: (id) => (id === entry ? source : null),
      },
    ],
    build: { write: false, rollupOptions: { input: entry } },
  })
  return (
    '<!doctype html><meta charset="utf-8"><style>body{margin:0}img{display:block;width:240px;height:180px}</style><div id="app"></div>' +
    output
      .map((a) =>
        a.type === 'chunk'
          ? '<script type="module">' + a.code + '</script>'
          : '<style>' + a.source + '</style>',
      )
      .join('')
  )
}

test(
  '逐笔上色只用于演示中的原图，等待镜头、静态副本与减少动态效果均可直达成品',
  {
    skip: !existsSync(executablePath) && 'Set CHROME_BIN to run Chromium interactions',
    timeout: 30000,
  },
  async (t) => {
    const browser = await chromium.launch({ executablePath })
    t.after(() => browser.close())
    const html = await pageSource()
    const p = await browser.newPage()
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    await p.route('**/*', (r) => r.fulfill({ body: html, contentType: 'text/html' }))
    await p.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
    await p.clock.pauseAt(new Date('2026-01-01T00:00:30Z'))
    await p.goto('http://127.0.0.1:8312/')
    await p.locator('.viewport > img[data-brushing]').waitFor()
    assert.equal(await p.locator('aside [data-brushing], .field-art[data-brushing]').count(), 0)
    await p.evaluate(() => beginDrawing())
    await p.clock.fastForward(120)
    await p.locator('.field-art[data-brushing]').waitFor()
    assert.equal(
      await p.evaluate(
        () =>
          new Set(
            [...document.querySelectorAll('img[data-brushing]')].map((el) => getComputedStyle(el).maskImage),
          ).size,
      ),
      2,
    )
    assert.equal(
      await p.evaluate(() => {
        const copy = document.querySelector('.field-root').cloneNode(true)
        copy.dataset.motion = 'false'
        document.querySelector('.viewport').append(copy)
        const mask = getComputedStyle(copy.querySelector('.field-art')).maskImage
        copy.remove()
        return mask
      }),
      'none',
    )
    await p.evaluate(() =>
      document.getAnimations().forEach((a) => {
        a.pause()
        a.currentTime = 870
      }),
    )
    const png = await p.screenshot({ clip: { x: 0, y: 0, width: 240, height: 180 } })
    const corners = await p.evaluate(
      async (src) => {
        const img = new Image()
        img.src = src
        await img.decode()
        const c = document.createElement('canvas')
        c.width = img.width
        c.height = img.height
        const ctx = c.getContext('2d')
        ctx.drawImage(img, 0, 0)
        return [
          [20, 20],
          [20, 72],
          [220, 72],
          [220, 170],
        ].map(([x, y]) => ctx.getImageData(x, y, 1, 1).data[0])
      },
      'data:image/png;base64,' + png.toString('base64'),
    )
    assert.ok(
      corners[0] < 5 && corners[1] < 25 && corners[2] > 230 && corners[3] > 250,
      JSON.stringify(corners),
    )
    await p.clock.fastForward(3000)
    assert.equal(await p.locator('.brush-guide, img[data-brushing]').count(), 0)
    // Delay a real image response. A growing JPEG must never be visible
    // between mounting the img node and starting the production brush.
    let deliver
    const delayed = new Promise((resolve) => { deliver = resolve })
    await p.route('**/late.png', async (route) => {
      await delayed
      await route.fulfill({ body: png, contentType: 'image/png' })
    })
    await p.evaluate(() => show(undefined, true, '/late.png'))
    const waiting = p.locator('.viewport > img[data-brush-wait]')
    await waiting.waitFor({ state: 'attached' })
    assert.equal(await waiting.evaluate((img) => getComputedStyle(img).visibility), 'hidden')
    assert.equal(await p.locator('aside [data-brush-wait]').count(), 0)
    deliver()
    await p.locator('.viewport > img[data-brushing=stage]').waitFor()
    assert.equal(await waiting.count(), 0)
    await p.clock.fastForward(3000)
    // Artwork replaces a failed image immediately. Observe the actual
    // failing node before React removes it, then verify both brush cleanup
    // and the public fallback in the same render.
    await p.evaluate(() => {
      window.failedBrush = {}
      document.addEventListener('error', ({ target }) => {
        if (!(target instanceof HTMLImageElement) || !target.src.endsWith('base64,broken')) return
        if (target.matches('.viewport > img')) window.failedBrush.photo = target
        if (target.matches('.field-art')) window.failedBrush.field = target
      }, true)
      show(undefined, true, 'data:image/png;base64,broken')
    })
    await p.waitForFunction(() => {
      const photo = window.failedBrush.photo
      return photo?.complete && !photo.naturalWidth && !photo.hasAttribute('data-brush-wait') &&
        !photo.isConnected && document.querySelector('.viewport > span')?.textContent === 'photo'
    })
    assert.equal(await p.locator('.viewport > img, .brush-guide, [data-brush-wait]').count(), 0)
    await p.evaluate(() => show(undefined, false))
    await p.locator('.viewport > img[src^="data:image/png"]:not([src$="broken"])').waitFor()
    assert.equal(await p.locator('[data-brush-wait], .brush-guide').count(), 0)
    await p.evaluate(() => show())
    await p.locator('.viewport > img[data-brushing=stage]').waitFor()
    await p.clock.fastForward(3000)
    await p.evaluate(() => {
      endDrawing()
      show('data:image/png;base64,broken')
    })
    await p.waitForFunction(() => {
      const field = window.failedBrush.field
      return field?.complete && !field.naturalWidth && !field.isConnected &&
        !field.hasAttribute('data-brushing') && !field.hasAttribute('data-brush-wait')
    })
    assert.equal(await p.locator('.field-art').count(), 0)
    assert.equal(await p.locator('.field-node').textContent(), '')
    await p.evaluate(() => beginDrawing())
    await p.clock.fastForward(200)
    assert.equal(await p.locator('.brush-guide').count(), 0)
    await p.evaluate(() => endDrawing())
    await p.emulateMedia({ reducedMotion: 'reduce' })
    await p.evaluate(() => show('data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='))
    await p.locator('.field-art[src^="data:image/png"]').waitFor()
    assert.equal(await p.locator('.brush-guide').count(), 0)
    assert.deepEqual(errors, [])
  },
)
