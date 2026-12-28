// Development-only playback proof. This application can observe only its
// own two local, read-only rehearsals. No desktop capture or remote pages.
const { app, BrowserWindow, session, ipcMain } = require('electron')
const { writeFileSync, mkdirSync, appendFileSync } = require('node:fs')
const { join } = require('node:path')
const { createServer } = require('node:http')
const { createReadStream } = require('node:fs')
const base = require('./fixture.json')
const output = join(base, 'output/album/capture')
const local = join(base, 'release/画中有声')
const pages = ['织语·画中有声.html', '原声实测·全程回放.html']
let files

let window,
  active,
  sequence = 0
mkdirSync(output, { recursive: true })
const log = (o) => appendFileSync(join(output, 'sessions.log'), JSON.stringify(o) + '\n')
process.on('uncaughtException', (e) => log({ failure: String(e).slice(0, 320) }))
process.on('unhandledRejection', (e) => log({ failure: String(e).slice(0, 320) }))
app.on('child-process-gone', (_e, d) => log({ child: d.type, error: d.reason }))
function stop() {
  if (!active) return
  const { dir, count, stamp, start, which } = active
  active = null
  window.webContents.endFrameSubscription()
  log({ dir, count, seconds: (performance.now() - stamp) / 1000, start, which })
  window.setTitle('织语 · 已完成本窗口采样')
}
app.whenReady().then(async () => {
  log({ ready: Date.now() })
  session.defaultSession.setPermissionRequestHandler((_, __, callback) => callback(false))
  session.defaultSession.setPermissionCheckHandler(() => false)
  const server = createServer((req, res) => {
    const name = pages[['/album', '/replay'].indexOf(req.url)]
    if (!name || req.headers.host !== server.address().address + ':' + server.address().port) {
      res.writeHead(404)
      res.end()
      return
    }
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy':
        "connect-src 'none';media-src data: blob:; img-src data: blob:; font-src data:",
    })
    createReadStream(join(local, name)).pipe(res)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  files = ['album', 'replay'].map((name) => 'http://127.0.0.1:' + server.address().port + '/' + name)
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (d, c) =>
    c({ cancel: !files.includes(d.url) }),
  )
  window = new BrowserWindow({
    width: 1280,
    height: 800,
    useContentSize: true,
    resizable: false,
    backgroundColor: '#faf7ec',
    title: '织语 · 试讲画面采样',
    webPreferences: {
      preload: join(__dirname, 'clock.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
    },
  })
  window.setMenu(null)
  const web = window.webContents
  web.on('did-finish-load', () => log({ loaded: web.getURL().split('/').at(-1) }))
  web.on('did-fail-load', (_e, code, msg) => log({ code, msg }))
  web.on('console-message', (_e, d) => {
    if (d.level === 'error') log({ error: d.message.slice(0, 180) })
  })
  web.on('render-process-gone', (_e, d) => log({ reason: d.reason, exit: d.exitCode }))
  log({ created: Date.now() })
  window.on('page-title-updated', (e) => e.preventDefault())
  web.on('will-navigate', (e) => e.preventDefault())
  web.setWindowOpenHandler(() => ({ action: 'deny' }))
  web.on('before-input-event', (_, input) => {
    if (input.type !== 'keyDown' || !input.meta || !['1', '2'].includes(input.key)) return
    stop()
    web.loadURL(files[Number(input.key) - 1])
  })
  ipcMain.on('sample-lesson', (e, kind, time) => {
    const which = files.indexOf(web.getURL())
    if (which < 0 || e.sender !== web || e.senderFrame !== web.mainFrame) return
    if (kind === 'stop') return stop()
    if (kind !== 'begin' || active || !Number.isFinite(time)) return
    const dir = join(output, 'take-' + Date.now() + '-' + ++sequence)
    mkdirSync(dir, { mode: 0o700 })
    active = { dir, which, start: time, stamp: performance.now(), last: -1, count: 0 }
    log({ dir, which, start: time })
    window.setTitle('织语 · 播放中，仅采样本试讲画面')
    web.beginFrameSubscription(false, (image) => {
      const a = active
      if (!a) return
      const elapsed = (performance.now() - a.stamp) / 1000
      if (elapsed > 68) return stop()
      const n = Math.floor(elapsed * 30)
      if (a.last >= n) return
      const frame = String(n).padStart(5, '0')
      writeFileSync(
        join(dir, frame + '.jpg'),
        (image.getSize().width > 1500 ? image.resize({ width: 1280, quality: 'good' }) : image).toJPEG(94),
        { mode: 0o600 },
      )
      a.last = n
      a.count++
    })
  })
  window.on('close', stop)
  log({ opening: files[0] })
  web.loadURL(files[0])
})
app.on('window-all-closed', () => app.quit())
