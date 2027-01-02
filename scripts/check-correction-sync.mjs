import { observeFieldPaint } from './field-paint-probe.mjs'
// Real React / Studio / projector with a virtual mic and deterministic local
// recognizer + writer responses. All HTTP and WS traffic stays in Playwright.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { build } from 'vite'
import { chromium } from 'playwright-core'
const out = process.env.UI_SHOTS
assert.ok(process.env.CHROME_BIN, '请用 CHROME_BIN 指定获准用于测试的浏览器程序')
if (out) await mkdir(out, { recursive: true })
const { output } = await build({
  configFile: false,
  envFile: false,
  logLevel: 'error',
  define: { 'import.meta.env.DEV': 'true' },
  build: {
    write: false,
    rollupOptions: { input: resolve('src/main.jsx'), output: { inlineDynamicImports: true } },
  },
})
const origin = 'http://127.0.0.1:8792'
const html =
  '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script type="module" src="/app.js"></script></body></html>'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--mute-audio',
  ],
})
const rows = ['今年经济学专业计划招收120人。', '今年金融学专业计划招收120人。']
let host, screen, send
async function shot(name) {
  if (!out) return
  await Promise.all(
    [host, screen].map((p, i) => p?.screenshot({ path: join(out, name + (i ? '大屏' : '讲者') + '.png') })),
  )
}
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    serviceWorkers: 'block',
  })
  await context.addInitScript(observeFieldPaint)
  context.setDefaultTimeout(12000)
  const errors = [],
    calls = []
  context.on('weberror', (e) => errors.push(e.error().message))
  await context.route('**/*', (route) => {
    const req = route.request(),
      url = new URL(req.url())
    if (url.origin !== origin) {
      errors.push(url.origin)
      return route.abort()
    }
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: html })
    if (url.pathname === '/app.js')
      return route.fulfill({
        contentType: 'text/javascript',
        body: output.find((a) => a.type === 'chunk').code,
      })
    if (url.pathname === '/app.css')
      return route.fulfill({
        contentType: 'text/css',
        body: output.find((a) => a.fileName.endsWith('.css')).source,
      })
    if (url.pathname === '/api/forma/status') return route.fulfill({ json: { whisper: true, qwen: true } })
    if (url.pathname === '/api/forma/outline') {
      const { text } = req.postDataJSON()
      calls.push(text)
      const outline = rows.flatMap((r, i) =>
        text.includes(r.slice(2, 7)) ? [{ label: i ? '金融学' : '经济学', points: ['计划招收120人'] }] : [],
      )
      return route.fulfill({ json: { outline } })
    }
    if (/^\/art\/[\w-]+\.webp$/u.test(url.pathname))
      return route.fulfill({ path: join('public', url.pathname) })
    if (url.pathname.startsWith('/api/')) errors.push(url.pathname)
    return route.abort()
  })
  await context.routeWebSocket('**/*', (ws) => {
    assert.ok(ws.url().startsWith('ws://127.0.0.1:8792/api/forma/listen?provider=whisper&'))
    send = (item) => ws.send(JSON.stringify(item))
    let received = 0
    ws.onMessage((data) => {
      if (data === ' ') send({ ready: true })
      if (Buffer.isBuffer(data) && data.byteLength === 4800 && ++received % 10 === 0)
        ws.send(JSON.stringify({ elapsed: received / 10 }))
      if (data === 'stop') send({ end: true })
    })
  })
  host = await context.newPage()
  const click = (name) => host.getByRole('button', { name, exact: true }).click()
  await host.goto(origin)
  await host.getByLabel('画布主题').fill('招生说明会')
  const infinite = host.getByRole('button', { name: '无限画布', exact: true })
  if ((await infinite.getAttribute('aria-pressed')) !== 'true') await infinite.click()
  await click('本次模型')
  await host.getByLabel('输入方式').selectOption('whisper')
  await host.getByLabel('观点整理').selectOption('qwen')
  await click('关闭')
  await click('开始收音')
  await host.getByRole('button', { name: '停止收音', exact: true }).waitFor()
  await click('实时转写')
  await host.getByLabel('麦克风输入电平').waitFor()
  await click('演示选项')
  ;[screen] = await Promise.all([context.waitForEvent('page'), click('打开独立投影窗口')])
  await screen.locator('.infinite-stage').waitFor()
  await click('并排显示')
  for (const [i, final] of rows.entries()) {
    send({ id: i + 1, final })
    await screen
      .locator('.field-node')
      .filter({ hasText: i ? '金融学' : '经济学' })
      .first()
      .waitFor()
  }
  await click('现场记录')
  await host.locator('.studio-actions').getByRole('button', { name: '停止收音' }).click()
  const record = host.locator('.record-item').filter({ hasText: '经济学专业' })
  await record.click()
  const old = '计划招收120人',
    now = '计划招收150人'
  const graph = async (p) =>
    p.locator('.field-node').evaluateAll((nodes) => nodes.map((n) => [n.dataset.id, window.painted(n)]))
  const before = await graph(screen)
  const ids = before.filter(([, text]) => text.includes(old)).map(([id]) => id)
  assert.equal(ids.length, 2, JSON.stringify(before))
  const jobs = calls.length
  const input = host.getByLabel('校对发言')
  await input.fill(rows[0].replace('120', '150'))
  await host.locator('.correction-outline ins').filter({ hasText: now }).waitFor()
  for (const sel of ['.correction-actions .confirm', '.correction-outline ins']) {
    const visible = await host.locator(sel).evaluate((el) => {
      const r = el.getBoundingClientRect()
      return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
    })
    assert.ok(visible, sel + ' was covered')
  }
  await shot('01预览')
  assert.deepEqual(await graph(screen), before)
  await host.locator('.correction-actions').getByText('取消').click()
  assert.deepEqual(await graph(screen), before)
  await record.click()
  await input.fill(rows[0].replace('120', '150'))
  await screen.evaluate((ids) => {
    window.dropped = []
    new MutationObserver(() => {
      for (const id of ids)
        if (!document.querySelector('.field-node[data-id="' + id + '"]')) window.dropped.push(id)
    }).observe(document.body, { subtree: true, childList: true })
  }, ids)
  await click('保存并更新画布')
  for (const p of [host, screen]) {
    await p.waitForFunction((t) => [...document.querySelectorAll('.field-node')].some(n => window.painted(n).includes(t)), now)
    const g = await graph(p)
    assert.ok(g.some(([id, text]) => id === ids[0] && text.includes(now)))
    assert.ok(g.some(([id, text]) => id === ids[1] && text.includes(old)))
  }
  assert.deepEqual(await screen.evaluate(() => window.dropped), [])
  assert.ok(await record.filter({ hasText: '150人' }).count())
  await screen.waitForFunction((t) => {
    const el = [...document.querySelectorAll('.field-node')].find((el) => window.painted(el).includes(t))
    const r = el?.getBoundingClientRect()
    return r && r.x > 3 && r.right < innerWidth && r.y > 3 && r.bottom < innerHeight
  }, now)
  await host.waitForTimeout(900)
  await shot('02同步')
  await host.locator('.studio-actions').getByText('撤销').click()
  await screen.waitForFunction(
    (t) =>
      [...document.querySelectorAll('.field-node')].filter((n) => window.painted(n).includes(t)).length === 2,
    old,
  )
  assert.ok(await record.filter({ hasText: '120人' }).count())
  assert.deepEqual(await graph(screen), before)
  // A paraphrase of the entire sentence has no safe automatic match.
  // The keyboard shortcut and the button must enforce the same review.
  await record.click()
  await input.fill('本科经济学今年拟录取一百六十名学生。')
  const approve = host.locator('.correction-review input')
  const save = host.locator('.correction-actions .confirm')
  await approve.waitFor()
  assert.ok(await save.isDisabled())
  await input.press('Meta+Enter')
  await host.getByRole('alert').filter({ hasText: '请先核对' }).waitFor()
  assert.deepEqual(await graph(screen), before)
  await approve.check()
  const point = host.getByLabel('校对要点 · 经济学')
  await point.fill('拟录取160人')
  assert.ok(!(await approve.isChecked()))
  assert.ok(await save.isDisabled())
  await approve.check()
  await shot('03核对')
  assert.deepEqual(await graph(screen), before)
  await save.click()
  await screen.waitForFunction((t) => [...document.querySelectorAll('.field-node')].some(n => window.painted(n).includes(t)), '拟录取160人')
  assert.ok((await graph(screen)).some(([id, text]) => id === ids[1] && text.includes(old)))
  await host.locator('.studio-actions').getByText('撤销').click()
  await screen.waitForFunction(
    (t) =>
      [...document.querySelectorAll('.field-node')].filter((n) => window.painted(n).includes(t)).length === 2,
    old,
  )
  assert.deepEqual(await graph(screen), before)
  assert.equal(calls.length, jobs)
  assert.deepEqual(errors, [])
  console.log('✓ 校对预览、取消、保存、原节点同步、同值隔离、双屏撤销、歧义核对与快捷键通过，额外模型请求 0')
  await context.close()
} catch (e) {
  if (host) {
    console.log((await host.locator('body').innerText()).slice(0, 680))
    await shot('故障')
  }
  throw e
} finally {
  await browser.close()
}
