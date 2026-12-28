// Isolated, offscreen recording of the product itself. Only the main process
// sees the input path, the original audio track and the desktop session token.
const { app, BrowserWindow, ipcMain, session } = require('electron')
const { fork, spawn } = require('node:child_process')
const { once } = require('node:events')
const {
  appendFileSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} = require('node:fs')
const { tmpdir } = require('node:os')
const { join, isAbsolute } = require('node:path')
const { setTimeout: wait } = require('node:timers/promises')
const { base, node } = require('./fixture.json')

const { ZY_AUDIO: audio, ZY_OUTPUT: out, ZY_APPROVED: approved } = process.env
const seconds = Number(process.env.ZY_SECONDS)
for (const key of ['ZY_AUDIO', 'ZY_OUTPUT', 'ZY_SECONDS', 'ZY_APPROVED']) delete process.env[key]
const fps = 30
const bytesPerPacket = 4800 // 100 ms of mono signed PCM16 at 24 kHz
const leadMs = 200 // Match probe.js's first AudioBufferSourceNode scheduling lead.
const width = 1440
const height = 900
let stage, service, decoder, encoder, runtime, log, origin, timer, timeout, lastImage, encodedImage
let closing = false,
  finished = false,
  ready = false,
  ended = false
let frames = 0,
  images = 0,
  packets = 0,
  samples = 0,
  worstLag = 0,
  maxRepeat = 0,
  repeat = 0
const elapsed = () => (origin == null ? null : Math.round(performance.now() - origin))
function record(event) {
  const row = JSON.stringify({ ...event, captureMs: elapsed() }, (key, value) => {
    if (/^(authorization|cookie|secret|token|api[_-]?key|x-zhiyu-session)$/i.test(key)) return undefined
    if (typeof value !== 'string') return value
    return value
      .replaceAll(service.token, '[redacted]')
      .replaceAll(audio, '[audio]')
      .replace(/(?:Bearer\s+|sk-|AIza)[\w.-]{10,}/gi, '[redacted]')
  })
  appendFileSync(log, row + '\n')
}
function stats(capture) {
  record({ capture, frames, images, maxRepeat, packets, samples, worstLagMs: Math.ceil(worstLag) })
}
function exit(failure) {
  if (finished) return
  finished = true
  clearTimeout(timeout)
  clearInterval(timer)
  if (failure) {
    console.error('Product recording failed:', failure)
    if (log && service) {
      try {
        record({ capture: 'failure', reason: failure, frames, packets })
      } catch {}
    }
  }
  decoder?.kill()
  encoder?.kill()
  stage?.destroy()
  service?.close()
  app.exit(failure ? 1 : 0)
}
function deadline(ms, reason) {
  clearTimeout(timeout)
  timeout = setTimeout(() => exit(reason), ms)
}
process.on('uncaughtException', () => exit('main'))
process.on('unhandledRejection', () => exit('async'))
app.on('quit', () => {
  if (runtime) rmSync(runtime, { recursive: true, force: true })
})
function ffmpeg(args, stdio) {
  return spawn('ffmpeg', ['-nostdin', '-v', 'error', '-xerror', ...args], {
    env: { PATH: process.env.PATH },
    stdio,
  })
}
const source = ['-protocol_whitelist', 'file,pipe', '-t', String(seconds), '-i', audio]

// Decode with a bounded pipe. The renderer gets only one unlabelled packet at
// a time. A fractional final packet contains only the remaining samples.
async function* input() {
  decoder = ffmpeg(
    [...source, '-map', '0:a:0', '-ac', '1', '-ar', '24000', '-f', 's16le', 'pipe:1'],
    ['ignore', 'pipe', 'ignore'],
  )
  const closed = once(decoder, 'close')
  let pending = Buffer.alloc(0)
  for await (const chunk of decoder.stdout) {
    pending = Buffer.concat([pending, chunk])
    while (pending.length >= bytesPerPacket) {
      yield pending.subarray(0, bytesPerPacket)
      pending = pending.subarray(bytesPerPacket)
    }
  }
  if ((await closed)[0] !== 0) throw Error('decode')
  if (pending.length) yield pending
}
function startEncoder() {
  encoder = ffmpeg(
    [
      '-f',
      'image2pipe',
      '-framerate',
      String(fps),
      '-threads',
      '2',
      '-c:v',
      'mjpeg',
      '-i',
      'pipe:0',
      ...source,
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      '-map_metadata',
      '-1',
      '-map_chapters',
      '-1',
      '-vf',
      'scale=1440:900:in_range=full:out_range=tv:flags=lanczos,format=yuv420p',
      '-c:v',
      'libx264',
      '-threads',
      '3',
      '-preset',
      'veryfast',
      '-crf',
      '17',
      '-g',
      '60',
      '-c:a',
      'aac',
      '-b:a',
      '160k',
      '-af',
      `asetpts=N/SR/TB,adelay=${leadMs}:all=1,apad`,
      '-shortest',
      '-movflags',
      '+faststart',
      '-n',
      join(out, 'recording.mp4'),
    ],
    ['pipe', 'ignore', 'ignore'],
  )
  encoder.on('error', () => exit('encoder'))
  encoder.stdin.on('error', () => exit('video pipe'))
  encoder.on('close', (code) => {
    if (finished) return
    if (code !== 0 || !closing || !frames) return exit('encode')
    renameSync(join(out, 'recording.mp4'), join(out, 'product.mp4'))
    stats('done')
    exit()
  })
}

// All frame slots strictly before a new paint use the preceding image. This
// also covers unchanged screens, delayed paints and the model drain interval.
function advance(now) {
  const until = Math.ceil(((now - origin) * fps) / 1000)
  while (frames < until) {
    if (encoder.stdin.writableLength > 32 * 1024 * 1024) return exit('encoder backlog')
    if (encodedImage !== lastImage) {
      encodedImage = lastImage
      repeat = 0
      images++
    } else maxRepeat = Math.max(maxRepeat, ++repeat)
    encoder.stdin.write(lastImage)
    frames++
  }
}
function complete() {
  if (!ended || closing) return exit('unexpected completion')
  closing = true
  clearInterval(timer)
  advance(performance.now())
  stats('finish')
  deadline(90000, 'encoder timeout')
  encoder.stdin.end()
}
async function play(web) {
  if (ready) return exit('duplicate ready')
  ready = true
  for await (const chunk of input()) {
    if (origin == null) {
      while (!lastImage) await wait(10)
      startEncoder()
      origin = performance.now()
      record({ capture: 'start', width, height, fps, seconds, leadMs, started: Date.now() })
      deadline((seconds + 60) * 1000, 'input timeout')
      let next = 5000
      timer = setInterval(() => {
        advance(performance.now())
        if (elapsed() >= next) {
          stats('tick')
          next += 5000
        }
      }, 100)
    }
    const pcm = new Uint8Array(chunk)
    const due = origin + packets * 100
    if (packets) await wait(Math.max(0, due - performance.now()))
    worstLag = Math.max(worstLag, performance.now() - due)
    web.send('product-input', { pcm: pcm.buffer })
    packets++
    samples += chunk.length / 2
  }
  if (!packets) return exit('empty input')
  await wait(Math.max(0, origin + (samples / 24000) * 1000 - performance.now()))
  ended = true
  stats('end')
  deadline(180000, 'model drain timeout')
  web.send('product-input', { end: true })
}

async function run() {
  if (
    approved !== '1' ||
    !Number.isFinite(seconds) ||
    seconds <= 0 ||
    !audio ||
    !isAbsolute(audio) ||
    !out ||
    !isAbsolute(out) ||
    !statSync(audio).isFile() ||
    readdirSync(out).length
  )
    return exit('input or output')
  process.umask(0o077)
  log = join(out, 'events.ndjson')
  writeFileSync(log, '', { flag: 'wx', mode: 0o600 })
  runtime = mkdtempSync(join(tmpdir(), 'zhiyu-product-'))
  app.setPath('userData', runtime)
  app.commandLine.appendSwitch('force-device-scale-factor', '1')
  app.commandLine.appendSwitch('disable-background-timer-throttling')
  await app.whenReady()
  app.dock?.hide()
  deadline(120000, 'startup timeout')
  const backend = fork(join(base, 'scripts/motion/product/backend.mjs'), [join(__dirname, 'site')], {
    execPath: node,
    execArgv: [],
    cwd: base,
    silent: true,
  })
  backend.on('exit', () => {
    if (!finished) exit('backend')
  })
  const [address] = await once(backend, 'message')
  service = { ...address, close: () => backend.disconnect() }
  const socket = service.url.replace('http:', 'ws:')
  const local = (url) => url.startsWith(service.url) || url.startsWith(socket)
  const ses = session.defaultSession
  ses.setPermissionCheckHandler(() => false)
  ses.setPermissionRequestHandler((_, __, reply) => reply(false))
  ses.webRequest.onBeforeRequest((d, reply) => {
    reply({ cancel: !local(d.url) && !/^(data|blob):/.test(d.url) })
  })
  ses.webRequest.onBeforeSendHeaders((d, reply) => {
    if (local(d.url)) d.requestHeaders['X-Zhiyu-Session'] = service.token
    reply({ requestHeaders: d.requestHeaders })
  })
  stage = new BrowserWindow({
    show: false,
    useContentSize: true,
    width,
    height,
    backgroundColor: '#faf7ec',
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      offscreen: true,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  })
  const web = stage.webContents
  web.setFrameRate(fps)
  web.setWindowOpenHandler(() => ({ action: 'deny' }))
  for (const name of ['will-navigate', 'will-attach-webview']) web.on(name, (event) => event.preventDefault())
  web.on('render-process-gone', () => exit('renderer'))
  web.on('preload-error', () => exit('preload'))
  web.on('paint', (_, __, image) => {
    if (finished || closing || image.isEmpty()) return
    if (origin != null) advance(performance.now())
    lastImage = image.toJPEG(94)
  })
  ipcMain.on('product-report', (event, report) => {
    if (
      finished ||
      closing ||
      event.sender !== web ||
      event.senderFrame !== web.mainFrame ||
      !web.getURL().startsWith(service.url)
    )
      return
    record(report)
    if (report.error) return exit('frontend')
    if (report.ready) play(web).catch(() => exit('input'))
    if (report.complete) complete()
  })
  await stage.loadURL(service.url)
}
run().catch(() => exit('startup'))
