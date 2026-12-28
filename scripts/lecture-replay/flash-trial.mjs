// Only for the explicit DeepSeek A/B trial in an isolated signed application.
// Use the project’s native credential helper. Never put credentials into the renderer, arguments, files or logs.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { keyStore, macEntries, savedProviders } from '../../server/credentials.js'

export async function setupFlash(instance, page, url) {
  assert.equal(url, 'http://127.0.0.1:48377/')
  const vault = keyStore({}, await macEntries())
  await vault.load(savedProviders())
  await vault.unlock('deepseek')
  assert.ok(vault.env.DEEPSEEK_API_KEY, '未配置 DeepSeek')
  const result = await instance.evaluate(
    async ({ app, session, BrowserWindow }, { url, secret }) => {
      if (
        !app.isPackaged ||
        app.name !== '织语试用版' ||
        !BrowserWindow.getAllWindows()[0].webContents.getURL().startsWith(url)
      )
        throw Error('试用环境不符合要求')
      const response = await session.defaultSession.fetch(url + 'api/forma/credentials', {
        method: 'POST',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json', Origin: new URL(url).origin },
        body: JSON.stringify({ action: 'save', provider: 'deepseek', persist: false, secret }),
      })
      if (!response.ok) return response.status
      const remoteFetch = globalThis.fetch
      const requests = []
      globalThis.flashAudit = requests
      globalThis.fetch = async (endpoint, init) => {
        if (!String(endpoint).startsWith('https://')) return remoteFetch(endpoint, init)
        if (
          endpoint !== 'https://api.deepseek.com/chat/completions' ||
          requests.length >= 25 ||
          JSON.parse(init.body).model !== 'deepseek-flash'
        )
          throw Error('超出本次提炼测试范围')
        const record = { model: 'deepseek-flash', at: Date.now() }
        requests.push(record)
        const res = await remoteFetch(endpoint, init)
        record.http = res.status
        record.end = Date.now()
        return res
      }
      return response.status
    },
    { url, secret: vault.env.DEEPSEEK_API_KEY },
  )
  assert.equal(result, 200, '未能在试用会话中启用临时提炼')
  await page.reload()
  await page.getByRole('button', { name: '示例画布', exact: true }).waitFor()
}
export async function saveFlashMeter(instance, out, user) {
  const calls = await instance.evaluate(() => globalThis.flashAudit)
  const meterFile = join(user, 'usage-v1.json')
  const meter = existsSync(meterFile) ? JSON.parse(readFileSync(meterFile, 'utf8')) : null
  const audit = { calls, providers: meter?.providers }
  writeFileSync(join(out, 'meter.json'), JSON.stringify(audit, null, 2), { mode: 0o600 })
  console.log('DeepSeek isolated meter', meter?.providers?.deepseek || 'no charges recorded')
}
