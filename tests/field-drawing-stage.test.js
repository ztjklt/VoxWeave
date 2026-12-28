import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { build } from 'vite'
import { chromium } from 'playwright-core'

const executablePath =
  process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
test(
  '长句配图保留字图间距，回提只划公开文字，撤回和回访不重复落笔',
  {
    skip: !existsSync(executablePath) && 'Set CHROME_BIN for Chromium tests',
    timeout: 45000,
  },
  async (t) => {
    const entry = resolve('tests/virtual-drawing-stage.jsx')
    const source = `
    import React from 'react'
    import { createRoot } from 'react-dom/client'
    import { InfiniteStage } from '../src/InfiniteStage.jsx'
    import { stabilizeField } from '../src/fieldLayout.js'
    const root=createRoot(document.querySelector('main'))
    let revision=0
    window.change=(term,text='通过公众参与，才能一起讨论城市发展往哪走的最好答案')=>{
      const graph=stabilizeField({engineVersion:2,title:'城市规划',theme:'ink',revision:++revision,
        activeId:'answer',shortFocus:'answer',shortLabel:term,
        branches:[{id:'town',label:'城市发展',arc:true,groups:[{id:'policy',label:'市民意见',items:[
          {id:'tradeoff',role:'claim',text:'了解当地街坊的想法',cue:3},
          {id:'answer',role:'claim',sceneLabel:'结论',text,cue:6}
        ]}]}],links:[]})
      root.render(<InfiniteStage motion graph={graph}/>)
    }
    window.passes=0
    const observer=new MutationObserver(changes=>{
      for(const {target} of changes)
        if(target.dataset.id==='answer' && target.dataset.drawing==='play') window.passes++
    })
    observer.observe(document.body,{subtree:true,attributeFilter:['data-drawing']})
    change()
  `
    const { output } = await build({
      configFile: false,
      envFile: false,
      logLevel: 'error',
      plugins: [
        {
          name: 'stage-drawing-test',
          resolveId: (id) => (id === entry ? entry : null),
          load: (id) => (id === entry ? source : null),
        },
      ],
      build: { write: false, rollupOptions: { input: entry }, cssCodeSplit: false },
    })
    const browser = await chromium.launch({ executablePath })
    t.after(() => browser.close())
    const p = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      reducedMotion: 'no-preference',
    })
    p.setDefaultTimeout(6000)
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    await p.route('**/*', (r) => r.abort())
    await p.setContent('<!doctype html><meta charset="utf-8"><main></main>')
    await p.addStyleTag({ content: output.find((n) => n.fileName.endsWith('.css')).source })
    await p.addScriptTag({ type: 'module', content: output.find((n) => n.isEntry).code })
    const answer = p.locator('.field-node[data-id="answer"]')
    const illustration = answer.locator('[data-motif="meeting"] svg')
    await illustration.waitFor()
    await p.waitForFunction(() => window.passes === 1)
    assert.equal(await illustration.evaluate((el) => getComputedStyle(el).overflow), 'hidden')
    for (const width of [1440, 1024, 640]) {
      await p.setViewportSize({ width, height: Math.round(width * 0.625) })
      const gap = await answer.evaluate(
        (el) =>
          el.querySelector('.field-panorama').getBoundingClientRect().left -
          el.querySelector('strong').getBoundingClientRect().right,
      )
      assert(gap > 0, 'no overlap at ' + width)
    }
    const title = await answer.locator('strong').innerText()
    await p.evaluate(() => change('公众参与'))
    await answer.locator('.field-spoken').waitFor()
    assert.equal(await answer.locator('.field-spoken').textContent(), '公众参与')
    assert.equal(await answer.locator('strong').innerText(), title)
    await p.locator('.field-mention').waitFor()
    await p.evaluate(() => change('未公开的草稿'))
    await p.locator('.field-mention').waitFor({ state: 'detached' })
    assert.equal(await p.locator('.field-spoken').count(), 0)
    assert.doesNotMatch(await p.locator('body').innerText(), /未公开的草稿/)
    await p.waitForFunction(() => !document.querySelector('[data-id="answer"][data-drawing]'))
    await p.evaluate(() => change('公众参与'))
    await answer.locator('.field-spoken').waitFor()
    assert.equal(await answer.getAttribute('data-drawing'), null)
    assert.equal(await p.evaluate(() => window.passes), 1)
    await p.evaluate(() => change('公众参与', '保留市民意见'))
    await illustration.waitFor({ state: 'detached' })
    assert.doesNotMatch(await p.locator('body').innerText(), /公众参与/)
    assert.deepEqual(errors, [])
  },
)
