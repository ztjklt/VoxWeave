import test from 'node:test'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { build } from 'vite'
import { chromium } from 'playwright-core'

const executablePath = process.env.CHROME_BIN
test('排除原图仍能本机预览，恢复不主动弹窗，换档不继承旧预览', {
  skip: !executablePath && 'Set CHROME_BIN to run Chromium interactions',
  timeout: 30000,
}, async (t) => {
  const entry = resolve('tests/virtual-grant.jsx')
  const source = `
    import React, { useState } from 'react'
    import { createRoot } from 'react-dom/client'
    import { PresentationGrant } from '../src/PresentationGrant.jsx'
    import { reviewProposal, reviewedPlan, toggleProposal } from '../src/presentationGrant.js'
    import { recommendedCards } from '../src/recommendedCards.js'
    import { preparePresentation } from '../src/presentationMaterials.js'
    import '../src/style.css'
    function make(color) {
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = color
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      return { id: 'sample', title: '折线方向图', keywords: '', src: canvas.toDataURL(), visibility: 'private' }
    }
    const a = make('#163b38')
    const b = make('#db6931')
    const plan = doc => ({ terms: new Set(), cards: recommendedCards(doc) })
    const cases = [a, b, a].map(card => {
      const doc = preparePresentation({ cards: [card] })
      return reviewProposal(doc, plan(doc))
    })
    function Panel() {
      const [review, update] = useState(cases[0])
      const { doc } = review
      window.switchDoc = i => update(cases[i])
      return <PresentationGrant id="proof" doc={doc} review={review} preparing speech="local"
        plan={reviewedPlan(review, plan(doc))}
        toggleOne={(group, i) => update(toggleProposal(review, group, i))}/>
    }
    createRoot(document.querySelector('main')).render(<Panel/>)
  `
  const { output } = await build({
    configFile: false, envFile: false, publicDir: false, mode: 'desktop', logLevel: 'error',
    plugins: [{
      name: 'grant-preview',
      resolveId: id => id === entry ? entry : null,
      load: id => id === entry ? source : null,
    }],
    build: { write: false, rollupOptions: { input: entry, output: { inlineDynamicImports: true } } },
  })
  const js = output.find(o => o.type === 'chunk').code
  const css = output.find(o => o.fileName?.endsWith('.css')).source
  const browser = await chromium.launch({ executablePath })
  t.after(() => browser.close())
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  page.setDefaultTimeout(3000)
  const url = 'https://zhiyu.test/public-export'
  const html = '<!doctype html><meta charset="utf-8"><style>' + css + '</style><main></main>' +
    '<script type="module">' + js.replace(/<\/script/giu, '<\\/script') + '</script>'
  await page.route('**/*', route => route.request().url() === url &&
    route.request().resourceType() === 'document'
    ? route.fulfill({ contentType: 'text/html', body: html,
        headers: { 'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:" } })
    : route.abort())
  await page.goto(url)
  const button = name => page.getByRole('button', { name, exact: true })
  const preview = button('预览原图 折线方向图')
  const image = page.locator('dialog[open] img.pd-original')
  const change = async i => {
    await page.evaluate(n => window.switchDoc(n), i)
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))))
    assert.equal(await page.locator('dialog[open]').count(), 0)
  }
  await page.locator('summary').click()
  await button('排除原图 折线方向图').click()
  await preview.press('Enter')
  const first = await image.getAttribute('src')
  await button('关闭原图预览').click()
  assert.match(await page.locator('summary').innerText(), /已排除 1 项/u)
  await button('恢复原图 折线方向图').click()
  assert.equal(await page.locator('dialog[open]').count(), 0)
  await preview.click()
  assert.equal(await image.getAttribute('src'), first)
  await change(1) // Same name and id, different pixels.
  await preview.click()
  assert.notEqual(await image.getAttribute('src'), first)
  await change(0)
  await preview.click()
  assert.equal(await image.getAttribute('src'), first)
  await change(2) // Different document sharing the exact same card.
  await change(0)

  // Text-only zoom, with the shortest supported phone layout kept fixed.
  await page.setViewportSize({width: 320, height: 620})
  await page.addStyleTag({ content:
    '.pd-view-head strong { font-size: 32px } .pd-view-head button { font-size: 28px }' +
    ' .pd-view-sheet p { font-size: 24px }',
  })
  await preview.press('Enter')
  for (const label of ['放大', '适应窗口']) {
    await button(label).waitFor()
    assert.ok(await page.locator('.pd-view-sheet').evaluate(sheet => {
      const buttons = [...sheet.querySelectorAll('.pd-view-head button')]
      return sheet.scrollWidth <= sheet.clientWidth + 1 && buttons.length === 2 && buttons.every(button => {
        const box = button.getBoundingClientRect()
        return box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight &&
          button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
      })
    }), label)
    await button(label).click()
  }
  await page.keyboard.press('Escape')
  await image.waitFor({ state: 'detached' })
  assert.ok(await preview.evaluate(control => document.activeElement === control))
})
