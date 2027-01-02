import assert from 'node:assert/strict'
import test from 'node:test'
import { resolve } from 'node:path'
import { build } from 'vite'
import { chromium } from 'playwright-core'

const executablePath = process.env.CHROME_BIN
test('收起时能定位未选原图。放大不授权，单独选用不改变其他图片', {
  skip: !executablePath && 'Set CHROME_BIN to run the image review interactions',
  timeout: 30000,
}, async t => {
  const entry = resolve('tests/virtual-originals.jsx')
  const source = `
    import React, {useState} from 'react'
    import {createRoot} from 'react-dom/client'
    import {flushSync} from 'react-dom'
    import {ModalLayer} from '../src/ModalLayer.jsx'
    import {PresentationPanel} from '../src/PresentationPanel.jsx'
    import {preparePresentation} from '../src/presentationMaterials.js'
    import {safePresentation} from '../src/presentation.js'
    import {styleTokens} from '../src/visualSystem.js'
    import '../src/style.css'
    import '../src/polish.css'
    import '../src/artModes.css'
    import '../src/ai.css'
    import '../src/visuals.css'
    import '../src/desktop.css'
    import '../src/home.css'
    import '../src/systems.css'
    import '../src/ink.css'
    import '../src/inkPanels.css'
    import '../src/inkStage.css'
    import '../src/presenter.css'
    function picture(id,title,reason,caption) {
      const canvas=document.createElement('canvas')
      canvas.width=720
      canvas.height=410
      const ctx=canvas.getContext('2d')
      ctx.fillStyle='#f8f5ea'
      ctx.fillRect(0,0,720,410)
      ctx.fillStyle='#215345'
      ctx.font='bold 34px sans-serif'
      ctx.fillText(title,42,68)
      for(let i=0;i<5;i++){
        ctx.fillStyle=i===2?'#c47745':'#458873'
        ctx.fillRect(46+i*128,302-i*35,88,45+i*35)
      }
      ctx.font='16px sans-serif'
      ctx.fillStyle='#3a463a'
      ctx.fillText(caption||'示意图',42,380)
      return {id,title,keywords:'',src:canvas.toDataURL(),visibility:'private',reviewReason:reason}
    }
    const cards=[picture('a','人行步道图'),picture('b','分层采光图','unclear','按季节记录 · 小字说明'),
      picture('c','橱窗构造图','sensitive','请勿上屏'),picture('d','雨水利用图')]
    const original=preparePresentation({outline:'新展厅的采光和走道。',cards})
    window.changedSource=picture('b','分层采光图','unclear','另一份文件').src
    const host=createRoot(document.querySelector('main'))
    const show=()=>host.render(<div {...styleTokens('ink')} className="app is-ink motion-off mac-studio"><Example/></div>)
    function Example() {
      const [doc,setDoc]=useState(original), [draft,setDraft]=useState(''), [busy,wait]=useState('')
      window.replaceDoc=value=>flushSync(()=>setDoc(value))
      window.current=doc
      return <ModalLayer label="演讲资料" close={()=>{}}>
        <section className="dialog image-picker" data-pane="presentation">
          <div className="side-title"><h2>演讲资料</h2></div>
          <div className="tabs"><button type="button" className="chosen">备用文档</button></div>
          <PresentationPanel doc={doc} change={setDoc} draft={draft} setDraft={setDraft}
            busy={busy} wait={wait} manualHints="" speech="local" preparing
            save={doc=>{window.saved=safePresentation(doc)}}/>
        </section>
      </ModalLayer>
    }
    flushSync(show)
  `
  const {output} = await build({
    mode:'desktop', configFile:false, envFile:false, publicDir:false, logLevel:'error',
    plugins:[{name:'review-card', resolveId:id=>id===entry?entry:null, load:id=>id===entry?source:null}],
    build:{write:false, rollupOptions:{input:entry,output:{inlineDynamicImports:true}}},
  })
  const js = output.find(f => f.type === 'chunk').code
  const css = output.find(f => f.fileName.endsWith('.css')).source
  const browser = await chromium.launch({executablePath})
  t.after(() => browser.close())
  const page = await browser.newPage({viewport:{width:480,height:700}, reducedMotion:'reduce'})
  page.setDefaultTimeout(2500)
  const url = 'http://127.0.0.1:8276/public-export'
  let served = false
  const body = '<!DOCTYPE html><meta charset="utf-8"><style>' + css + '</style><main></main>' +
    '<script type="module">' + js.replace(/<\/script/giu, '<\\/script') + '</script>'
  await page.route('**/*', route => {
    const request = route.request()
    if (served || request.resourceType() !== 'document' || request.url() !== url) return route.abort()
    served = true
    return route.fulfill({contentType:'text/html', body, headers:{
      'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; worker-src 'none'",
      'Permissions-Policy':'microphone=(), camera=(), geolocation=(), display-capture=(), payment=()',
    }})
  })
  await page.goto(url)
  await page.locator('.pd-result').waitFor()
  const preview = page.locator('dialog[open].pd-image-view')
  const rows = page.locator('.pd-images .pd-row')
  const link = page.locator('.pd-review-images')
  const state = () => page.evaluate(() => window.current.cards.map(c => c.visibility))
  const before = await state()
  assert.equal(await rows.count(),0)
  assert.equal(await link.count(),1)
  assert.doesNotMatch(await link.innerText(),/分层采光|橱窗构造/)
  await link.press('Enter')
  assert.equal(await rows.count(),2)
  const first = rows.first()
  assert.match(await first.innerText(),/文字把握不足|文字不清/)
  assert.match(await rows.last().innerText(),/限用|敏感/)
  const open = first.getByRole('button',{name:'查看原图 分层采光图'})
  await open.press('Enter')
  await preview.getByRole('button',{name:'放大'}).click()
  assert.equal(await preview.locator('[data-large=true]').count(),1)
  await page.keyboard.press('Escape')
  await preview.waitFor({state:'detached'})
  assert.deepEqual(await state(),before)
  await first.getByLabel('展示权限').selectOption('auto')
  assert.deepEqual(await state(),['private','auto','private','private'])
  await open.click()
  await page.evaluate(() => {
    const next=structuredClone(window.current)
    next.cards[1].src=window.changedSource
    window.replaceDoc(next)
  })
  await preview.waitFor({state:'detached'})
  await page.locator('.pd-details-toggle').click()
  await page.locator('.pd-grant-use').click()
  assert.deepEqual(await page.evaluate(() => window.saved.cards.map(c => [c.visibility, !!c.quickGranted])), [
    ['auto', true], ['auto', false], ['private', false], ['auto', true],
  ])
})
