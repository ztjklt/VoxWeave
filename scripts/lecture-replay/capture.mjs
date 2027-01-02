// The browser receives recorded speech-provider events on the original MP3 clock.
// Only replace the input to the field planner with the corresponding cached
// public revision. No provider, recording device, saved account or local server.
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, existsSync, unlinkSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { build } from 'vite'
import { setTimeout as sleep } from 'node:timers/promises'
import { lectureTerms, publicRevision, withLectureTerms } from './terms.mjs'
import { frameStore } from './frame-store.mjs'
import { transcriptEntry } from './transcript-entry.mjs'
const [name = 'probe', start = '0', span = '40', mode = 'probe'] = process.argv.slice(2)
const from = Number(start),
  compact = mode === 'compact',
  record = compact || mode === 'record'
// Optional isolated camera A/B. Use the same map renderer and captions for both.
const baseline = process.argv.includes('--before') ? readFileSync('tmp/field-flight/before.js', 'utf8') : null
const dest = join(process.env.ZHIYU_REPLAY_ROOT || 'output/原声随讲复测', name)
assert.ok(
  !existsSync(join(dest, 'run.json')),
  'Choose a new run name so the encoder cannot read a stale clock',
)
// Compact mode is exclusively for a fresh, long recording. Run encode.mjs
// concurrently. A span is published atomically only after its frame count
// passes verification. Keep the last frame before the next span on each side.
if (compact) {
  assert.match(name, /^[\p{L}\p{N}_-]+$/u)
  mkdirSync(dest, { recursive: false })
} else mkdirSync(dest, { recursive: true })
const pendingFrames = [[], []]
let encodedUntil = from * 1000
function releaseEncodedFrames(clock) {
  if (!compact) return
  const before = encodedUntil
  while (existsSync(join(dest, 'films', 'span-' + encodedUntil + '.mp4'))) encodedUntil += 30000
  if (before === encodedUntil) return
  const safe = clock.findLast(([, media]) => media < encodedUntil - 3000)
  if (!safe) return
  for (const queue of pendingFrames) {
    while (queue.length > 1 && queue[1].now < safe[0]) unlinkSync(queue.shift().path)
  }
}
const src = 'output/观众探索验证/证据与多核心原声/原声',
  model = process.env.ZHIYU_REPLAY_TIMELINE || 'output/观众探索验证/混合模型试跑/sol'
const data = (dir, f) => JSON.parse(readFileSync(join(dir, f + '.json'), 'utf8'))
const meta = data(src, 'input')
const sound = Buffer.from(
  readFileSync('previews/证据与多核心实录/可交互画布.html', 'utf8').match(
    /src="data:audio\/mpeg;base64,([a-zA-Z0-9+/=]+)"/,
  )[1],
  'base64',
)
assert.equal(createHash('sha256').update(sound).digest('hex'), meta.hash)
assert.equal(data(model, 'input').hash, meta.hash)
const events = readFileSync(join(src, 'events.ndjson'), 'utf8')
  .trim()
  .split('\n')
  .map(JSON.parse)
  .map(withLectureTerms)
const timeline = data(model, 'timeline').map(publicRevision)
assert.equal(events.filter((e) => e.event.final).length, 68)
assert.ok(timeline.every((x, i) => !i || x.at >= timeline[i - 1].at))
const finish = Math.min(meta.duration, from + Number(span))
// A highlight has an audio cut and a short read-out after it. Include
// complete recognizer turns overlapping the spoken part, even if their final
// arrived late. The continuous run keeps every turn and has no cut.
const spokenUntil = Number(process.env.ZHIYU_REPLAY_AUDIO_UNTIL ?? finish)
assert(from >= 0 && from < spokenUntil && spokenUntil <= finish)
const excerpt = process.env.ZHIYU_REPLAY_AUDIO_UNTIL !== undefined
const turns = new Set(
  events
    .filter(({ event }) => event.final && event.to > from && event.at < spokenUntil)
    .map(({ event }) => event.id),
)
if (excerpt) assert(turns.size)
const replay = excerpt
  ? events.filter(({ event }) => (event.id ? turns.has(event.id) : !event.review))
  : events
if (!existsSync(join(dest, 'source.mp3'))) writeFileSync(join(dest, 'source.mp3'), sound)
const { output } = await build({
  configFile: false,
  envFile: false,
  logLevel: 'error',
  define: { 'import.meta.env.DEV': 'true' },
  plugins: [
    {
      name: 'local-public-revisions',
      enforce: 'pre',
      transform(code, id) {
        if (baseline && id.endsWith('/src/fieldCamera.js')) return baseline
        if (!id.endsWith('/src/App.jsx')) return
        const before = "import { StudioSetup, useStudio } from './Studio.jsx'"
        assert(code.includes(before))
        return code.replace(
          before,
          `import { StudioSetup, useStudio as actualStudio } from './Studio.jsx'
function useStudio(options){
 const studio=actualStudio(options)
 const graph=React.useSyncExternalStore(window.lecture.subscribe,window.lecture.read)
 React.useLayoutEffect(()=>options.captionInput.subscribe(window.lecture.observe),[options.captionInput])
 const initial=React.useRef()
 if (!studio.session)return studio
 initial.current??=studio.fieldGraph
 return {...studio,fieldGraph:graph||initial.current,quickFocus:null,quickLabel:null}
}`,
        )
      },
    },
  ],
  build: {
    write: false,
    rollupOptions: { input: resolve('src/main.jsx'), output: { inlineDynamicImports: true } },
  },
})
const js = output.find((x) => x.type === 'chunk').code
const css = output.find((x) => x.fileName?.endsWith('.css')).source
function setup() {
  const audience = location.hash.startsWith('#project-')
  let notify = () => {},
    graph = null,
    wire,
    player,
    ctx,
    audioDest,
    silence,
    stopped = false
  const inputOpening = { frames: 0 }
  const history = [],
    changes = [],
    clock = [],
    bad = [],
    moves = [],
    scenes = [],
    drawings = [],
    positions = [],
    longFrames = []
  let measured,
    probes,
    lastSample = 0
  const wall = () => performance.timeOrigin + performance.now()
  let expected,
    expectedText,
    dispatchAt,
    last = '',
    frames = 0,
    shown = 0,
    moving = 0,
    clips = 0,
    overlaps = 0,
    failed = 0
  window.lecture = {
    inputOpening,
    read: () => graph,
    subscribe(fn) {
      notify = fn
      return () => {
        notify = () => {}
      }
    },
    observe(e) {
      if (e.clear) {
        expected = null
        return
      }
      if (!e.text) return
      expectedText = e.text
      expected = { start: wall(), at: dispatchAt, final: e.final, serial: e.serial, n: e.text.length }
      changes.push(expected)
    },
    stats() {
      return {
        inputOpening,
        frames,
        shown,
        moving,
        clips,
        overlaps,
        bad,
        moves,
        clock,
        changes,
        history,
        failed,
        scenes,
        drawings,
        positions,
        longFrames,
      }
    },
    sample() {
      const now = wall()
      if (lastSample && now - lastSample >= 83) longFrames.push([now, Math.round(now - lastSample)])
      lastSample = now
      frames++
      const cue = document.querySelector('.story-cue')
      const ending = document.querySelector('.field-map-window[data-ending]')
      const scene = cue || ending || document.querySelector('.story-scene')
      const plate = scene?.querySelector('.wet-plate')
      const state = [
        cue?.dataset.cue || (ending && 'ending') || scene?.dataset.subject,
        scene?.dataset.stage,
        scene?.dataset.signal,
        scene?.dataset.accent,
        scene?.dataset.target,
        plate?.dataset.water,
        plate?.dataset.trees,
        plate?.dataset.site,
        plate?.dataset.plan,
        cue?.querySelector('strong')?.textContent ||
          (ending && '结论') ||
          (scene?.querySelector('.story-live-legend') || scene?.querySelector('.story-legend'))?.textContent,
        scene?.dataset.action,
        scene?.dataset.layers,
        cue
          ? 'listening'
          : ending?.querySelector('[data-pair="scene-line"]')?.dataset.id || scene?.dataset.node,
        cue?.querySelector('section span')?.textContent ||
          document.querySelector('.story-preview li:last-child')?.textContent,
      ]
        .map((value) => value || '')
        .join('|')
      if (scenes.at(-1)?.[1] !== state) scenes.push([now, state])
      if (plate && frames % 2 === 0) {
        // A class changing is not a visible mark. Sample a fixed specimen
        // of each layer, including delays and the final paint after easing.
        if (plate !== measured) {
          measured = plate
          probes = new Map()
        }
        const style = (selector) => {
          if (!probes.has(selector)) probes.set(selector, getComputedStyle(plate.querySelector(selector)))
          return probes.get(selector)
        }
        const lit = (selector) => Number(style(selector).opacity) > 0.12
        const river = parseFloat(style('.wet-channel').strokeDashoffset)
        const crown = style('[data-cut=yes] .wet-crown')
        const bend = new DOMMatrix(crown.transform)
        const visible = [
          lit('.wet-brown') && 'grade',
          lit('.wet-side-trace') && 'trace',
          river < 1 && 'silt',
          river < 0.04 && 'filled',
          Math.abs(bend.b) > 0.04 && Number(crown.opacity) > 0.12 && 'tilt',
          lit('[data-cut=yes] .wet-stump') && 'stump',
          Number(crown.opacity) < 0.06 && 'felled',
          lit('.wet-glint') && 'water-kept',
          lit('.wet-tree-kept') && 'trees-kept',
          lit('.wet-plan-mark') && parseFloat(style('.wet-survey').strokeDashoffset) < 0.94 && 'ring',
          lit('.wet-plan-mark') && new DOMMatrix(style('.wet-flag').transform).d > 0.12 && 'flag',
          lit('.wet-sapling') && 'sapling',
        ]
          .filter(Boolean)
          .join(' ')
        if (drawings.at(-1)?.[1] !== visible) drawings.push([now, visible])
      }
      const caption = document.querySelector('.voice-caption')
      if (
        caption &&
        caption.dataset.fading !== 'true' &&
        caption.checkVisibility({ visibilityProperty: true })
      ) {
        shown++
        const r = caption.firstChild.getBoundingClientRect()
        const xy = [expected?.serial, Math.round(r.x), Math.round(r.y), caption.dataset.lines].join('|')
        if (positions.at(-1)?.[1] !== xy) positions.push([now, xy])
        if (
          expected &&
          !expected.paint &&
          r.width > 0 &&
          caption.getAttribute('aria-label') === expectedText
        ) {
          expected.paint = now
          const preceding = caption.querySelector('.voice-previous')
          expected.visible = [...caption.querySelectorAll('.voice-line')].map((el) => el.textContent).join('')
          if (preceding) {
            // The previous corrected turn can paint for the very first time
            // on the spare line above a new partial received in the same tick.
            const prior = changes.at(-2)
            if (prior?.final && !prior.paint && prior.serial !== expected.serial) {
              prior.paint = now
              prior.visible = preceding.textContent
              prior.carry = true
            }
            expected.previous = preceding.textContent
          }
          expected.lines = caption.dataset.lines
          expected.x = Math.round(r.x)
          expected.y = Math.round(r.y)
        }
        if (frames % 6 === 0) {
          if (r.x < 0 || r.y < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) clips++
          // The map is clipped to its own viewport. When its bottom is
          // above the live caption, only floating controls can overlap.
          const viewport = caption.closest('.field-root')?.querySelector('.field-camera-window')
          const docked = viewport && viewport.getBoundingClientRect().bottom <= r.top
          const panels = '.transcript-window,.map-join,.stage-controls,.stage-flyout'
          const hits = [
            ...document.querySelectorAll(
              docked
                ? panels
                : panels +
                    ',.field-node,.field-wires [data-caption],.field-guide,.story-scene,.story-paper,.story-preview,.story-cue',
            ),
          ].find((n) => {
            if (!n.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false
            const b = n.getBoundingClientRect()
            if (!b.width || !b.height) return false
            return (
              r.left + 1 < b.right && r.right - 1 > b.left && r.top + 1 < b.bottom && r.bottom - 1 > b.top
            )
          })
          if (hits) {
            overlaps++
            if (bad.length < 40) bad.push([now, hits.className, Math.round(r.x), Math.round(r.y)])
          }
        }
      } else if (expected && now - expected.start > 100 && now - expected.start < 1500 && !expected.paint)
        failed++
      const field = document.querySelector('.field-layer')
      const style = field?.style.transform
      if (style && style !== last) {
        moving++
        const m = new DOMMatrix(style)
        moves.push([
          now,
          +m.e.toFixed(2),
          +m.f.toFixed(2),
          +m.a.toFixed(5),
          cue ? 'listening' : field.dataset.lens,
        ])
        last = style
      }
      requestAnimationFrame(window.lecture.sample)
    },
    async play({ events, timeline, from, finish }) {
      if (!inputOpening.receiptWallMs || !inputOpening.confirmedWallMs)
        throw Error('未收到静音输入确认，未启动原始播放')
      // The recorded stream owns all subsequent elapsed events.
      inputOpening.playWallMs = wall()
      let i = 0,
        j = 0
      while (i < events.length && events[i].at < from * 1000) {
        const e = events[i++].event
        if (e.final || e.elapsed) wire.emit(e)
      }
      while (j < timeline.length && timeline[j].at < from * 1000) graph = timeline[j++].graph
      if (graph) notify()
      await ctx.resume()
      player.currentTime = from
      if (from) await new Promise((r) => setTimeout(r, 1400))
      await player.play()
      let heartbeat = 0
      const tick = () => {
        const t = player.currentTime * 1000
        if (t >= heartbeat) {
          heartbeat = t + 250
          clock.push([wall(), t])
        }
        while (i < events.length && events[i].at <= t) {
          const { event, at } = events[i++]
          dispatchAt = at
          if ('partial' in event || event.final) history.push([at, wall(), t])
          if (!event.ready && !event.end) wire.emit(event)
          dispatchAt = undefined
        }
        while (j < timeline.length && timeline[j].at <= t) {
          graph = timeline[j++].graph
          notify()
        }
        if (t >= finish * 1000 - 1 || player.ended) {
          player.pause()
          silence.stop(ctx.currentTime + 0.25)
          window.finished = true
          return
        }
        setTimeout(tick, 12)
      }
      tick()
    },
    time() {
      return player?.currentTime || 0
    },
  }
  if (audience) return
  // Use an actual MediaStream so Studio computes RMS on its usual AudioWorklet.
  navigator.mediaDevices.getUserMedia = async () => {
    ctx = new AudioContext({ sampleRate: 24000 })
    player = new Audio('/speech.mp3')
    player.preload = 'auto'
    audioDest = ctx.createMediaStreamDestination()
    silence = ctx.createConstantSource()
    silence.offset.value = 0
    silence.connect(audioDest)
    ctx.createMediaElementSource(player).connect(audioDest)
    await new Promise((r, j) => {
      player.oncanplay = r
      player.onerror = () => j(Error('audio'))
    })
    await ctx.resume()
    inputOpening.silenceWallMs = wall()
    silence.start()
    return audioDest.stream
  }
  window.WebSocket = class extends EventTarget {
    constructor(url) {
      super()
      if (!url.includes('/api/forma/listen?provider=aliyun&')) throw Error('invalid service')
      wire = this
      this.readyState = 0
      setTimeout(() => {
        this.readyState = 1
        this.onopen?.()
      }, 1)
    }
    emit(item) {
      this.onmessage?.({ data: JSON.stringify(item) })
    }
    send(data) {
      if (typeof data === 'string' && !this.opened) {
        this.opened = true
        setTimeout(() => {
          inputOpening.handshakeWallMs = wall()
          this.emit({ ready: true })
        }, 10)
      } else if (!inputOpening.playWallMs && inputOpening.handshakeWallMs &&
                 data instanceof ArrayBuffer && data.byteLength === 4800) {
        inputOpening.firstFrameWallMs ??= wall()
        if (++inputOpening.frames % 10 === 0) {
          inputOpening.receiptWallMs ??= wall()
          this.emit({ elapsed: inputOpening.frames / 10 })
        }
      }
    }
    close() {
      this.readyState = 3
    }
  }
}
const html =
  '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><link rel="stylesheet" href="/app.css"><body><div id="root"></div><script>(' +
  setup.toString() +
  ')()</script><script type="module" src="/app.js"></script></body></html>'
const browser = await chromium.launch({
  channel: 'chrome',
  args: [
    '--autoplay-policy=no-user-gesture-required',
    '--disable-backgrounding-occluded-windows',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-features=CalculateNativeWinOcclusion',
  ],
})
const origin = 'http://127.0.0.1:8792'
const errors = []
const context = await browser.newContext({ viewport: { width: 1380, height: 900 }, serviceWorkers: 'block' })
context.setDefaultTimeout(10000)
context.on('weberror', (e) => {
  errors.push(e.error().message)
  console.log('error', e.error().stack?.split('\n').slice(0, 5).join('\n') || errors.at(-1))
})
await context.route('**/*', (r) => {
  const url = new URL(r.request().url())
  if (url.origin !== origin) return r.abort()
  const p = url.pathname
  if (p === '/') return r.fulfill({ contentType: 'text/html', body: html })
  if (p === '/app.js') return r.fulfill({ contentType: 'text/javascript', body: js })
  if (p === '/app.css') return r.fulfill({ contentType: 'text/css', body: css })
  if (p === '/api/forma/status') return r.fulfill({ json: { aliyun: true } })
  if (p === '/speech.mp3') {
    const offset = Number(
      r
        .request()
        .headers()
        .range?.match(/bytes=(\d+)/)?.[1] || 0,
    )
    return r.fulfill({
      status: 206,
      headers: {
        'accept-ranges': 'bytes',
        'content-range': 'bytes ' + offset + '-' + (sound.length - 1) + '/' + sound.length,
      },
      contentType: 'audio/mpeg',
      body: sound.subarray(offset),
    })
  }
  if (/^\/art\/[\w-]+\.webp$/u.test(p)) return r.fulfill({ path: join('public', p) })
  if (p.startsWith('/api/')) errors.push('unexpected request ' + p)
  return r.abort()
})
const host = await context.newPage()
const tap = (name) => host.getByRole('button', { name, exact: true }).click()
async function cast(tab, id, width) {
  const cdp = await context.newCDPSession(tab)
  const { windowId } = await cdp.send('Browser.getWindowForTarget')
  await cdp.send('Browser.setContentsSize', { windowId, width, height: 900 })
  await sleep(120)
  let count = 0,
    at = 0
  const dir = join(dest, id)
  mkdirSync(dir, { recursive: true })
  const store = process.env.ZHIYU_PACK_FRAMES === '1' && frameStore(dir)
  if (!store) writeFileSync(join(dir, 'frames.tsv'), '')
  const recordFrame = ({ data, metadata, sessionId }) => {
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
    const now = metadata.timestamp * 1000
    if (now - at < 30) return
    if (!count) console.log(id, metadata.deviceWidth, metadata.deviceHeight)
    at = now
    const f = String(count++).padStart(6, '0') + '.jpg'
    const bytes = Buffer.from(data, 'base64')
    const path = join(dir, store ? store.push(now, bytes) : f)
    if (!store) {
      writeFileSync(path, bytes)
      appendFileSync(join(dir, 'frames.tsv'), now + '\t' + f + '\n')
    }
    const queue = pendingFrames[id === 'host' ? 0 : 1]
    if (compact && queue.at(-1)?.path !== path) queue.push({ now, path })
  }
  cdp.on('Page.screencastFrame', recordFrame)
  await cdp.send('Page.startScreencast', {
    format: 'jpeg',
    quality: 88,
    maxWidth: width,
    maxHeight: 900,
    everyNthFrame: 1,
  })
  return async () => {
    try {
      await cdp.send('Page.stopScreencast')
    } finally {
      // Chrome can deliver an in-flight JPEG after acknowledging stop.
      // Detach the writer before closing its reel or starting the next one.
      cdp.off('Page.screencastFrame', recordFrame)
      if (store) store.close()
      await cdp.detach()
    }
    console.log(id, count)
  }
}
try {
  await host.goto(origin)
  await host.getByLabel('画布主题').fill('城市规划与公众参与')
  if (
    (await host.getByRole('button', { name: '无限画布', exact: true }).getAttribute('aria-pressed')) !==
    'true'
  )
    await tap('无限画布')
  await tap('开始收音')
  await host.getByRole('button', { name: '停止收音', exact: true }).waitFor()
  await host.evaluate(() => { window.lecture.inputOpening.confirmedWallMs = performance.timeOrigin + performance.now() })
  await tap('演示选项')
  const [screen] = await Promise.all([context.waitForEvent('page'), tap('打开独立投影窗口')])
  await screen.setViewportSize({ width: 1440, height: 900 })
  await screen.locator('.infinite-stage').waitFor()
  await host.locator('.voice-switch').click()
  await tap('实时转写')
  await host.locator('.transcript-window').waitFor()
  const entryLayout = await transcriptEntry(host)
  await host.evaluate(layout => { window.lecture.inputOpening.entryLayout = layout }, entryLayout)
  await host.mouse.move(4, 4)
  await screen.mouse.move(4, 4)
  await host.bringToFront()
  await sleep(800)
  const stops = record ? [await cast(host, 'host', 1380), await cast(screen, 'screen', 1440)] : []
  const both = [host, screen]
  for (const tab of both) await tab.evaluate(() => window.lecture.sample())
  const subset = timeline.filter((row) => row.at < finish * 1000)
  await host.evaluate((x) => window.lecture.play(x), { events: replay, timeline: subset, from, finish })
  let target = from + 2,
    lastWrite = 0
  while (true) {
    await sleep(400)
    const [t, done] = await host.evaluate(() => [window.lecture.time(), !!window.finished])
    if (t >= target || done) {
      const log = await Promise.all(
        both.map((p) =>
          p.evaluate(() => [
            document.querySelectorAll('.field-node').length,
            document.querySelector('.voice-phrase')?.textContent?.slice(-14),
            document.querySelector('.field-node.is-near strong')?.innerText?.slice(0, 13),
          ]),
        ),
      )
      console.log(t.toFixed(2), JSON.stringify(log))
      if (!record || done || t < 3)
        await Promise.all(
          both.map((p, i) =>
            p.screenshot({
              path: join(dest, (i ? 'screen' : 'host') + '-' + Math.floor(t) + '.jpg'),
              quality: 90,
            }),
          ),
        )
      target = t + (record ? 10 : 4)
      if (record) {
        const snap = await host.evaluate(() => window.lecture.stats())
        writeFileSync(join(dest, 'clock.json'), JSON.stringify(snap.clock))
        releaseEncodedFrames(snap.clock)
        if (t - lastWrite > 28 || done) {
          lastWrite = t
          writeFileSync(
            join(dest, 'checkpoint.json'),
            JSON.stringify([snap, await screen.evaluate(() => window.lecture.stats())]),
          )
        }
      }
    }
    if (done) break
  }
  for (const stop of stops) await stop()
  for (const [id, p] of [
    ['host', host],
    ['screen', screen],
  ]) {
    const stats = await p.evaluate(() => window.lecture.stats())
    writeFileSync(join(dest, id + '.json'), JSON.stringify(stats))
    console.log(id, stats.shown, stats.overlaps, stats.clips, stats.failed, stats.changes.length)
  }
  writeFileSync(
    join(dest, 'run.json'),
    JSON.stringify({
      from,
      finish,
      ...(excerpt && { spokenUntil, turns: [...turns] }),
      hash: meta.hash,
      lectureTerms,
      model,
      revisions: timeline.length,
      baseline: !!baseline,
      errors,
    }),
  )
  assert.deepEqual(errors, [])
} catch (e) {
  console.log(
    await host
      .locator('body')
      .innerText()
      .then((t) => t.slice(-410)),
  )
  throw e
} finally {
  await browser.close()
}
