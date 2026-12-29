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
