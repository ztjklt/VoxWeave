import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { build } from 'vite'
import { chromium } from 'playwright-core'
import { prefKey, vendors } from '../src/ai.js'

// This client has no backend. Chromium requests are intercepted before they leave
// the temporary profile, including credentials, status and usage.
async function client() {
  const entry = resolve('tests/virtual-settings.jsx')
  const source = `
    import React from 'react'
    import {createRoot} from 'react-dom/client'
    import {StudioSetup} from '../src/Studio.jsx'
    import '../src/style.css'
    import '../src/polish.css'
    import '../src/ai.css'
    import '../src/ink.css'
    import '../src/inkPanels.css'
    createRoot(document.querySelector('main')).render(
      <div className="app is-ink">
        <StudioSetup close={() => {}} enter={(data) => window.canvas = data} />
      </div>
    )
  `
  const { output } = await build({
    configFile: false,
    envFile: false,
    logLevel: 'error',
    mode: 'desktop',
    plugins: [
      {
        name: 'settings-test',
        resolveId: (id) => (id === entry ? entry : null),
        load: (id) => (id === entry ? source : null),
      },
    ],
    build: { write: false, rollupOptions: { input: entry, output: { inlineDynamicImports: true } } },
  })
  return {
    js: output.find((item) => item.type === 'chunk').code,
    css: output.find((item) => item.fileName.endsWith('.css')).source,
  }
}

const executablePath =
  process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
test(
  '模型设置浮窗区分本次与默认，切换服务和关闭浮窗后保留创建草稿',
  {
    skip: !existsSync(executablePath) && 'Set CHROME_BIN to run Chromium interactions',
    timeout: 30000,
  },
  async (t) => {
    const { js, css } = await client()
    const browser = await chromium.launch({ executablePath })
    t.after(() => browser.close())
    const page = await browser.newPage({ reducedMotion: 'reduce' })
    page.setDefaultTimeout(4000)
    const errors = []
    const actions = []
    const tails = { deepseek: 'D001', openai: 'O002', aliyun: 'A003' }
    const workspace = 'beijing-test-space'
    const replacement = 'mock-aliyun-key-A904'
    const changes = []
    const providers = {
      whisper: true,
      speakers: true,
      deepseek: true,
      openai: true,
      gemini: false,
      aliyun: false,
    }
    const status = () => ({
      ...providers,
      credentials: Object.fromEntries(
        Object.keys(vendors).map((id) => [
          id,
          {
            enabled: providers[id],
            canPersist: false,
            source: providers[id] ? 'memory' : 'none',
            tail: providers[id] ? tails[id] : '',
          },
        ]),
      ),
    })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/*', (r) => {
      const { pathname } = new URL(r.request().url())
      if (pathname === '/')
        return r.fulfill({
          contentType: 'text/html',
          body: '<style>' + css + '</style><main></main><script type=module src="/client.js"></script>',
        })
      if (pathname === '/client.js') return r.fulfill({ contentType: 'text/javascript', body: js })
      if (pathname === '/api/forma/status') return r.fulfill({ json: status() })
      if (pathname === '/api/forma/credentials') {
        const { action, provider, secret, workspace: space, persist } = r.request().postDataJSON()
        actions.push([action, provider])
        if (provider === 'aliyun')
          changes.push({ action, correctSecret: secret === replacement, space, persist })
        if (action === 'test' && secret === 'invalid-credential')
          return r.fulfill({ status: 400, json: { error: '密钥无效' } })
        if (action === 'save') tails[provider] = secret.slice(-4)
        if (action !== 'test') providers[provider] = action === 'save'
        return r.fulfill({
          json: {
            ...status(),
            // A connection probe returns the active key's metadata, not the draft's.
            ...(action === 'test' && { notice: '已连接，当前尾号 ' + (tails[provider] || '无'), checks: [] }),
          },
        })
      }
      if (pathname === '/api/forma/usage') return r.fulfill({ status: 503, json: { error: '测试离线' } })
      if (pathname.startsWith('/api/')) errors.push(pathname)
      return r.abort()
    })
    await page.addInitScript(() => {
      window.zhiyu = { desktop: true }
    })
    await page.goto('http://127.0.0.1:8201/')
    const button = (name) => page.getByRole('button', { name, exact: true })
    const click = (name) => button(name).click()
    const selection = (name) => page.getByRole('combobox', { name, exact: true })
    const hub = page.locator('.key-hub')
    const row = (id) => hub.getByRole('group', { name: vendors[id], exact: true })
    const keyAction = (id, name) => row(id).getByRole('button', { name, exact: true })
    const prefs = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), prefKey)
    const checkWidth = async () => {
      const overflow = await page
        .locator('.ai-window, .ai-tabs, .ai-scroll, .key-hub')
        .evaluateAll((els) =>
          els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.className),
        )
      assert.deepEqual(overflow, [])
    }
    await page.getByPlaceholder('选填，默认为现场试讲').fill('河岸步道')
    await page.getByPlaceholder('一句想讨论的问题（选填）').fill('谁来维护')
    await page.getByRole('textbox', { name: /专有名词/ }).fill('书展')
    await click('模型设置')
    await selection('输入方式').selectOption('whisper')
    await selection('观点整理').selectOption('excerpt')
    assert.equal(await prefs(), null)
    await click('恢复默认')
    assert.equal(await selection('观点整理').inputValue(), 'deepseek')
    await selection('输入方式').selectOption('whisper')
    await selection('观点整理').selectOption('excerpt')
    await click('默认模型')
    await selection('实时导图').selectOption('openai')
    await selection('按需配图').selectOption('local')
    await selection('会议纪要').selectOption('gemini')
    await checkWidth()
    await page.setViewportSize({ width: 320, height: 568 })
    await checkWidth()
    await click('会议纪要 · 管理 Gemini 密钥')
    await checkWidth()
    await row('gemini').getByLabel('Gemini API Key').fill('mock-gemini-key-G004')
    await keyAction('gemini', '测试连接').click()
    await row('gemini').getByText(/尚未保存/).waitFor()
    await keyAction('gemini', '保存密钥').click()
    await keyAction('gemini', '替换密钥').click()
    await keyAction('gemini', '取消').click()
    await click('用量与费用')
    await page.getByText('暂时无法读取本机用量').waitFor()
    await checkWidth()
    await click('本次使用')
    await checkWidth()
    assert.equal(await selection('观点整理').inputValue(), 'openai')
    assert.equal(await selection('输入方式').inputValue(), 'whisper')
    await selection('观点整理').selectOption('gemini')
    await page.keyboard.press('Escape')
    await page.locator('.ai-window').waitFor({ state: 'hidden' })
    assert.equal(await button('模型设置').evaluate((node) => document.activeElement === node), true)
    await click('创建画布')
    const canvas = await page.evaluate(() => window.canvas)
    assert.equal(canvas.title, '河岸步道')
    assert.equal(canvas.subtitle, '谁来维护')
    assert.equal(canvas.hints, '书展')
    assert.equal(canvas.writer, 'gemini')
    assert.equal(canvas.speech, 'whisper')
    assert.deepEqual(await prefs(), { writer: 'openai', art: 'local', minutes: 'gemini' })
    assert.deepEqual(actions, [
      ['test', 'gemini'],
      ['save', 'gemini'],
    ])

    // A separate launch with exactly three configured providers. Replacing the
    // speech key must not affect the two other rows or change model choices.
    providers.openai = false
    providers.aliyun = true
    const defaults = { speech: 'aliyun', writer: 'gemini', minutes: 'deepseek-flash', art: 'gemini' }
    await page.evaluate(([key, value]) => localStorage.setItem(key, JSON.stringify(value)), [prefKey, defaults])
    await page.reload()
    await click('模型设置')
    await click('默认模型')
    await click('语音转文字 · 管理 阿里百炼 密钥')
    await hub.waitFor()
    assert.equal(await hub.locator('form').count(), 0)
    await click('默认模型')
    await click('API 密钥')
    await hub.waitFor()
    for (const id of ['aliyun', 'gemini', 'deepseek']) {
      await keyAction(id, '替换密钥').waitFor()
      assert.equal(await row(id).getAttribute('data-provider'), id)
      assert.ok((await row(id).innerText()).includes(tails[id]))
    }
    assert.equal(await row('openai').count(), 0)
    await click('其他服务')
    await row('openai').waitFor()
    assert.equal(await keyAction('openai', '替换密钥').count(), 0)
    await checkWidth()
    const aliyun = row('aliyun')
    const key = aliyun.getByLabel('阿里百炼 API Key', { exact: true })
    const space = aliyun.getByLabel('北京工作空间 ID', { exact: true })
    const edit = keyAction('aliyun', '替换密钥')
    const probe = keyAction('aliyun', '测试连接')
    const save = keyAction('aliyun', '保存密钥')
    await edit.click()
    assert.equal(await key.getAttribute('type'), 'password')
    assert.equal(await key.inputValue(), '')
    await key.fill(replacement)
    assert.equal(await save.isDisabled(), true)
    assert.equal(await probe.isDisabled(), true)
    await key.press('Enter')
    assert.deepEqual(changes, [])
    await space.fill(workspace)
    await checkWidth()
    await probe.click()
    await aliyun.getByText(/尚未保存/).waitFor()
    assert.deepEqual(changes, [{ action: 'test', correctSecret: true, space: workspace, persist: false }])
    assert.equal(tails.aliyun, 'A003')
    await keyAction('aliyun', '取消').click()
    await edit.waitFor()
    assert.match(await aliyun.innerText(), /A003/)
    assert.doesNotMatch(await aliyun.innerText(), /A904/)
    await edit.click()
    assert.equal(await key.inputValue(), '')
    assert.equal(await space.inputValue(), '')
    await space.fill(workspace)
    await key.fill(replacement)
    await save.click()
    await edit.waitFor()
    assert.match(await aliyun.innerText(), /A904/)
    assert.doesNotMatch(await aliyun.innerText(), /A003|mock-aliyun-key/)
    assert.ok((await row('gemini').innerText()).includes('G004'))
    assert.ok((await row('deepseek').innerText()).includes('D001'))
    assert.deepEqual(changes, [
      { action: 'test', correctSecret: true, space: workspace, persist: false },
      { action: 'save', correctSecret: true, space: workspace, persist: false },
    ])
    assert.deepEqual(actions.slice(2), [['test', 'aliyun'], ['save', 'aliyun']])
    await keyAction('gemini', '替换密钥').click()
    await row('gemini').getByLabel('Gemini API Key').fill('invalid-credential')
    await keyAction('gemini', '测试连接').click()
    await row('gemini').getByText(/密钥无效/).waitFor()
    assert.equal(await keyAction('gemini', '保存密钥').isDisabled(), true)
    assert.equal(tails.gemini, 'G004')
    await keyAction('gemini', '取消').click()
    assert.deepEqual(await prefs(), defaults)
    assert.equal(await page.evaluate((value) => JSON.stringify(localStorage).includes(value), replacement), false)
    await checkWidth()
    assert.deepEqual(errors, [])
  },
)

test(
  '设置内解锁后按实际服务折叠，手动展开或收起后刷新保持选择',
  {
    skip: !existsSync(executablePath) && 'Set CHROME_BIN to run Chromium interactions',
    timeout: 30000,
  },
  async (t) => {
    const { js, css } = await client()
    const browser = await chromium.launch({ executablePath })
    t.after(() => browser.close())
    const page = await browser.newPage({ reducedMotion: 'reduce' })
    page.setDefaultTimeout(4000)
    const origin = 'http://127.0.0.1:8201'
    const accountVersion = '00000000-0000-0000-0000-000000000000.0.0.0.0'
    const actions = []
    let ready = false, blocked = 0, errors = 0
    const status = () => ({
      runtime: 'local',
      desktopProfile: ready ? 'ready' : 'locked',
      keyPreparation: true,
      accountVersion,
      ...Object.fromEntries(Object.keys(vendors).map(id => [id, ready])),
      credentials: Object.fromEntries(Object.keys(vendors).map(id => [id, {
        enabled: ready,
        source: !ready ? 'none' : id === 'aliyun' ? 'memory' : 'keychain',
        deferred: false,
      }])),
    })
    page.on('pageerror', () => { errors++ })
    await page.route('**/*', route => {
      const req = route.request()
      const url = req.url()
      if (req.method() === 'GET' && url === origin + '/')
        return route.fulfill({
          contentType: 'text/html',
          body: '<link rel="icon" href="data:,"><style>' + css +
            '</style><main></main><script type=module src="/client.js"></script>',
        })
      if (req.method() === 'GET' && url === origin + '/client.js')
        return route.fulfill({ contentType: 'text/javascript', body: js })
      if (req.method() === 'POST' && url === origin + '/api/forma/status')
        return route.fulfill({ json: status() })
      if (req.method() === 'POST' && req.headers()['x-zhiyu-account-version'] === accountVersion) {
        const body = req.postDataJSON()
        if (url === origin + '/api/forma/stage-keys' && !ready && body.provider === 'desktop' &&
            body.approved === true && Object.keys(body).length === 2) {
          actions.push('unlock')
          ready = true
          return route.fulfill({ json: { ready } })
        }
        if (url === origin + '/api/forma/credentials' && ready && body.action === 'test' &&
            ['openai', 'deepseek'].includes(body.provider) && Object.keys(body).length === 2) {
          actions.push(body.provider)
          return route.fulfill({ json: { ...status(), checks: [] } })
        }
      }
      blocked++
      return route.abort()
    })
    await page.addInitScript(() => { window.zhiyu = { desktop: true } })
    await page.goto(origin + '/')
    const button = (root, name) => root.getByRole('button', { name, exact: true })
    await button(page, '模型设置').click()
    const panel = page.locator('.ai-window.config')
    await button(panel, 'API 密钥').click()
    await button(panel, '解锁本机配置').click()
    const row = id => panel.getByRole('group', { name: vendors[id], exact: true })
    const more = button(panel, '其他服务')
    const expanded = async value => {
      assert.equal(await more.getAttribute('aria-expanded'), String(value))
      assert.equal(await row('openai').count(), Number(value))
    }
    const probe = async id => {
      await button(row(id), '测试连接').click()
      await row(id).getByText(/连接测试通过/).waitFor()
    }
    await panel.getByText('已配置 3 / 3', { exact: true }).waitFor()
    await row('aliyun').getByText('本次有效', { exact: true }).waitFor()
    await row('deepseek').getByText('已保存', { exact: true }).waitFor()
    const stage = panel.locator('.stage-access[data-state="ready"]')
    assert.equal(await stage.locator('strong').innerText(), '已自动载入 · DeepSeek、Gemini')
    assert.equal(await stage.locator('small').innerText(), '可逐项测试连接。余额和调用权限请向服务商确认。')
    assert.equal(await stage.locator('.lucide-shield-check').count(), 1)
    assert.equal(await button(row('deepseek'), '测试连接').evaluate(el => {
      const ids = el.getAttribute('aria-describedby').split(' ')
      return ids.map(id => document.getElementById(id)?.textContent).join(' ').startsWith('DeepSeek 已保存')
    }), true)
    await expanded(false)
    assert.deepEqual(actions, ['unlock'])

    await more.click()
    await probe('openai')
    await expanded(true)
    await more.click()
    await expanded(false)
    // A newly read preference leaves only two primary services. The automatic
    // default would expand the remaining rows, but the user just closed them.
    await page.evaluate(key => localStorage.setItem(key, JSON.stringify({ speech: 'local' })), prefKey)
    await probe('deepseek')
    await panel.getByText('已配置 2 / 2', { exact: true }).waitFor()
    await expanded(false)
    assert.deepEqual(actions, ['unlock', 'openai', 'deepseek'])
    assert.equal(blocked, 0)
    assert.equal(errors, 0)
  },
)

test(
  '待授权、未获授权、配置变化都有明确说明，窄窗和键盘操作只准备当前一项',
  {
    skip: !existsSync(executablePath) && 'Set CHROME_BIN to run Chromium interactions',
    timeout: 30000,
  },
  async (t) => {
    const { js, css } = await client()
    const browser = await chromium.launch({ executablePath })
    t.after(() => browser.close())
    const page = await browser.newPage({ reducedMotion: 'reduce' })
    page.setDefaultTimeout(4000)
    const origin = 'http://127.0.0.1:8201'
    let calls = 0, blocked = 0
    const version = () => '00000000-0000-0000-0000-000000000000.' + (calls === 2 ? 1 : 0) + '.0.0.0'
    function status() {
      const state = {
        runtime: 'local', desktopProfile: 'ready', keyPreparation: true,
        accountVersion: version(), credentials: {},
      }
      for (const id of Object.keys(vendors)) {
        const enabled = id !== 'openai'
        state[id] = enabled
        state.credentials[id] = { source: enabled ? 'keychain' : 'none', deferred: enabled, enabled }
      }
      return state
    }
    await page.route('**/*', route => {
      const req = route.request()
      const url = req.url()
      if (req.method() === 'GET' && url === origin + '/')
        return route.fulfill({
          contentType: 'text/html',
          body: '<link rel="icon" href="data:,"><style>' + css +
            '</style><main></main><script type=module src="/client.js"></script>',
        })
      if (req.method() === 'GET' && url === origin + '/client.js')
        return route.fulfill({ contentType: 'text/javascript', body: js })
      if (req.method() === 'POST' && url === origin + '/api/forma/status')
        return route.fulfill({ json: status() })
      if (req.method() === 'POST' && url === origin + '/api/forma/stage-keys' &&
          req.headers()['x-zhiyu-account-version'] === version() && calls < 2) {
        const body = req.postDataJSON()
        if (body.provider === 'aliyun' && body.approved === true && Object.keys(body).length === 2) {
          calls++
          if (calls === 1) return route.fulfill({
            status: 400, json: { error: '未获钥匙串授权。已停止准备，可重试或选用本机模型。' },
          })
          return route.fulfill({
            status: 409, json: { accountVersion: version(), error: '服务账号已变更，请重新确认本场授权。' },
          })
        }
      }
      blocked++
      return route.abort()
    })
    await page.addInitScript(() => { window.zhiyu = { desktop: true } })
    await page.goto(origin + '/')
    await page.getByRole('button', { name: '模型设置', exact: true }).click()
    const panel = page.locator('.ai-window.config')
    await panel.getByRole('button', { name: 'API 密钥', exact: true }).click()
    const approve = panel.getByRole('button', { name: '授权并保存 阿里百炼', exact: true })
    const summary = panel.locator('.stage-access')
    const inspect = async (state, icon, title) => {
      await panel.locator('.stage-access[data-state="' + state + '"]').waitFor()
      const label = summary.locator('[role=status]')
      assert.equal(await label.getAttribute('aria-live'), 'polite')
      assert.equal(await label.getAttribute('aria-atomic'), 'true')
      assert.equal(await approve.getAttribute('aria-describedby'), await label.getAttribute('id'))
      assert.equal(await label.locator('strong').innerText(), title + ' · 阿里百炼、DeepSeek、Gemini')
      assert.equal(await summary.locator('.lucide-' + icon + '[aria-hidden=true]').count(), 1)
      assert.equal(await summary.getAttribute('data-ready'), 'false')
    }
    await inspect('pending', 'key-round', '待授权')
    for (const [width, height] of [[1120, 820], [768, 820], [480, 820], [320, 568]]) {
      await page.setViewportSize({ width, height })
      const overflow = await panel.locator('.ai-tabs, .ai-scroll, .key-hub, .key-heading, .stage-access, .key-row')
        .evaluateAll(nodes => nodes.some(node => node.scrollWidth > node.clientWidth + 1))
      assert.equal(overflow, false)
      const box = await approve.boundingBox()
      assert.ok(box && box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= height)
    }
    assert.equal(calls, 0)
    await approve.press('Enter')
    await inspect('paused', 'circle-pause', '授权已暂停')
    assert.match(await summary.innerText(), /未获钥匙串授权。已停止准备/)
    assert.equal(calls, 1)
    await approve.press('Space')
    await inspect('changed', 'refresh-cw', '请重新确认')
    assert.match(await summary.innerText(), /服务配置已变更/)
    assert.equal(calls, 2)
    assert.equal(blocked, 0)
  },
)

for (const [scenario, title, source] of [
  ['one', '仅移除当前服务'],
  ['all', '移除全部密钥'],
  ['waiting', '移除当前服务后另一项仍待授权'],
  ['fallback', '移除生图服务后默认选项变化'],
  ['env', '移除后改用环境变量', 'env'],
  ['memory', '换成本次使用的临时项', 'memory'],
  ['saved', '换成另一份已保存项', 'keychain'],
  ['next', '当前项换号且另一项仍待授权', 'keychain'],
]) test(
  '准备过程中' + title + '，迟到的成功不恢复旧项，也不代替其他服务授权',
  {
    skip: !existsSync(executablePath) && 'Set CHROME_BIN to run Chromium interactions',
    timeout: 30000,
  },
  async (t) => {
    const { js, css } = await client()
    const browser = await chromium.launch({ executablePath })
    t.after(() => browser.close())
    const page = await browser.newPage({ reducedMotion: 'reduce' })
    page.setDefaultTimeout(4000)
    const origin = 'http://127.0.0.1:8201'
    const provider = scenario === 'fallback' ? 'gemini' : 'aliyun'
    const wasPresent = id => id !== 'openai' || scenario === 'fallback'
    const revised = id => wasPresent(id) && (scenario === 'all' || id === provider)
    const otherPending = scenario === 'waiting' || scenario === 'next'
    const first = '00000000-0000-0000-0000-000000000000.0.0.0.0'
    const next = ['00000000-0000-0000-0000-000000000000',
      ...['aliyun', 'deepseek', 'openai', 'gemini'].map(id => Number(revised(id)))].join('.')
    let calls = 0, blocked = 0
    function snapshot() {
      const data = {
        runtime: 'local', desktopProfile: 'ready', keyPreparation: true,
        accountVersion: calls ? next : first, credentials: {},
      }
      for (const id of Object.keys(vendors)) {
        const changed = calls > 0 && revised(id)
        const enabled = wasPresent(id) && (!changed || !!source)
        const waiting = id === provider || (otherPending && id === 'deepseek')
        data[id] = enabled
        data.credentials[id] = {
          enabled, source: enabled ? (changed ? source : 'keychain') : 'none',
          deferred: enabled && waiting && !changed,
        }
      }
      return data
    }
    await page.route('**/*', route => {
      const req = route.request(), url = req.url()
      if (req.method() === 'GET' && url === origin + '/')
        return route.fulfill({
          contentType: 'text/html',
          body: '<link rel="icon" href="data:,"><style>' + css +
            '</style><main></main><script type=module src="/client.js"></script>',
        })
      if (req.method() === 'GET' && url === origin + '/client.js')
        return route.fulfill({ contentType: 'text/javascript', body: js })
      if (req.method() === 'POST' && url === origin + '/api/forma/status')
        return route.fulfill({ json: snapshot() })
      if (req.method() === 'POST' && url === origin + '/api/forma/stage-keys' && !calls &&
          req.headers()['x-zhiyu-account-version'] === first) {
        const body = req.postDataJSON()
        if (body.provider === provider && body.approved === true && Object.keys(body).length === 2) {
          // A different window removes or replaces the entry while the earlier
          // success is in transit. The next status read must take priority.
          calls++
          return route.fulfill({ json: { ready: true } })
        }
      }
      blocked++
      return route.abort()
    })
    await page.addInitScript(() => { window.zhiyu = { desktop: true } })
    await page.goto(origin + '/')
    const panel = page.locator('.ai-window.config')
    const open = async () => {
      await page.getByRole('button', { name: '模型设置', exact: true }).click()
      await panel.getByRole('button', { name: 'API 密钥', exact: true }).click()
      await panel.locator('.key-hub').waitFor()
    }
    const row = panel.locator('.key-row[data-provider="' + provider + '"]')
    const pending = row.locator('.key-state[data-state="pending"]')
    const stage = panel.locator('.stage-access')
    await open()
    await pending.waitFor()
    assert.equal(calls, 0)
    await panel.getByRole('button', { name: '授权并保存 ' + vendors[provider], exact: true }).click()
    await pending.waitFor({ state: 'detached' })
    assert.deepEqual(await stage.locator('strong').allInnerTexts(), ['已停止准备 · ' + vendors[provider]])
    assert.equal(await stage.getAttribute('data-state'), 'changed')
    assert.equal(await stage.getAttribute('data-ready'), 'false')
    const details = {
      env: /环境变量/, memory: /临时密钥.*本次有效/, keychain: /已保存的密钥已变更/,
    }
    assert.match(await stage.innerText(), details[source] || /密钥已移除/)
    assert.doesNotMatch(await stage.innerText(), /成功|已自动载入|DeepSeek/)
    assert.equal(await stage.locator('button').count(), 0)
    assert.equal(await panel.locator('input, .ai-ok').count(), 0)
    await page.keyboard.press('Escape')
    await panel.waitFor({ state: 'hidden' })
    await open()
    if (!(await row.count())) await panel.getByRole('button', { name: '其他服务', exact: true }).click()
    const current = { env: 'configured', memory: 'temporary', keychain: 'saved' }
    assert.equal(await row.locator('.key-state').getAttribute('data-state'), current[source] || 'missing')
    assert.equal(await panel.locator('input, .ai-ok, .stage-access[data-state="changed"]').count(), 0)
    assert.equal(await stage.locator('button').count(), otherPending ? 1 : 0)
    if (otherPending) assert.equal(await stage.locator('button').innerText(), '授权并保存 DeepSeek')
    if (scenario === 'all') assert.equal(await stage.count(), 0)
    assert.equal(calls, 1)
    assert.equal(blocked, 0)
  },
)
