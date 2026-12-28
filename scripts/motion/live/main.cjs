// Standalone offscreen Mac test receiver. No microphone, system capture,
// user sessions, network access, transcript fixture or production preload.
const { app, BrowserWindow, session, ipcMain } = require('electron')
const { spawn } = require('node:child_process')
const { createInterface } = require('node:readline')
const { writeFileSync, mkdirSync, appendFileSync } = require('node:fs')
const { join } = require('node:path')
const { base, node } = require('./fixture.json')
const dir = join(base, 'output/liveart', 'take-' + Date.now())
mkdirSync(dir, { mode: 0o700 })
const say = (obj) => appendFileSync(join(dir, 'status.log'), JSON.stringify(obj) + '\n')
const limit = Number(process.env.AUDIO_SECONDS) || 610
const clip = process.env.AUDIO_CLIP === 'yes'
let stage,
  worker,
  start,
  last = -1,
  count = 0,
  finished = false
function stop(ok = false) {
  if (finished) return
  finished = true
  if (worker && !worker.killed) worker.kill()
  say({ ok, count, last, duration: start ? (performance.now() - start) / 1000 : 0 })
  app.exit(ok ? 0 : 1)
}
process.on('uncaughtException', (e) => {
  say({ error: e.message.slice(0, 280) })
  stop()
})
app.commandLine.appendSwitch('force-device-scale-factor', '1')
app.commandLine.appendSwitch('disable-background-timer-throttling')
app.setPath('userData', join(dir, 'runtime'))
app.whenReady().then(async () => {
  session.defaultSession.setPermissionRequestHandler((_, __, c) => c(false))
  session.defaultSession.setPermissionCheckHandler(() => false)
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_, c) =>
    c({ cancel: true }),
  )
  stage = new BrowserWindow({
    show: false,
    useContentSize: true,
    width: 1440,
    height: 900,
    backgroundColor: '#faf7ec',
    webPreferences: {
      offscreen: true,
      preload: join(__dirname, 'bridge.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
    },
  })
  const web = stage.webContents
  web.setFrameRate(30)
  web.on('console-message', (_e, d) => {
    if (d.level === 'error') say({ error: d.message.slice(0, 220) })
  })
  web.on('render-process-gone', (_, d) => {
    say({ gone: d.reason })
    stop()
  })
  web.setWindowOpenHandler(() => ({ action: 'deny' }))
  web.on('will-navigate', (e) => e.preventDefault())
  web.on('paint', (_, dirty, image) => {
    const n = start ? Math.floor(((performance.now() - start) * 30) / 1000) : 0
    if (n === last && start) return
    if (n > 0 && n % 150 === 0) say({ n, count })
    writeFileSync(join(dir, String(n).padStart(5, '0') + '.jpg'), image.toJPEG(93), { mode: 0o600 })
    if (n > last) count++
    last = n
  })
  ipcMain.once('ready', (e) => {
    if (e.sender !== web || e.senderFrame !== web.mainFrame) return
    say({ ready: true, limit, clip })
    worker = spawn(
      node,
      [
        'scripts/motion/listen.mjs',
        clip ? 'output/liveart/clip.wav' : 'output/盲测原声/整场复测/final/blind/source.webm',
        String(limit),
        join(dir, 'input.json'),
        '--events',
      ],
      { cwd: base, stdio: ['ignore', 'pipe', 'pipe'] },
    )
    worker.stderr.on('data', (b) => say({ warning: b.toString().slice(0, 200) }))
    createInterface({ input: worker.stdout }).on('line', (line) => {
      const packet = JSON.parse(line)
      if (packet.ready) {
        start = performance.now()
        say({ start: Date.now() })
        return
      }
      if (packet.end) {
        say({ end: packet.time })
        setTimeout(() => stop(true), 2200)
        return
      }
      web.send('heard', packet)
    })
    worker.on('exit', (code) => {
      if (code && !finished) {
        say({ code })
        stop()
      }
    })
  })
  await stage.loadFile(join(__dirname, 'stage/index.html'))
  say({ loaded: true })
  setTimeout(() => {
    if (!start) stop()
  }, 55000)
  setTimeout(() => stop(), (limit + 90) * 1000)
})
