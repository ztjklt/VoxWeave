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
  const entry = resolve('tests/virtual-animation.jsx')
  const { output } = await build({
    configFile: false,
    envFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'virtual-animation',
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

test(
  'studio renders backend animation events and toggle frame reaches the socket',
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
    const page = await browser.newPage()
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
        if (Buffer.isBuffer(data) && data.byteLength === 4800 && ++received % 10 === 0)
          ws.send(JSON.stringify({ elapsed: received / 10 }))
        if (data === 'animation:1') page.evaluate(() => { window.__animationEnabled = true })
        if (data === 'stop') send({ end: true })
      })
    })
    await page.goto('http://127.0.0.1:8277/')
    await page.getByText('开始').click()
    await page.waitForFunction(() => window.__animationEnabled === true)

    send({
      animation: {
        scene: 'trend',
        motion: 'rise',
        subjects: ['CPI', '9.3%'],
        emphasis: '9.3%',
        duration: 2.6,
        phase: 'birth',
        beat: 1,
        transition: 'emerge',
        mode: 'data',
        cue: { verb: '上涨', kind: 'rise' },
        thread: { stage: 'chart', motif: 'CPI', mode: 'data', beat: 1, cast: [{ label: 'CPI', kind: 'entity' }] },
        asset: { kind: 'chart', type: 'trend', label: '9.3%', values: ['9.3%'], motion: 'rise' },
        companion: {
          id: 'explain',
          src: '/art/lineart/explain.gif',
          caption: '解说',
          role: 'companion',
          pointer: 'blackboard',
        },
      },
      id: 'local-0',
      at: 0,
      text: 'CPI同比上涨9.3%',
    })
    await page.locator('.animation-overlay').waitFor()
    assert.match(await page.locator('.animation-overlay').innerText(), /9\.3%/)
    assert.match(await page.locator('.animation-overlay').innerText(), /CPI同比上涨9\.3%/)
    assert.equal(await page.locator('.motion-chart').count(), 1)
    assert.equal(await page.locator('.motion-verb').textContent(), '上涨')
    assert.match(await page.locator('.motion-verb').getAttribute('class'), /cue-rise/)
    assert.equal(await page.locator('.animation-overlay').getAttribute('data-phase'), 'birth')
    assert.equal(await page.locator('.animation-overlay').getAttribute('data-transition'), 'emerge')
    assert.equal(await page.locator('.companion-explain .lineart-tint').getAttribute('data-lineart-id'), 'explain')
    assert.equal(await page.locator('.blackboard-arrow').count(), 1, 'the blackboard points at the data')
    const portrait = page.locator('.companion-explain img')
    assert.equal(await portrait.getAttribute('src'), '/art/ink-explain0.webp')
    await page.evaluate(() => {
      // Plain mind maps use a different DOM from the infinite canvas.
      const board = document.createElement('div')
      board.className = 'board'
      const node = document.createElement('button')
      node.className = 'node'
      Object.assign(node.style, { position: 'fixed', left: '20px', bottom: '110px', width: '300px', height: '130px' })
      board.append(node)
      document.body.append(board)
    })
    await page.waitForFunction(() => {
      const card = document.querySelector('.animation-overlay').getBoundingClientRect()
      const node = document.querySelector('.board .node').getBoundingClientRect()
      return card.left >= node.right || card.bottom <= node.top
    })
    const face = await portrait.boundingBox()
    const stage = await page.locator('.animation-stage').boundingBox()
    assert.ok(face.y >= stage.y && face.y + face.height <= stage.y + stage.height)
    await page.evaluate(() => document.querySelector('.board').remove())

    // The continuous stage stays open until the session ends or the user closes it.
    await page.waitForTimeout(3400)
    assert.equal(await page.locator('.animation-overlay').count(), 1)

    send({
      animation: {
        scene: 'concept',
        motion: 'connect',
        subjects: ['赞同'],
        emphasis: '赞同',
        duration: 2.2,
        phase: 'evolve',
        beat: 2,
        transition: 'data-to-reaction',
        mode: 'reaction',
        cue: { verb: '赞同', kind: 'approve' },
        gesture: 'thumbs-up',
        thread: {
          stage: 'chart',
          motif: 'CPI',
          mode: 'reaction',
          beat: 2,
          cast: [
            { label: 'CPI', kind: 'entity', firstBeat: 1, lastBeat: 1 },
            { label: '赞同', kind: 'entity', firstBeat: 2, lastBeat: 2 },
          ],
        },
        asset: { kind: 'sprite', src: '/art/lineart/nod.gif', caption: '赞同', lineart: true },
        lineart: { id: 'nod', src: '/art/lineart/nod.gif', caption: '赞同', role: 'reaction' },
      },
      id: 'local-1',
      at: 1.2,
      text: '这个方案大家都很赞同，我觉得非常棒',
    })
    await page.locator('.animation-overlay img').waitFor()
    assert.equal(await page.locator('.animation-overlay').getAttribute('data-phase'), 'evolve')
    assert.equal(await page.locator('.animation-overlay').getAttribute('data-transition'), 'data-to-reaction')
    assert.equal(await page.locator('.animation-outgoing').count(), 1, 'the chart zooms out and blurs as the character enters')
    assert.equal(await page.locator('.gesture-thumb').count(), 0, 'retired ink thumb is not drawn over the line-art cast')
    assert.equal(await page.locator('.animation-beat .lineart-tint').getAttribute('data-lineart-id'), 'nod')
    assert.match(await page.locator('.animation-cast').innerText(), /CPI/)

    send({
      animation: {
        phase: 'waiting',
        beat: 2,
        transition: 'breathe',
        wait: true,
        duration: 0,
        thread: { stage: 'chart', motif: 'CPI', beat: 2, cast: [{ label: 'CPI', kind: 'entity' }] },
        idle: { id: 'morshu', src: '/art/lineart/morshu.gif', caption: '交易', role: 'idle', durationMs: 220 },
        idlePlaylist: [
          { id: 'morshu', src: '/art/lineart/morshu.gif', caption: '交易', role: 'idle', durationMs: 220 },
          { id: 'skeleton-shield', src: '/art/lineart/skeleton-shield.gif', caption: '防守', role: 'idle', durationMs: 220 },
          { id: 'skeleton-dance', src: '/art/lineart/skeleton-dance.gif', caption: '庆祝', role: 'idle', durationMs: 220 },
          { id: 'debate', src: '/art/lineart/debate.gif', caption: '辩论', role: 'idle', durationMs: 220 },
        ],
      },
      id: 'wait-2',
      at: 3.4,
      text: '',
    })
    await page.locator('.animation-wait').waitFor()
    assert.equal(await page.locator('.animation-overlay').getAttribute('data-phase'), 'waiting')
    assert.equal(await page.locator('.wait-character').getAttribute('data-lineart-id'), 'morshu')
    assert.equal(await page.locator('.wait-dots i').count(), 4)
    await page.waitForFunction(
      () => document.querySelector('.animation-wait')?.getAttribute('data-idle-id') === 'skeleton-shield',
    )
    for (const id of ['skeleton-dance', 'debate', 'morshu', 'skeleton-shield']) {
      await page.waitForFunction(
        (expected) => document.querySelector('.animation-wait')?.dataset.idleId === expected, id,
      )
    }
    assert.match(await page.locator('.animation-cast').innerText(), /CPI/)

    send({
      animation: {
        scene: 'comparison',
        motion: 'balance',
        subjects: ['A公司', 'B公司', '12.8%'],
        emphasis: '12.8%',
        duration: 2.6,
        phase: 'evolve',
        beat: 3,
        transition: 'split',
        mode: 'data',
        cue: { verb: '增长', kind: 'rise' },
        comparison: {
          left: { label: 'A公司', value: '12.8%' },
          right: { label: 'B公司', value: '4.2%' },
        },
        thread: { stage: 'chart', motif: 'CPI', beat: 3, cast: [{ label: '12.8%', kind: 'value' }] },
        asset: { kind: 'chart', type: 'comparison', label: '12.8%', values: ['12.8%', '4.2%'] },
        pointer: {
          id: 'soyjak-pointer',
          src: '/art/lineart/soyjak.webp',
          caption: '指向重点',
          role: 'pointer',
          focus: { verb: '增长', value: '12.8%' },
        },
      },
      id: 'local-2',
      at: 5.2,
      text: 'A公司增长12.8%,B公司增长4.2%',
    })
    await page.locator('.compare-left').waitFor()
    assert.equal(await page.locator('.compare-right').count(), 1)
    assert.equal(await page.locator('.motion-verb').textContent(), '增长')
    assert.match(await page.locator('.compare-left').textContent(), /12\.8%/)
    assert.match(await page.locator('.compare-right').textContent(), /4\.2%/)
    assert.equal(await page.locator('.animation-overlay').getAttribute('data-pointer'), '1')
    assert.equal(await page.locator('.pointer-focus-verb').textContent(), '增长')
    assert.equal(await page.locator('.pointer-focus-value').textContent(), '12.8%')
    // A growing mind map pushes the animation into an empty dock, then back.
    await page.evaluate(() => {
      const layer = document.createElement('div')
      layer.className = 'field-layer'
      const piece = document.createElement('div')
      piece.className = 'field-piece'
      Object.assign(piece.style, {
        position: 'fixed',
        left: '20px',
        top: '420px',
        width: '300px',
        height: '180px',
      })
      layer.appendChild(piece)
      document.body.appendChild(layer)
    })
    await page.waitForFunction(
      () => document.querySelector('.animation-overlay')?.dataset.dock === 'bottom-right',
      null,
      { timeout: 4000 },
    )
    await page.evaluate(() => document.querySelector('.field-layer')?.remove())
    await page.waitForFunction(
      () => document.querySelector('.animation-overlay')?.dataset.dock === 'bottom-left',
      null,
      { timeout: 4000 },
    )
    // Comparison backdrops carry boxed names above the figures and a literal note.
    send({
      animation: {
        phase: 'evolve',
        beat: 4,
        transition: 'split',
        mode: 'duel',
        scene: 'comparison',
        asset: { kind: 'duel', src: '/art/duel/standoff.png', caption: '两方对峙' },
        duel: {
          primary: '方案A',
          others: ['方案B'],
          names: ['方案A', '方案B'],
          kind: 'standoff',
          side: 'primary',
          note: '方案A和方案B对比',
          winner: null,
          backdrop: {
            id: 'standoff',
            src: '/art/duel/standoff.png',
            caption: '两方对峙',
            heads: { primary: { x: 26, y: 13 }, other: { x: 78, y: 4 } },
          },
        },
        thread: { stage: 'chart', motif: 'CPI', mode: 'duel', beat: 4, cast: [] },
      },
      id: 'duel-1',
      at: 8.4,
      text: '方案A和方案B对比',
    })
    await page.locator('.duel-layer').waitFor()
    assert.equal(await page.locator('.animation-overlay').getAttribute('data-duel'), '1')
    assert.equal(await page.locator('.duel-backdrop img').getAttribute('src'), '/art/duel/standoff.png')
    assert.match(await page.locator('.duel-backdrop img').getAttribute('style'), /lineart-duel-ink/)
    assert.equal(await page.locator('.duel-name').count(), 2)
    assert.equal(await page.locator('.duel-name-primary').textContent(), '方案A')
    assert.equal(await page.locator('.duel-name-other').textContent(), '方案B')
    assert.equal(await page.locator('.duel-name-primary').getAttribute('style'), 'left: 26%; top: 13%;')
    assert.equal(await page.locator('.duel-note').textContent(), '方案A和方案B对比')
    assert.equal(await page.locator('.pointer-layer').count(), 0, 'the duel backdrop replaces the Soyjak pointer')

    send({
      animation: {
        phase: 'evolve',
        beat: 5,
        transition: 'morph',
        mode: 'duel',
        scene: 'comparison',
        asset: { kind: 'duel', src: '/art/duel/other-flaw.png', caption: '另一方缺点' },
        duel: {
          primary: '方案A',
          others: ['方案B'],
          names: ['方案A', '方案B'],
          kind: 'flaw',
          side: 'other',
          note: '维护贵',
          winner: null,
          backdrop: {
            id: 'other-flaw',
            src: '/art/duel/other-flaw.png',
            caption: '另一方缺点',
            head: { x: 68, y: 2 },
            note: { left: 4, top: 48, width: 32 },
          },
        },
        thread: { stage: 'chart', motif: 'CPI', mode: 'duel', beat: 5, cast: [] },
      },
      id: 'duel-2',
      at: 9.4,
      text: '方案B的缺点是维护贵',
    })
    await page.locator('.duel-layer[data-duel-backdrop="other-flaw"]').waitFor()
    assert.equal(await page.locator('.duel-name').count(), 1)
    assert.equal(await page.locator('.duel-name-other').textContent(), '方案B')
    assert.equal(await page.locator('.duel-note').textContent(), '维护贵')
    assert.match(await page.locator('.duel-note').getAttribute('style'), /left: 4%.*top: 48%/)

    await page.getByRole('button', { name: '关闭动效' }).click()
    assert.equal(await page.locator('.animation-overlay').count(), 0)

    // Closing the card must be reversible: the toolbar button replays the
    // recorded beats from beat 1, shows a seekable progress bar and pauses
    // on the last beat when finished.
    const replayButton = page.getByRole('button', { name: '查看动画' })
    await replayButton.waitFor()
    await replayButton.click()
    await page.locator('.animation-replay').waitFor()
    assert.equal(await page.locator('.animation-overlay').getAttribute('data-phase'), 'birth')
    assert.match(await page.locator('.animation-overlay').innerText(), /9\.3%/)
    assert.equal(await page.locator('.animation-progress-text').textContent(), '1/5')
    await page.getByRole('button', { name: '暂停动画' }).click()
    assert.equal(await page.getByRole('button', { name: '继续播放动画' }).count(), 1)
    await page.getByRole('button', { name: '继续播放动画' }).click()
    await page.locator('.animation-progress').fill('4')
    await page.waitForFunction(
      () => document.querySelector('.animation-overlay')?.innerText.includes('已播完'),
      null,
      { timeout: 6000 },
    )
    assert.equal(await page.locator('.animation-progress-text').textContent(), '5/5')
    assert.equal(await page.getByRole('button', { name: '重播动画' }).count(), 1)
    // Finishing shows the whole piece (opening -> middle -> ending), not just
    // the last beat; the ending chapter returns to that beat's duel frame.
    assert.equal(await page.locator('.animation-overview').count(), 1)
    assert.equal(await page.locator('.duel-note').count(), 0)
    await page.getByRole('button', { name: '重播动画' }).click()
    assert.equal(await page.locator('.animation-progress-text').textContent(), '1/5')
    await page.locator('.animation-progress').fill('4')
    await page.waitForFunction(
      () => document.querySelector('.animation-overlay')?.dataset.summary === '1',
      null,
      { timeout: 6000 },
    )
    await page.locator('.animation-overview-node').last().click()
    assert.equal(await page.locator('.duel-note').textContent(), '维护贵')
    // The replayed card keeps dodging the finished mind map.
    await page.evaluate(() => {
      const layer = document.createElement('div')
      layer.className = 'field-layer'
      const piece = document.createElement('div')
      piece.className = 'field-piece'
      Object.assign(piece.style, {
        position: 'fixed',
        left: '20px',
        top: '420px',
        width: '300px',
        height: '180px',
      })
      layer.appendChild(piece)
      document.body.appendChild(layer)
    })
    await page.waitForFunction(
      () => document.querySelector('.animation-overlay')?.dataset.dock !== 'bottom-left',
      null,
      { timeout: 4000 },
    )
    await page.evaluate(() => document.querySelector('.field-layer')?.remove())

    // When a real session ends and the map settles, the animation replays from
    // beat 1 on its own with the progress bar. The last two beats arrive before
    // the socket's end frame so the recorded segment library has all seven.
    for (const [id, text] of [['final-1', 'CPI同比上涨9.3%'], ['final-2', '这个方案大家都很赞同']]) {
      send({
        animation: {
          scene: 'trend', motion: 'rise', subjects: ['CPI'], emphasis: '9.3%',
          duration: 2.6, phase: 'birth', beat: id === 'final-1' ? 1 : 2,
          transition: 'emerge', mode: 'data',
          thread: { stage: 'chart', motif: 'CPI', beat: 1, cast: [] },
          asset: { kind: 'chart', type: 'trend', label: '9.3%', values: ['9.3%'], motion: 'rise' },
        },
        id, at: 0, text,
      })
    }
    await page.getByRole('button', { name: '停止收音' }).click()
    await page.waitForFunction(
      () => document.querySelector('.animation-replay')?.innerText.includes('1/7'),
      null,
      { timeout: 10000 },
    )
    assert.equal(await page.locator('.animation-overlay').getAttribute('data-phase'), 'birth')
    assert.match(await page.locator('.animation-overlay').innerText(), /9\.3%/)
    // A late pause frame from the socket must not interrupt the closing replay.
    send({
      animation: { phase: 'waiting', beat: 2, transition: 'breathe', wait: true, duration: 0, thread: { cast: [] } },
      id: 'late-wait', at: 9, text: '',
    })
    assert.equal(await page.locator('.animation-wait').count(), 0)
    assert.equal(await page.locator('.animation-progress-text').textContent(), '1/7')
    assert.deepEqual(errors, [])
  },
)
