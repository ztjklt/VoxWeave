import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { build } from 'vite'
import { chromium } from 'playwright-core'

const source = `
  import React, { useState } from 'react'
  import { createRoot } from 'react-dom/client'
  import { AnimationOverlay } from '../src/AnimationOverlay.jsx'
  const diagrams = ['tree', 'cycle', 'funnel', 'pyramid', 'matrix', 'timeline', 'causal', 'venn', 'concept']
  function App() {
    const [i, setI] = useState(0)
    const d = diagrams[i]
    const event = {
      id: 'diag-' + d, at: Date.now(), text: '原句示例',
      animation: {
        scene: 'concept', motion: 'connect', subjects: ['模块', '预算', '交付', '结果'],
        emphasis: '', duration: 2.2, phase: 'evolve', beat: i + 1,
        transition: 'settle', mode: 'concept',
        thread: { stage: 'concept', motif: '模块', beat: i + 1, cast: [] },
        asset: { kind: 'chart', type: 'concept', diagram: d, label: '模块', values: [] },
      },
    }
    return <>
      <button onClick={() => setI((n) => (n + 1) % diagrams.length)}>下一个</button>
      <AnimationOverlay event={event} theme="ink" onClose={() => {}} />
    </>
  }
  createRoot(document.querySelector('main')).render(<App />)
`

async function client() {
  const entry = resolve('tests/virtual-concept-diagram.jsx')
  const { output } = await build({
    configFile: false,
    envFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'virtual-concept-diagram',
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
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean)
const executablePath = candidates.find((p) => existsSync(p))

test(
  'concept diagram templates render literal subjects without inventing text',
  {
    skip: !executablePath && 'Set CHROME_BIN to run Chromium interactions',
    timeout: 60000,
  },
  async (t) => {
    const { js, css } = await client()
    const browser = await chromium.launch({ executablePath })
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
    await page.goto('http://127.0.0.1:8279/')
    const labels = [
      '层级概念动效', '循环概念动效', '筛选概念动效', '分层概念动效',
      '矩阵概念动效', '时间轴概念动效', '因果概念动效', '交集概念动效', '概念动效',
    ]
    for (let i = 0; i < labels.length; i++) {
      if (i) await page.getByRole('button', { name: '下一个' }).click()
      const chart = page.locator('.motion-chart')
      assert.equal(await chart.count(), 1, labels[i])
      assert.equal(await chart.getAttribute('aria-label'), labels[i])
      const chips = await chart.locator('text.motion-chip').allTextContents()
      assert.ok(chips.length > 0, labels[i])
      for (const chip of chips)
        assert.ok(['模块', '预算', '交付', '结果'].includes(chip.trim()), labels[i] + ':' + chip)
    }
    assert.deepEqual(errors, [])
  },
)
