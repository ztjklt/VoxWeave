import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { build } from 'vite'
import { chromium } from 'playwright-core'

const executablePath =
  process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const entry = resolve('tests/virtual-story-stage.jsx')
const source = `
  import React, {useState} from 'react'
  import {createRoot} from 'react-dom/client'
  import {flushSync} from 'react-dom'
  import {InfiniteStage, saveInfiniteSlice} from '../src/InfiniteStage.jsx'
  import {layoutField, stabilizeField} from '../src/fieldLayout.js'
  import {captionChannel} from '../src/fieldVoice.js'
  const ref=React.createRef(), voice=captionChannel()
  const graph=stabilizeField({
    title:'演讲',engineVersion:2,revision:1,activeId:'cut',theme:'studio',
    branches:[
      {id:'one',label:'滨海湿地',groups:[{id:'d',label:'现场观察',items:[
        {id:'site',text:'滨海湿地已经推平了',cue:1},
        {id:'water',text:'五条河涌给填埋了',cue:1},
        {id:'cut',text:'大概700亩的红树给砍了',cue:1}]}]},
      {id:'two',label:'规划讨论',groups:[{id:'q',label:'公众意见',items:[
        {id:'other',text:'邀请当地居民一起参与讨论',cue:2}]}]}
    ]})
  const root=createRoot(document.querySelector('main'))
  window.show=(id='cut',motion=false,dock=true)=>{
    const next={...graph,activeId:id}
    window.links=layoutField(next).wires.map(({from,to})=>[from,to])
    window.exportSlice=()=>saveInfiniteSlice(next,ref.current)
    flushSync(()=>root.render(<InfiniteStage graph={next} motion={motion}
      apiRef={ref} voiceChannel={voice} captionSpace={dock}/>))
  }
  window.say=(text,extra={})=>voice.receive(text ? {text,serial:4,expires:Date.now()+4950,...extra}:{clear:true})
  window.liveState=(published=false, withdrawn=false)=>{
    const past=structuredClone(graph.branches)
    for (const b of past) for (const g of b.groups) for (const p of g.items) delete p.cue
    if (withdrawn) past[0].groups[0].items.pop()
    if (published) past.push({id:'three',label:'湿地保护承诺',groups:[{id:'plan',label:'保留与补种',items:[
        {id:'r',text:'承诺原地保留三条河涌'},
        {id:'t',text:'计划保留两岸300多亩红树'},
        {id:'p',text:'承诺重建后补种七百亩红树'}]}]})
    const river=published==='river'
    if (river) past.at(-1).groups[0].items.splice(1)
    const next=stabilizeField({...graph,branches:past,activeId:river?'r':published?'p':'other',
      revision:river?30:published?32:withdrawn?33:31,storyOrder:['site','water','cut','other','r','t','p']})
    flushSync(()=>root.render(<InfiniteStage graph={next} motion={true}
      apiRef={ref} voiceChannel={voice} captionSpace={true}/>))
  }
  window.camera=ref
  window.sameSite=(survey)=>{
    const branches=structuredClone(graph.branches)
    for (const b of branches) for (const g of b.groups) for (const p of g.items) delete p.cue
    if (survey) branches.push({id:'bank',label:'现场留存',groups:[{id:'stand',label:'留存情况',items:[
      {id:'a-stream',text:'还有三条原生态的河涌还活着'},
      {id:'a-tree',text:'沿岸有300多亩的红树也还行'}]}]})
    const storyOrder=['site','water','cut',...(survey ? ['a-stream','a-tree'] : [])]
    const next=stabilizeField({...graph,branches,activeId:storyOrder.at(-1),storyOrder,revision:survey?51:50})
    flushSync(()=>root.render(<InfiniteStage graph={next} motion={true}
      apiRef={ref} voiceChannel={voice} captionSpace={true}/>))
  }
  window.policyPost=(both=false)=>{
    const branches=structuredClone(graph.branches)
    const items=[{id:'policy1',text:'2017年国家海洋局规管全国填海规划'}]
    if(both) items.push({id:'policy2',text:'2018年国务院发文加强滨海湿地保护'})
    branches.push({id:'law',label:'政策变化',groups:[{id:'docs',label:'政策变化',items}]})
    const next=stabilizeField({...graph,branches,activeId:items.at(-1).id,revision:both?44:43})
    flushSync(()=>root.render(<InfiniteStage graph={next} motion={true}
      apiRef={ref} voiceChannel={voice} captionSpace={true}/>))
  }
  window.townPost=(activeId='route')=>{
    const branches=structuredClone(graph.branches)
    branches.push({id:'metro',label:'线路规划',groups:[{id:'city',label:'老城区',items:[
      activeId==='town-intro' ? {id:'town-intro',text:'东山口其实是我们广州其中一个跟越秀区齐名的老城区了'}
        : {id:'route',text:'线路会穿过东山口历史文化街区',cue:3}]}]})
    if(activeId==='station') branches.push({id:'action',label:'反馈',groups:[{id:'reply',label:'地铁站的规划',
      items:[{id:'station',text:'它那个地铁站的规划会重新再规划征求公众意见'}]}]})
    const next=stabilizeField({...graph,branches,activeId,revision:activeId==='station'?42:41})
    window.exportSlice=()=>saveInfiniteSlice(next,ref.current)
    flushSync(()=>root.render(<InfiniteStage graph={next} motion={true}
      apiRef={ref} voiceChannel={voice} captionSpace={true}/>))
  }
  window.noticePost=()=>{
    const rows=['在这个时间点部门是必须把他相关的文件、地图、数据公开','而且得邀请公众去给意见','他也一定会回馈']
    const items=rows.map((text,i)=>({text,role:'claim',id:'time'+i}))
    items[2].readTogether=items.map(p=>p.id)
    const branches=[{id:'notice',label:'公众参与时间点',groups:[{id:'notice-body',label:'',items}]}]
    const next=stabilizeField({...graph,branches,activeId:'time2',revision:60})
    flushSync(()=>root.render(<InfiniteStage graph={next} motion={true}
      apiRef={ref} voiceChannel={voice} captionSpace={true}/>))
  }
  window.show()
`

test(
  '投影临时编号跟随口述，导出只保留已发布状态，转场和回访不挪动字幕',
  {
    skip: !existsSync(executablePath) && 'Set CHROME_BIN to test the live stage',
    timeout: 65000,
  },
  async (t) => {
    const { output } = await build({
      configFile: false,
      envFile: false,
      logLevel: 'error',
      plugins: [
        {
          name: 'story-test',
          resolveId: (id) => (id === entry ? entry : null),
          load: (id) => (id === entry ? source : null),
        },
      ],
      build: { write: false, rollupOptions: { input: entry }, minify: false },
    })
    const browser = await chromium.launch({ executablePath })
    t.after(() => browser.close())
    const p = await browser.newPage({ viewport: { width: 1240, height: 780 } })
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    await p.route('**/*', (r) => r.abort())
    await p.setContent('<!DOCTYPE html><meta charset=utf-8><style>body{margin:0}</style><main></main>')
    await p.addStyleTag({ content: output.find((x) => x.fileName.endsWith('.css')).source })
    await p.addScriptTag({ type: 'module', content: output.find((x) => x.type === 'chunk').code })
    const shot = async () => {
      const [d] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => window.exportSlice())])
      return readFileSync(await d.path())
    }
    await p.locator('.field-layer[data-lens=story]').waitFor({ state: 'attached' })
    await p.locator('.wet-plate[data-trees=damaged][data-water=damaged]').waitFor()
    assert.equal(await p.locator('[data-pair=scene-line]:visible').count(), 3)
    const published = await shot()
    const say = (text, extra) => p.evaluate(([text, extra]) => window.say(text, extra), [text, extra])
    await say('部门口头承诺三条河涌原地保留，两岸的300多亩红树也会保留。之后答应补种700亩红树。', {
      final: true,
    })
    await p.locator('.wet-plate[data-plan=plant]').waitFor()
    const items = await p.locator('.story-preview li').allTextContents()
    assert.equal(items.length, 3)
    assert.match(items.at(-1), /补种700亩红树/u)
    assert.ok(
      await p
        .locator('.wet-sapling')
        .first()
        .evaluate((n) => getComputedStyle(n).opacity === '0'),
    )
    const temp = await shot()
    assert.ok(published.equals(temp), 'draft, speech, flags and provisional rows must not leak into PNG')
    await say(null)
    assert.equal(await p.locator('[data-story-transient]').count(), 0)
    await say('我们来假设一种最坏的情况。', { serial: 10, final: true })
    await say('湿地已经恢复了。', { serial: 11, final: true })
    assert.equal(await p.locator('[data-story-transient]').count(), 0)
    await say('部门答应补种700亩红树', { serial: 12, final: true })
    await p.locator('.story-preview').waitFor()
    await say('刚才那句作废', { serial: 13 })
    await p.locator('.story-preview').waitFor({ state: 'detached' })
    assert.equal(await p.locator('.wet-plate').getAttribute('data-plan'), null)
    const trees = '研究发现很多老树可能被砍。'
    await say('有人说。', { serial: 14, final: true })
    await say(trees, { serial: 15, final: true })
    assert.equal(await p.locator('.story-cue').count(), 0)
    await say(null)
    await say(trees, { serial: 16, final: true })
    await p.locator('.story-cue[data-cue=grove] .city-grove[data-phase=intact][data-signal=risk]').waitFor()
    assert.ok(published.equals(await shot()), 'temporary subject cannot enter a saved image')
    await say('刚才说错了。', { serial: 17 })
    await p.locator('.story-cue').waitFor({ state: 'detached' })
    await say(trees, { serial: 18 })
    await say(null)
    await p.waitForTimeout(210)
    assert.equal(await p.locator('.story-cue').count(), 0)
    await say('部门答应补种700亩红树', { clipped: true, final: true })
    assert.equal(await p.locator('[data-story-transient]').count(), 0)
    await say('回到刚才的话题')
    const positions = await p.evaluate(async () => {
      const pos = new Set()
      const read = () => {
        const rect = document.querySelector('.voice-caption')?.getBoundingClientRect()
        if (!rect) throw Error('caption missing')
        pos.add([rect.x, rect.y].join(','))
      }
      await new Promise(requestAnimationFrame)
      read()
      window.show('other', true)
      for (let i = 0; i < 18; i++) {
        await new Promise(requestAnimationFrame)
        read()
      }
      if (document.querySelector('.story-scene:not([data-departing])')) throw Error('stale illustration')
      window.show('cut', true)
      await new Promise(requestAnimationFrame)
      read()
      return [...pos]
    })
    assert.equal(positions.length, 1)
    assert.equal(await p.locator('.story-scene').getAttribute('data-revisit'), 'true')
    assert.equal(await p.locator('[data-pair=scene-line]:visible').count(), 3)
    const paragraph = '关于城市规划与公众参与，'.repeat(5) + '这片区域面积为700'
    await say(paragraph, { serial: 24 })
    const captions = p.locator('.voice-lines')
    await p.waitForFunction(() => document.querySelector('.voice-lines')?.textContent.endsWith('700'))
    await say(paragraph + '亩', { serial: 24 })
    await p.waitForFunction(() => document.querySelector('.voice-lines')?.textContent.endsWith('700亩'))
    const entering = await captions.evaluate((el) => {
      const glyphs = [...el.querySelectorAll('.voice-line > span')]
      return {
        fresh: glyphs.filter((s) => s.dataset.fresh).map((s) => s.textContent).join(''),
        solid: glyphs.slice(0, -1).every((s) => getComputedStyle(s).opacity === '1' &&
          getComputedStyle(s).animationName === 'none'),
      }
    })
    assert.deepEqual(entering, { fresh: '亩', solid: true })
    await say(paragraph + '亩', { serial: 24, final: true })
    await p.locator('.voice-caption[data-final=true]').waitFor()
    assert.equal(await captions.locator('[data-fresh]').count(), 0)
    await p.evaluate(() => {
      window.say(null)
      window.show('other')
    })
    await p.locator('.field-layer[data-following]:not([data-lens])').waitFor({ state: 'attached' })
    const clipped = p.locator('.field-node[data-edge]')
    const detachedWires = p.locator('.field-wires [data-path][data-edge]')
    assert.ok((await clipped.count()) > 0)
    assert.ok((await detachedWires.count()) > 0)
    assert.deepEqual(await p.evaluate(() => {
      const hidden = new Set([...document.querySelectorAll('.field-node[data-edge]')].map(n => n.dataset.id))
      return [...document.querySelectorAll('.field-wires [data-path]')]
        .filter(wire => window.links[wire.dataset.path].some(id => hidden.has(id)) !== wire.hasAttribute('data-edge'))
        .map(wire => window.links[wire.dataset.path])
    }), [], '留在大屏上的路径两端都应有可见节点')
    await p.waitForFunction(() =>
      [...document.querySelectorAll('.field-wires [data-path][data-edge]')].every(
        (wire) => getComputedStyle(wire).opacity === '0'),
    )
    assert.ok(
      await clipped.evaluateAll((nodes) =>
        nodes.every(
          (n) => getComputedStyle(n).opacity === '0' && getComputedStyle(n).pointerEvents === 'none',
        ),
      ),
    )
    await p.evaluate(() => window.camera.current.fit())
    await p.waitForFunction(() => !document.querySelector('.field-layer[data-following]'))
    assert.equal(await clipped.count(), 0)
    assert.equal(await detachedWires.count(), 0)
    await p.evaluate(() => {
      window.camera.current.follow?.()
      window.liveState()
    })
    const promise =
      '他们口头承诺三条河涌原地保留两岸的300多亩红树也会保留下来而且最重要就是他们答应之后这个地方重建完以后'
    // One observed local turn ended immediately after “原地保留”.
    // The next turn kept changing while the first row was published.
    const split = promise.indexOf('两岸')
    await say(promise.slice(0, split), { serial: 79, final: true })
    const liveRows = p.locator('.story-cue .story-preview li')
    await liveRows.first().waitFor({ timeout: 1600 })
    await say(promise.slice(split), { serial: 80 })
    await liveRows.nth(1).waitFor({ timeout: 1600 })
    const retained = await liveRows.allTextContents()
    await p.evaluate(() => window.liveState('river'))
    await say(promise.slice(split) + '就会补重700亩红树', { serial: 80 })
    await p.waitForTimeout(460)
    assert.deepEqual(await liveRows.allTextContents(), retained)
    assert.equal(await p.locator('.story-cue .wet-plate[data-plan=plant]').count(), 0)
    await say(promise.slice(split) + '就会补种700亩红树', { serial: 80 })
    await liveRows.nth(2).waitFor({ timeout: 1800 })
    assert.deepEqual((await liveRows.allTextContents()).slice(0, 2), retained)
    await say(null)
    await p.evaluate(() => window.liveState())
    await p.locator('.story-scene[data-node=r]').waitFor({ state: 'detached', timeout: 2200 })
    await say(promise, { serial: 81, final: true })
    await p
      .locator('.story-cue .wet-plate[data-trees=damaged][data-water=damaged]')
      .waitFor({ timeout: 2600 })
    // The first final can publish the river while the live preview is
    // already showing the second half of the speaker's promise.
    await p.evaluate(() => window.liveState('river'))
    await p.locator('.story-scene[data-node=r] .wet-plate[data-plan=keep]').waitFor({ state: 'attached', timeout: 2200 })
    await say('会补种七百亩红树', { serial: 82, final: true })
    await p.locator('.story-cue .wet-plate[data-plan=plant][data-trees=damaged]').waitFor({ timeout: 2600 })
    assert.equal(await p.locator('.story-cue .story-preview li').count(), 3)
    await p.waitForFunction(() => {
      const flags = [...document.querySelectorAll('.story-cue .wet-flag')]
      return flags.length > 0 && flags.every((f) => new DOMMatrix(getComputedStyle(f).transform).d > .99)
    }, null, { timeout: 3000 })
    const legend = await p.evaluate(async () => {
      const snapshots = []
      window.liveState(true)
      const deadline = performance.now() + 3400
      while (performance.now() < deadline) {
        await new Promise(requestAnimationFrame)
        const old = document.querySelector('.story-cue[data-complete] figcaption')
        const next = document.querySelector('.story-scene[data-handoff][data-node=p] figcaption')
        if (!old && snapshots.length) break
        if (old && next) {
          const read = (el) => Number(getComputedStyle(el).opacity)
          const target = next.closest('figure')
          const flags = [...target.querySelectorAll('.wet-flag')]
          const height = flags.length ? Math.min(...flags.map((f) => new DOMMatrix(getComputedStyle(f).transform).d)) : 0
          const cue = old.closest('.story-cue')
          const paper = document.querySelector('.field-map-window')
          const preview = [...cue.querySelectorAll('section li')]
          const notes = [...paper.querySelectorAll('.field-node[data-route]')]
          const lines = preview.map((li, i) => [read(li) * read(cue) * read(li.closest('section')),
            notes[i] ? read(notes[i]) * read(paper) : 0])
          snapshots.push([read(old), read(next), read(target), height, lines,
            notes.map(n => n.dataset.route + ':' + getComputedStyle(n).animationDelay)])
        }
      }
      return snapshots
    })
    assert.ok(legend.length, '未观察到图注交接')
    assert.ok(legend.every(([before, after]) => Math.min(before, after) < 0.02), '图注交接时叠字')
    assert.ok(legend.some(([, , alpha]) => alpha > .4), '未观测到已经显现的正式插图')
    assert.ok(legend.every(([, , alpha, height]) => alpha < .1 || height > .98),
      '预览中的旗已升起，正式卡不能再从零升一遍')
    assert.ok(legend.every(([, , , , lines]) => lines.length === 3 && lines.some(pair => Math.max(...pair) > .56)),
      '三行承诺不能整张同时淡到看不清')
    assert.ok(legend.every(([, , , , lines]) => lines.every(pair => Math.min(...pair) < .12)),
      '同一行的口述和定稿不能重叠 ' + JSON.stringify(legend.filter(([, , , , lines]) =>
        lines.some(pair => Math.min(...pair) >= .12)).slice(0, 2)))
    await p
      .locator('.story-scene[data-handoff][data-node=p] .wet-plate[data-plan=plant][data-enter=false]')
      .waitFor({ timeout: 2800 })
    await p.locator('.story-cue').waitFor({ state: 'detached', timeout: 2800 })
    assert.equal(await p.locator('.story-scene[data-node=p] figcaption').evaluate(
      (el) => getComputedStyle(el).opacity,
    ), '1')
    assert.equal(await p.locator('[data-pair=scene-line]:visible').count(), 3)
    assert.equal(await p.locator('.wet-plate').getAttribute('data-trees'), 'damaged')
    await p.evaluate(() => window.liveState())
    await say(promise, { serial: 83, final: true })
    await p.locator('.story-cue .wet-plate[data-trees=damaged]').waitFor({ timeout: 2600 })
    await p.evaluate(() => window.liveState(false, true))
    await p.locator('.story-cue').waitFor({ state: 'detached', timeout: 1200 })
    await p.evaluate(() => {
      window.say(null)
      window.show('other', true)
    })
    // A local observation can be published in the very same turn as
    // the final "砍了". Do not hide its still-falling crowns under a
    // motionless copy of the fully damaged diagram.
    await say('当时有八条原生态的河涌', { serial: 94, final: true })
    await p.locator('.story-cue .wet-plate[data-trees=intact]').waitFor({ timeout: 2500 })
    const loss = '湿地已经被推平了，有五条河涌基本给填埋，大概七百亩红树被砍了'
    await say(loss.replace('被砍了', ''), { serial: 95 })
    const standing = p.locator('.story-cue [data-canopy] .wet-plate[data-trees=intact][data-water=damaged]')
    await standing.waitFor({ timeout: 2000 })
    await p.waitForFunction(() => {
      const strokes = [...document.querySelectorAll('.story-cue [data-canopy] .wet-canopy-line')]
      return strokes.some((s) => parseFloat(getComputedStyle(s).strokeDashoffset) < .6) &&
        strokes.some((s) => parseFloat(getComputedStyle(s).strokeDashoffset) > .8)
    }, null, { timeout: 1700 })
    assert.match(await p.locator('.story-cue figcaption').innerText(), /沿岸红树/u)
    assert.equal(await p.locator('.story-cue .story-preview li').count(), 2)
    assert.ok(await standing.locator('.wet-stump').evaluateAll((els) =>
      els.length > 0 && els.every((el) => Number(getComputedStyle(el).opacity) === 0)))
    await say(loss, { serial: 95, final: true })
    await p.locator('.story-cue .wet-plate[data-trees=damaged]').waitFor({ timeout: 2500 })
    const handoff = await p.evaluate(async () => {
      window.show('cut', true)
      let moving = false
      const deadline = performance.now() + 3800
      while (performance.now() < deadline) {
        await new Promise(requestAnimationFrame)
        const lead = document.querySelector('.story-cue')
        if (!lead) throw Error('受损预览在交接前消失')
        const opacity = [...lead.querySelectorAll('[data-cut=yes] .wet-crown')]
          .map((node) => Number(getComputedStyle(node).opacity))
        if (opacity.some((x) => x > 0.06 && x < 0.96)) moving = true
        if (lead.hasAttribute('data-complete')) return { moving, remaining: Math.max(...opacity) }
      }
    })
    assert.ok(handoff?.moving && handoff.remaining < .06, '每棵树倒下后，再交给正式图')
    await p.locator('.story-cue').waitFor({ state: 'detached', timeout: 1600 })
    const departure = await p.evaluate(async () => {
      window.say(null)
      window.show('other', true)
      const layer = document.querySelector('.field-layer')
      const samples = []
      const end = performance.now() + 1200
      while (layer.hasAttribute('data-transfer') && performance.now() < end) {
        const art = document.querySelector('.story-scene[data-departing]')
        samples.push([Number(getComputedStyle(layer).opacity), art ? Number(getComputedStyle(art).opacity) : 0])
        await new Promise(requestAnimationFrame)
      }
      return samples
    })
    assert.ok(departure.length > 1, '从图文讲解回到画布，切换时不穿过缩小的邻枝')
    assert.ok(departure.some(([paper, art]) => paper < .3 && art > .7), '换图时保留仍公开的插画')
    assert.ok(departure.every(([paper, art]) => Math.max(paper, art) >= .28), '切换期间没有空白帧')
    await p.locator('.story-scene[data-departing]').waitFor({ state: 'detached', timeout: 800 })
    await p.evaluate(() => window.townPost('other'))
    await say('OK 高兴回到东山口这个岸', { serial: 77, final: true })
    const revisit = p.locator('.story-cue[data-cue=town]')
    await revisit.getByText('东山口', { exact: true }).waitFor({ timeout: 1600 })
    await say('图书馆跟纪念馆会保留下来占卜拆迁', { serial: 78, final: true })
    await revisit.getByText('图书馆与纪念馆', { exact: true }).waitFor({ timeout: 1600 })
    assert.equal(await revisit.locator('[data-route],[data-protection]').count(), 0)
    await p.evaluate(() => window.show('other', true))
    await revisit.waitFor({ state: 'detached', timeout: 1200 })
    await p.evaluate(() => window.townPost('cut'))
    await p.locator('.story-scene[data-node=cut]').waitFor()
    await say('OK 高兴回到东山口之间', { serial: 781, final: true })
    const venues = '越秀区图书馆跟陈树人纪念馆其实都会保留下来'
    await say(venues, { serial: 782 })
    await revisit.getByText('图书馆与纪念馆', { exact: true }).waitFor({ timeout: 1600 })
    const announced = venues + '暂不拆迁而且它那个地铁站的规划会重新再规划征求公众意见'
    await say(announced, { serial: 782 })
    await p.waitForTimeout(200)
    assert.equal(await revisit.count(), 1)
    assert.doesNotMatch(await revisit.innerText(), /暂不拆迁/)
    await say(announced, { serial: 782, final: true })
    await revisit.getByText('图书馆与纪念馆暂不拆迁').waitFor({ timeout: 1000 })
    assert.match(await revisit.innerText(), /东山口/)
    await p.waitForTimeout(500)
    const station = await p.evaluate(async () => {
      const frames = []
      window.townPost('station')
      const until = performance.now() + 820
      do {
        await new Promise(requestAnimationFrame)
        const read = selector => {
          const node = document.querySelector(selector)
          if (!node) return 0
          const css = getComputedStyle(node)
          return css.visibility === 'hidden' ? 0 : Number(css.opacity)
        }
        frames.push([read('.story-cue[data-covering-move]'), read('.field-map-window'),
          read('.field-camera-window > .story-scene[data-subject=wetland]')])
      } while (performance.now() < until)
      return frames
    })
    assert.ok(station.some(([town]) => town > .25), '保留刚才讲的街区直到规划卡接手')
    assert.ok(station.every(([, , old]) => old === 0), '已被街区盖住的湿地不能闪回到地铁站旁')
    assert.ok(station.every(([town, plan]) => Math.max(town, plan) > .24), '街区交给规划卡时没有空白')
    await revisit.waitFor({ state: 'detached', timeout: 1200 })
    await p.evaluate(() => window.show('other', true))
    const hold = '图书馆和纪念馆都会保留下来，暂不拆迁。'
    await say('这只是一个假设。', { serial: 80, final: true })
    await say(hold, { serial: 81, final: true })
    assert.equal(await p.locator('.story-cue').count(), 0)
    await say(null)
    await say(hold, { serial: 82, final: true })
    const townHold = p.locator('.story-cue[data-cue=town]')
    await townHold.locator('.city-grove[data-phase=intact][data-protection=keep]:not([data-route])')
      .waitFor({ timeout: 2000 })
    assert.match(await townHold.innerText(), /暂不拆迁/u)
    assert.doesNotMatch(await townHold.innerText(), /线路|永久/u)
    await say('这个决定已撤销。', { serial: 83, final: true })
    await townHold.waitFor({ state: 'detached', timeout: 1200 })
    const route = '线路会穿过东山口历史文化街区'
    await say(route, { serial: 84, final: true })
    await p.locator('.story-cue[data-cue=town]').waitFor()
    await say('下面我们来讲居民参与', { serial: 85 })
    await p.locator('.story-cue').waitFor({ state: 'detached', timeout: 1200 })
    await p.evaluate((text) => {
      window.say(text, { serial: 86, final: true, expires: Date.now() + 320 })
    }, route)
    await p.locator('.story-cue[data-cue=town] .city-grove[data-route=true]').waitFor()
    await say('为了配合发展，还有一个情况', { serial: 87 })
    // Exercise a real expiry. The following turn is underway but the
    // current public point has not been replaced by the map writer yet.
    await p.waitForTimeout(5400)
    assert.equal(await p.locator('.story-cue[data-cue=town]').count(), 1)
    await p.evaluate(() => window.townPost())
    await p.locator('.story-scene[data-handoff][data-node=route] .city-grove[data-enter=false]')
      .waitFor({ timeout: 2800 })
    await p.locator('.story-cue').waitFor({ state: 'detached', timeout: 2000 })
    // A published route is still present when the next live cue announces
    // the risk to trees. Its legend must clear before the new one is legible.
    const newSubject = await p.evaluate(async (text) => {
      const old = document.querySelector('.story-scene[data-node=route]')
      const opacity = (el) => getComputedStyle(el).visibility === 'hidden' ? 0 : Number(getComputedStyle(el).opacity)
      const samples = []
      window.say(text, { serial: 88, final: true, expires: Date.now() + 3600 })
      const until = performance.now() + 1600
      while (performance.now() < until) {
        await new Promise(requestAnimationFrame)
        const next = document.querySelector('.story-cue[data-cue=grove]')
        if (!next) continue
        const previous = old.isConnected ? opacity(old) * opacity(old.querySelector('figcaption')) : 0
        const legend = opacity(next) * opacity(next.querySelector('figcaption'))
        const words = opacity(next) * opacity(next.querySelector('section'))
        samples.push([previous, legend, words])
        if (Math.min(legend, words) > .98) break
      }
      return samples
    }, trees)
    assert.ok(newSubject.some(([old]) => old > .25), '未观察到原街区图注')
    assert.ok(newSubject.some(([, legend, words]) => Math.min(legend, words) > .98), '未观察到新树木说明')
    assert.ok(newSubject.every(([old, legend, words]) => old < .02 || Math.max(legend, words) < .02),
      '街区图注淡出时新树木文字已出现')
    await p.evaluate(() => {
      window.say(null)
      window.liveState()
    })
    const survivor = '发现上面还有三条原生态的河涌还活着'
    await say(survivor, { serial: 97 })
    await p.waitForFunction(() => {
      const ink = document.querySelector('.story-cue .wet-kept-route path')
      return ink && Number(getComputedStyle(ink.parentElement.parentElement).opacity) > .8 &&
        parseFloat(getComputedStyle(ink).strokeDashoffset) < .01
    }, null, { timeout: 3000 })
    await say(survivor + '然后沿岸有300多亩的红树也还行', { serial: 97, final: true })
    await p.waitForFunction(() => {
      const lead = document.querySelector('.story-cue .wet-plate[data-impact=trees]')
      return lead && ['.wet-kept-route', '.wet-tree-kept'].every((s) =>
        Number(getComputedStyle(lead.querySelector(s)).opacity) > .8)
    }, null, { timeout: 2600 })
    await p.evaluate(() => {
      window.say(null)
      window.policyPost()
    })
    await say('2018年的时候国务院已经出了一个文件', { serial: 98 })
    const policy = p.locator('.story-policy')
    await policy.waitFor({ timeout: 2600 })
    assert.deepEqual(await policy.locator('strong').allTextContents(), ['国家海洋局', '国务院'])
    await p.locator('.field-node[data-id=policy1]').waitFor({ state: 'hidden', timeout: 600 })
    await say(null)
    await policy.waitFor({ state: 'detached', timeout: 500 })
    await say('2018年的时候国务院已经出了一个文件', { serial: 99, final: true })
    await policy.waitFor({ timeout: 1200 })
    await p.waitForFunction(() => Number(getComputedStyle(document.querySelector('.story-policy')).opacity) > .96)
    const revealing = await p.evaluate(async () => {
      window.policyPost(true)
      const stage = document.querySelector('.field-camera-window').getBoundingClientRect()
      const map = document.querySelector('.field-map-window')
      const samples = []
      const deadline = performance.now() + 1200
      while (performance.now() < deadline) {
        await new Promise(requestAnimationFrame)
        const lead = document.querySelector('[data-covering-move]')
        const old = lead ? Number(getComputedStyle(lead).opacity) : 0
        const alpha = Number(getComputedStyle(map).opacity)
        const boxes = ['policy1', 'policy2'].map((id) =>
          document.querySelector('[data-id="' + id + '"]').getBoundingClientRect())
        samples.push({ alpha, old, covered: !!lead, inside: boxes.every((b) => b.left >= stage.left - 1 && b.right <= stage.right + 1) })
        if (!lead) break
      }
      return samples
    })
    assert.ok(revealing.some((s) => s.old > .2), '等政策图定位后再交接 ' + JSON.stringify(revealing.slice(0, 4)))
    assert.ok(revealing.every((s) => s.alpha < .1 || s.inside), '政策卡片未入框就已可见')
    const faintest = Math.min(...revealing.map((s) => s.alpha + s.old))
    const overlap = Math.max(...revealing.map((s) => Math.min(s.alpha, s.old)))
    assert.ok(faintest > .6, '政策交接时两层同时接近透明 ' + faintest)
    assert.ok(overlap < .4, '政策预览与正式条目叠字 ' + overlap)
    await policy.waitFor({ state: 'detached', timeout: 700 })
    await p.locator('.field-node[data-id=policy2]').waitFor({ timeout: 2000 })
    await p.evaluate(() => { window.say(null); window.sameSite(false) })
    const plate = p.locator('.story-scene[data-node=cut] .wet-plate[data-trees=damaged]')
    await plate.waitFor({ timeout: 1500 })
    await say('还有三条原生态的河涌还活着然后沿岸有300多亩的红树也还行', { serial: 103, final: true })
    await p.locator('.story-scene[data-node=cut][data-accent=survivor]').waitFor({ timeout: 1800 })
    const bank = await plate.evaluate(async (old) => {
      window.sameSite(true)
      await new Promise(requestAnimationFrame)
      const current = document.querySelector('.story-scene[data-node=a-tree] .wet-plate')
      return { same: current === old, enter: current?.dataset.enter, trees: current?.dataset.trees }
    })
    assert.deepEqual(bank, { same: true, enter: 'false', trees: 'damaged' })
    await p.evaluate(() => { window.say(null); window.show('other') })
    await say('回到今天的题目有人说这种规划的事情', { serial: 120, final: true })
    const heading = p.locator('.story-cue[data-cue=recap] strong')
    await heading.waitFor({ timeout: 1500 })
    assert.equal(await heading.textContent({ timeout: 1200 }), '演讲')
    await say('因为其实我们最了解这座城', { serial: 121 })
    assert.equal(await heading.textContent({ timeout: 1200 }), '演讲')
    await say('更正，换个话题', { serial: 121 })
    await heading.waitFor({ state: 'detached', timeout: 700 })
    await p.evaluate(() => { window.say(null); window.townPost('town-intro') })
    const town = p.locator('.story-scene[data-node=town-intro] .city-grove')
    await town.waitFor({ timeout: 1800 })
    assert.equal(await town.getAttribute('data-route'), null)
    await say('这件事情其实是来源于广州要建10号线的地铁路线', { serial: 784, final: true })
    await say('这个路线刚好会穿过东山口的一个历史文化街区', { serial: 785 })
    await p.locator('.story-scene[data-node=town-intro] .city-grove[data-route=true]').waitFor({ timeout: 1200 })
    assert.match(await p.locator('.story-scene[data-node=town-intro]').innerText(), /线路规划/)
    await say('其实我们取消这条线路', { serial: 785 })
    await p.locator('.story-scene[data-node=town-intro] .city-grove:not([data-route])').waitFor({ timeout: 1200 })
    await p.evaluate(() => { window.say(null); window.noticePost() })
    await p.getByText('他也一定会回馈', {exact:true}).first().waitFor({ timeout: 1500 })
    await p.waitForTimeout(900)
    const lines = await p.locator('[data-pair=scene-line]:visible').evaluateAll(elements => elements.map(n => {
      const rect = n.getBoundingClientRect()
      return [n.dataset.route, rect.top, rect.bottom, n.scrollWidth - n.clientWidth, Number(getComputedStyle(n).opacity)]
    }))
    assert.deepEqual(lines.map(row => row[0]), ['1','2','3'])
    assert.ok(lines.every(([, y, bottom, extra, alpha], i) => extra < 3 && alpha > .8 &&
      y >= (i ? lines[i-1][2] - 1 : 0) && bottom < p.viewportSize().height - 65), JSON.stringify(lines))
    await say('就没有法律的强制性要求', { serial: 801, final: true })
    await p.waitForTimeout(1000)
    await say('所以如果', { serial: 802 })
    const priorLine = p.locator('.voice-caption .voice-previous')
    const newLine = p.locator('.voice-caption .voice-line')
    assert.equal(await priorLine.textContent({ timeout: 500 }), '就没有法律的强制性要求')
    const baseline = (await newLine.boundingBox()).y
    await priorLine.waitFor({ state: 'detached', timeout: 1700 })
    assert.ok(Math.abs((await newLine.boundingBox()).y - baseline) < 1)
    await say(null)
    assert.equal(await p.locator('.voice-caption').count(), 0)
    assert.deepEqual(errors, [])
  },
)
