import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

// Keep the real Railway entry point and request handlers. Bind its ephemeral
// listener only on loopback and report the port without racing another test.
const loopback = `
  import { Server } from 'node:http'
  const listen = Server.prototype.listen
  Server.prototype.listen = function () {
    return listen.call(this, 0, '127.0.0.1', () => process.send(this.address().port))
  }
`

test('Railway 课堂汇报与工作台使用同一口令，登录只返回固定目标', { timeout: 15000 }, async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'zhiyu-railway-'))
  const domain = 'zhiyu.test'
  const password = randomUUID()
  const index = '<title>织语工作台</title>'
  const talk = '<title>课堂汇报</title><main>投影内容</main>'
  await mkdir(join(cwd, 'dist'))
  await writeFile(join(cwd, 'dist/index.html'), index)
  await writeFile(join(cwd, 'dist/talk.html'), talk)

  // Railway ships without the desktop keyring. Disable native add-ons here,
  // too, and never pass the developer's credentials to the child process.
  const server = fork(fileURLToPath(new URL('../server/railway.js', import.meta.url)), [], {
    cwd,
    execArgv: ['--no-addons', '--import', 'data:text/javascript,' + encodeURIComponent(loopback)],
    env: { HOME: cwd, USERPROFILE: cwd, RAILWAY_PUBLIC_DOMAIN: domain, ZH_ACCESS: password, PORT: '0' },
  })
  const exited = once(server, 'exit')
  t.after(async () => {
    server.kill()
    await exited
    await rm(cwd, { recursive: true, force: true })
  })
  const [port] = await Promise.race([
    once(server, 'message'),
    exited.then(([code]) => assert.fail('Railway startup failed, exit ' + code)),
  ])

  async function send(path, body, cookie) {
    const headers = { host: domain, origin: 'https://' + domain }
    if (body) headers['content-type'] = 'application/x-www-form-urlencoded'
    if (cookie) headers.cookie = cookie
    const req = request({ host: '127.0.0.1', port, path, method: body ? 'POST' : 'GET', headers })
    const pending = once(req, 'response')
    req.end(body)
    const [res] = await pending
    let text = ''
    for await (const chunk of res.setEncoding('utf8')) text += chunk
    assert.equal(res.headers['cache-control'], 'no-store')
    return { status: res.statusCode, headers: res.headers, text }
  }

  const form = /<form[^>]*action="\/login\?view=talk"/
  const initial = await send('/talk')
  assert.equal(initial.status, 200)
  assert.match(initial.text, form)
  assert.match(initial.text, /课堂汇报/)
  assert.ok(!initial.text.includes('投影内容'))
  assert.equal((await send('/talk.html')).status, 401)
  assert.equal((await send('/api/forma/status', '{}')).status, 401)
  assert.match((await send('/')).text, /<form[^>]*action="\/login"/)
  const denied = await send('/login?view=talk', 'password=incorrect')
  assert.equal(denied.status, 401)
  assert.match(denied.text, form)
  assert.equal(denied.headers['set-cookie'], undefined)

  const login = await send('/login?view=talk', 'password=' + password)
  assert.equal(login.status, 303)
  assert.equal(login.headers.location, '/talk')
  assert.match(login.headers['set-cookie'][0], /HttpOnly; Secure; SameSite=Strict; Path=\//)
  const cookie = login.headers['set-cookie'][0].split(';')[0]
  const page = await send('/talk', undefined, cookie)
  assert.equal(page.status, 200)
  assert.match(page.headers['content-type'], /^text\/html/)
  assert.equal(page.text, talk)
  assert.equal((await send('/', undefined, cookie)).text, index)
  for (const target of ['/login', '/login?view=unknown']) {
    const result = await send(target, 'password=' + password)
    assert.equal(result.status, 303)
    assert.equal(result.headers.location, '/')
  }
})
