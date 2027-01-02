// A real offline run in the signed application. Supply the original speech
// in place of the physical microphone. Keep the app's AudioWorklet, socket,
// local recogniser, graph logic and separate projection untouched.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { castListenMac } from './cast-mac.mjs'
import { checkWarnings } from './listen-warnings.mjs'
import { transcriptEntry } from './transcript-entry.mjs'

// Plain domain terms are optional spelling hints. Keep the original
// glossary available for same-input comparisons with earlier runs.
const baseTerms =
  '广州、东山口、越秀区、环评、中山大学、中轴线、河涌=河冲/合冲/合葱/河葱/核充/核葱/核冲、红树=红素、滨海湿地、老树=老书、填海'
const planning = baseTerms + '、环评法、公示页面、政协委员'
const vocabulary = process.env.ZHIYU_LISTEN_GLOSSARY
const civic = planning + '、强制性、陈树人'
const terms = vocabulary === 'district' ? civic + '、填海项目、珠三角'
  : vocabulary === 'public' ? civic
  : vocabulary === 'planning' ? planning : baseTerms

// Ten 10 ms energy readings identify the position of each synthetic
// microphone frame in the original speech, even after a device underrun.
export function energyProfile(bytes) {
  const levels = []
  for (let start = 0; start + 480 <= bytes.byteLength; start += 480) {
    let power = 0
    for (let j = start; j < start + 480; j += 2) power += bytes.readInt16LE(j) ** 2
    levels.push(Math.round(10 * Math.log10(1 + power / 240)))
  }
  return levels
}

export function localSpeech(home, env) {
  const speech = 'Library/Application Support/织语/Speech'
  const models = join(
    homedir(),
    '.cache/huggingface/hub/models--mobiuslabsgmbh--faster-whisper-large-v3-turbo/snapshots',
  )
  const path = readdirSync(models)
    .map((id) => join(models, id))
    .find((d) => ['config.json', 'tokenizer.json', 'model.bin'].every((f) => existsSync(join(d, f))))
  assert.ok(path, '未找到本机离线语音模型')
  mkdirSync(join(home, speech, '.models'), { recursive: true })
  for (const file of ['.venv', '.models/speaker.onnx']) {
    const source = join(homedir(), speech, file)
    assert.ok(existsSync(source))
    symlinkSync(source, join(home, speech, file))
  }
  Object.assign(env, { FORMA_ASR_PATH: path, PYTHONDONTWRITEBYTECODE: '1', HF_HUB_OFFLINE: '1' })
}

export function substituteInput({ base64, frames, filmTail, full, chunks }) {
  const context = new AudioContext({ sampleRate: 24000 })
  const dest = context.createMediaStreamDestination()
  const source = context.createBufferSource()
  // Keep the input clock moving while the presenter waits for the first
  // real relay receipt. The source buffer remains untouched at sample zero.
  const silence = context.createConstantSource()
  silence.offset.value = 0
  silence.connect(dest)
  const timing = window.speechStartTrace = {}
  source.buffer = context.createBuffer(1, frames, 24000)
  let offset = 0
  const append = (chunk) => {
    const bytes = atob(chunk)
    const out = source.buffer.getChannelData(0)
    if (offset + bytes.length / 2 > frames) throw Error('音源超出缓冲区')
    for (let i = 0; i < bytes.length; i += 2) {
      const sample = bytes.charCodeAt(i) | (bytes.charCodeAt(i + 1) << 8)
      out[offset++] = ((sample << 16) >> 16) / 32768
    }
  }
  if (chunks) window.appendSpeechPCM = append
  else append(base64)
  source.connect(dest)
  let used = false
  navigator.mediaDevices.getUserMedia = async () => {
    if (used) throw new Error('重复请求测试音源')
    used = true
    await context.resume()
    timing.silenceAt = context.currentTime
    timing.silenceWallMs = performance.timeOrigin + performance.now()
    silence.start(timing.silenceAt)
    return dest.stream
  }
  window.startSpeechTest = () => {
    if (offset !== frames) throw Error('音源载入不完整')
    if (!used || context.state !== 'running') throw new Error('测试音源未启用')
    const start = context.currentTime + 0.1
    timing.sourceAt = start
    timing.sourceFrames = offset
    timing.scheduleWallMs = performance.timeOrigin + performance.now()
    timing.warmupSeconds = start - timing.silenceAt
    // An idle graph can drop the final partial MediaStream block as soon
    // as the buffer source ends. Keep its zero-valued carrier alive through
    // the handoff. This does not pad, crop or reschedule the source buffer.
    timing.carrierStopAt = start + source.buffer.duration + 0.25
    silence.stop(timing.carrierStopAt)
    source.start(start)
    window.speechTime = () => context.currentTime - start
    if (filmTail || full) {
      const clock = []
      window.listenFilmClock = clock
      const sample = () => {
        const ms = window.speechTime() * 1000
        if (!clock.length || ms > clock.at(-1)[1])
          clock.push([performance.timeOrigin + performance.now(), ms])
        if (ms < (source.buffer.duration + filmTail) * 1000) requestAnimationFrame(sample)
      }
      sample()
    }
    return source.buffer.duration
  }
}

// The handshake, the first full PCM block, the relay's receipt and the
// presenter's button have different meanings. Do not collapse their clocks.
export function openingClock() {
  const data = {}
  const wall = () => performance.timeOrigin + performance.now()
  let frames = 0
  return {
    data,
    begin() { data.clickWallMs = wall() },
    frame(payload) {
      frames++
      data.firstFrameWallMs ??= wall()
      if (data.firstSignalFrame == null && payload.some(byte => byte !== 0)) {
        data.firstSignalFrame = frames
        data.firstSignalWallMs = wall()
      }
    },
    packet(item) {
      if (item.ready) data.handshakeWallMs ??= wall()
      if (data.firstReceiptWallMs == null && Number.isInteger(item.elapsed) &&
          item.elapsed >= 1 && item.elapsed * 10 <= frames && !item.ready) {
        data.firstReceiptWallMs = wall()
        data.receivedFrames = item.elapsed * 10
      }
    },
    confirm() {
      data.confirmedWallMs = wall()
      data.framesAtConfirmation = frames
      assert.ok(data.handshakeWallMs && data.firstFrameWallMs && data.firstReceiptWallMs,
        '没有现场握手、完整输入包和中继确认的证据')
    },
    arm() {
      assert.ok(data.confirmedWallMs && data.framesAtConfirmation >= 10, '输入尚未确认')
      assert.equal(data.firstSignalFrame, undefined, '原声排程前已收到非零声音')
      data.framesBeforeSchedule = frames
      data.armWallMs = wall()
    },
  }
}

export async function checkLiveSpeech({ page, click, kind, out, originalFrame, open }) {
  const full = kind === 'lecture'
  const drain = full || kind === 'shore' || kind === 'opening' || kind === 'district'
  // A single continuous take tests whether the spoken promise keeps the
  // earlier damage, even when other topics were discussed in between.
  const [start, duration] = full ? [0, 919.8236666666667] :
    kind === 'shore' ? [358, 160] : kind === 'opening' ? [0, 20] :
    // Start before the district's railway discussion so comparisons
    // include the same lead-in, speaker changes and short pauses.
    kind === 'district' ? [112, 94] :
    kind === 'loss' ? [374, 43] : [484, 26.5]
  const chunks = duration > 60
  const frames = Math.round(duration * 24000)
  const filming = process.env.ZHIYU_FILM_LISTEN === '1'
  const filmTail = filming && !full ? 2 : 0
  const file = 'output/场景迭代/推平定版/source.mp3'
  const source = readFileSync(file)
  const hash = createHash('sha256').update(source).digest('hex')
  assert.equal(hash, '3d1a3f5384243fc527277e1f94acea0f0ffab0340c2f8b7408345ae09c543df3')
  const pcm = execFileSync(
    'ffmpeg',
    [
      '-nostdin',
      '-v',
      'error',
      '-i',
      file,
      '-af',
      full ? 'aresample=24000,apad=whole_len=' + frames : 'atrim=start=' + start + ',asetpts=PTS-STARTPTS',
      '-t',
      String(duration),
      '-ac',
      '1',
      '-ar',
      '24000',
      '-f',
      's16le',
      'pipe:1',
    ],
    { maxBuffer: frames * 2 + 1024 * 1024 },
  )
  assert.equal(pcm.length, frames * 2)
  const samples = [],
    packets = [],
    providers = []
  const result = { kind, start, duration, hash, terms, providers, packets, samples }
  const opening = openingClock()
  result.inputOpening = opening.data
  const log = join(out, kind + '-listen.json')
  assert.ok(!existsSync(log))
  await page.evaluate(substituteInput, {
    base64: chunks ? null : pcm.toString('base64'),
    frames,
    chunks,
    full,
    filmTail,
  })
  if (chunks) {
    // One reusable Web Audio buffer, at most 512 KiB of PCM per renderer message.
    const bytes = 512 * 1024
    for (let offset = 0; offset < pcm.length; offset += bytes)
      await page.evaluate(
        (chunk) => window.appendSpeechPCM(chunk),
        pcm.subarray(offset, offset + bytes).toString('base64'),
      )
  }
  const model = page.getByLabel('本次模型', { exact: true })
  await page.waitForFunction(() => document.querySelector('.session-choice')?.innerText.includes('本机听写'))
  if (process.env.ZHIYU_LISTEN_WRITER === 'excerpt') {
    await model.click()
    await page.getByLabel('观点整理', { exact: true }).selectOption('excerpt')
    await page.keyboard.press('Escape')
    await page.waitForFunction(() =>
      document.querySelector('.session-choice')?.innerText.includes('原文摘录'),
    )
  }
  const choice = await model.innerText()
  assert.match(choice, /本机听写 · 分人/)
  assert.match(choice, /原文摘录|本机千问 3/)
  result.choice = choice
  await page.getByLabel('画布主题', { exact: true }).fill('城市规划与公众参与')
  await click('更多设置')
  await page.getByLabel('专有名词', { exact: true }).fill(terms)
  if ((await page.getByLabel('无限画布', { exact: true }).getAttribute('aria-pressed')) !== 'true')
    await click('无限画布')
  let started, pcmFrames = 0, firstFrame
  const inputClock = []
  result.inputClock = inputClock
  result.sourceLevels = energyProfile(pcm)
  result.inputLevels = []
  // Record only durations, not request bodies or review transcripts.
  // The local writer and long re-listens may compete with live captions.
  result.writing = []
  result.reviews = []
  const writing = new WeakMap()
  page.on('request', (request) => {
    if (!started || new URL(request.url()).pathname !== '/api/forma/outline') return
    const event = { from: Math.round(performance.now() - started) }
    writing.set(request, event)
    result.writing.push(event)
  })
  for (const type of ['requestfinished', 'requestfailed']) {
    page.on(type, (request) => {
      const event = writing.get(request)
      if (event) Object.assign(event, { to: Math.round(performance.now() - started), failed: type === 'requestfailed' })
    })
  }
  page.on('websocket', (socket) => {
    providers.push(new URL(socket.url()).searchParams.get('provider'))
    // Count outbound 100 ms frames without retaining the microphone bytes.
    // The source and the application's AudioWorklet use distinct contexts.
    // A slow decoder's final timestamp alone cannot measure capture drift.
    socket.on('framesent', ({ payload }) => {
      if (typeof payload === 'string' || payload.byteLength !== 4800) return
      firstFrame ??= performance.now()
      opening.frame(payload)
      pcmFrames++
      result.inputLevels.push([performance.timeOrigin + performance.now(), ...energyProfile(payload)])
    })
    socket.on('framereceived', ({ payload }) => {
      if (typeof payload !== 'string') return
      const item = JSON.parse(payload)
      opening.packet(item)
      if (item.review && !item.warning)
        result.reviews.push({ ms: Math.round(performance.now() - started), at: item.at, to: item.to })
      if (item.final || item.partial || item.warning || item.error || item.ready || (drain && item.end))
        packets.push({ ms: started && Math.round(performance.now() - started), item })
    })
  })
  const begin = performance.now()
  opening.begin()
  await click('开始收音')
  const stop = page.getByRole('button', { name: '停止收音', exact: true })
  try {
    await stop.first().waitFor({ timeout: 45000 })
    result.startupMs = Math.round(performance.now() - begin)
    opening.confirm()
  } catch (error) {
    writeFileSync(join(out, kind + '-opening-failed.json'), JSON.stringify(opening.data), { flag: 'wx' })
    throw error
  }
  assert.deepEqual(providers, ['whisper-speakers'])
  const screen = await open()
  await screen.locator('.infinite-stage').waitFor()
  const captions = page.locator('.voice-switch')
  if ((await captions.getAttribute('aria-pressed')) !== 'true') await captions.click()
  await click('实时转写')
  await page.locator('.transcript-window').waitFor()
  result.entryLayout = await transcriptEntry(page)
  const pages = [page, screen]
  const figs = new Set()
  console.log(kind, choice, '已就绪', result.startupMs)
  const finishFilm = filming
    ? await castListenMac({ out, kind, pages, source, hash, from: start, duration, tail: filmTail })
    : null
  let passed = false
  let last, nextClock = 0, nextInput = 0, nextMeasure = 0
  // Independent of the page clock and CDP callbacks. If both captured
  // windows go quiet, distinguish a stalled Node sampler from a busy page.
  result.recorderHolds = []
  let beat = performance.now()
  const pulse = setInterval(() => {
    const now = performance.now()
    if (started && now - beat > 300) {
      result.recorderHolds.push({
        fromWallMs: Math.round(performance.timeOrigin + beat),
        toWallMs: Math.round(performance.timeOrigin + now),
        lateMs: Math.round(now - beat - 100),
      })
    }
    beat = now
  }, 100)
  try {
    opening.arm()
    assert.ok(Math.abs((await page.evaluate(() => window.startSpeechTest())) - duration) < 1 / 24000)
    started = performance.now() + 100
    opening.data.source = await page.evaluate(() => window.speechStartTrace)
    do {
      const [stamp, presenter, audience] = await Promise.all([
        page.evaluate(() => ({ source: window.speechTime(), wall: performance.timeOrigin + performance.now() })),
        ...pages.map((p) => p.evaluate(originalFrame, true)),
      ])
      const time = stamp.source
      assert.ok(performance.now() - started < (duration + 15) * 1000)
      assert.equal(audience.sources, 0)
      const signature = JSON.stringify(
        [presenter, audience].map((f) => [
          f.caption,
          f.captionPhase,
          f.ending,
          f.staking,
          f.camera,
          f.captionConflict,
          f.canopy,
          f.plate,
          f.scene?.node,
          f.publishedLines,
          f.point,
          f.keptWater,
          f.keptTrees,
          f.items,
          f.legend,
          f.cue,
          f.cueKind,
          f.entering,
          f.overlappingLegends,
          f.grade,
          f.trace,
          f.silt,
          f.tilt,
          f.felled,
          f.flag,
          f.flagHandoff,
          f.sapling,
        ]),
      )
      if (signature !== last) {
        // Keep the shared source clock for comparisons. Also retain the
        // time at which each renderer finished sampling, including stalls.
        samples.push({ time, clockWallMs: stamp.wall, presenter, audience })
        last = signature
        if (audience.plate) figs.add(audience.legend)
      }
      if (time >= nextInput && pcmFrames) {
        inputClock.push({ time, pcmFrames, wallMs: Math.round(performance.now() - firstFrame) })
        nextInput += 5
      }
      if (full && time >= nextClock) {
        const measure = time >= nextMeasure
        await finishFilm.checkpoint(
          measure && {
            time,
            packets: packets.length,
            finals: packets.filter((p) => p.item.final).length,
            changes: samples.length,
            input: inputClock.at(-1),
            presenter,
            audience,
          },
        )
        nextClock += 6
        if (measure) nextMeasure += 30
      }
      if (time >= duration + (full ? 0 : 2.5)) break
      await wait(45)
    } while (true)
    if (drain && filming) await finishFilm.stopFrames()
    result.figures = [...figs]
    result.points = await screen
      .locator('.field-node .field-piece')
      .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')).filter(Boolean))
    console.log(
      kind,
      '上屏变化',
      samples.length,
      '画面',
      result.figures,
      '定稿',
      packets.filter((p) => p.item.final).length,
    )
    await Promise.all(
      pages.map((tab, i) =>
        tab.screenshot({
          path: join(out, kind + (i ? '-screen.jpg' : '-host.jpg')),
          quality: 88,
        }),
      ),
    )
    await stop.first().click()
    if (drain) {
      const deadline = performance.now() + 45000
      while (!packets.some(({ item }) => item.end)) {
        assert.ok(performance.now() < deadline, '停止收音后未收到本机识别结束包')
        await wait(200)
      }
    } else await wait(1200)
    assert.deepEqual(providers, ['whisper-speakers'])
    result.captionReviews = checkWarnings(result)
    if (result.captionReviews.length) console.warn('有拦截的字幕待单独复核', result.captionReviews)
    assert.ok(packets.some((e) => e.item.final))
    assert.ok(samples.some(({ audience }) => audience.caption))
    passed = true
  } catch (error) {
    if (full) result.error = String(error)
    throw error
  } finally {
    clearInterval(pulse)
    try {
      writeFileSync(log, JSON.stringify(result))
    } finally {
      await finishFilm?.(passed, result.error)
    }
  }
}
