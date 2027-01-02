// Native application, microphone mode. The main process holds the file,
// and the capture script provides just a single unlabelled stream of samples.
// Run with scripts/check-mac-screens.mjs APP EMPTY_OUTPUT --listen-blind AUDIO.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, existsSync, statfsSync } from 'node:fs'
import { join, extname } from 'node:path'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { substituteInput, energyProfile, openingClock } from './listen-mac.mjs'
import { transcriptEntry } from './transcript-entry.mjs'
import { castListenMac } from './cast-mac.mjs'
import { mapProbe, mapProof } from './map-proof.mjs'
import { projectionPolicy } from '../../src/stageRelations.js'
import { hiddenSpeech } from '../../src/speechRelations.js'

export async function recordBlind({ page, click, open, out, file, writer = 'excerpt', trace = false, closing = false, adaptive = false }) {
  assert.ok(['excerpt', 'deepseek'].includes(writer))
  assert.ok(!existsSync(join(out, 'blind')))
  const probe = JSON.parse(
    execFileSync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_type:format=duration',
      '-of',
      'json',
      file,
    ]),
  )
  assert.deepEqual(
    probe.streams.map((s) => s.codec_type),
    ['audio'],
  )
  const source = readFileSync(file)
  const hash = createHash('sha256').update(source).digest('hex')
  const pcm = execFileSync(
    'ffmpeg',
    [
      '-nostdin',
      '-v',
      'error',
      '-xerror',
      '-i',
      file,
      '-map',
      '0:a:0',
      '-vn',
      '-sn',
      '-dn',
      '-ac',
      '1',
      '-ar',
      '24000',
      '-f',
      's16le',
      'pipe:1',
    ],
    { maxBuffer: 128 * 1024 * 1024 },
  )
  const frames = pcm.length / 2
  const duration = frames / 24000
  const tail = 8
  assert.ok(duration > 0 && Math.abs(Number(probe.format.duration) - duration) < 0.3)
  // MicrophoneLink expects 100 ms PCM packets. A separate AudioContext
  // delivers them at the hardware clock rate, never as a transcription file.
  await page.evaluate(substituteInput, { frames, chunks: true, filmTail: tail })
  for (let i = 0; i < pcm.length; i += 524288) {
    await page.evaluate((b) => window.appendSpeechPCM(b), pcm.subarray(i, i + 524288).toString('base64'))
  }
  const model = page.getByLabel('本次模型', { exact: true })
  await page.waitForFunction(() => document.querySelector('.session-choice')?.innerText.includes('本机听写'))
  const target = writer === 'excerpt' ? '原文摘录' : 'DeepSeek Flash'
  if (!(await model.innerText()).includes(target)) {
    await model.click()
    await page.getByLabel('观点整理', { exact: true }).selectOption(writer)
    await page.keyboard.press('Escape')
  }
  await page.waitForFunction(
    (name) => document.querySelector('.session-choice')?.innerText.includes(name),
    target,
  )
  const choice = await model.innerText()
  assert.match(choice, /本机听写 · 分人/)
  if ((await page.getByLabel('无限画布', { exact: true }).getAttribute('aria-pressed')) !== 'true')
    await click('无限画布')
  if (writer === 'deepseek') {
    await model.click()
    const extra = page.locator('.model-reviews input')
    await extra.first().waitFor()
    assert.equal(await extra.count(), 2)
    for (const box of await extra.all()) await box.uncheck()
    assert.equal(await page.locator('.model-reviews input:checked').count(), 0)
    await page.keyboard.press('Escape')
    // Exercise the same limit as the existing isolated upstream guard. The
    // 26th attempt must be avoided by the application, before that guard.
    await click('本场检查')
    const budget = page.getByLabel('本场实时观点上限', { exact: true })
    await budget.selectOption('25')
    assert.equal(await budget.inputValue(), '25')
    await click('关闭本场检查')
  }
  await click('更多设置')
  assert.equal(await page.getByLabel('画布主题', { exact: true }).inputValue(), '')
  assert.equal(await page.getByLabel('专有名词', { exact: true }).inputValue(), '')
  const audit = {
    duration,
    tail,
    hash,
    choice,
    writer,
    adaptive,
    backgroundReviews: false,
    blankTitle: true,
    blankTerms: true,
    hints: [],
    providers: [],
    pcmFrames: 0,
    drafts: 0,
    finals: 0,
    errors: 0,
    warnings: 0,
    end: false,
    seconds: 0,
  }
  const levels = []
  const opening = openingClock()
  audit.inputOpening = opening.data
  const messages = []
  const policy = projectionPolicy({ records: [], outline: [] })
  const observedFinals = []
  const stamp = (value) => createHash('sha256').update(value).digest('hex').slice(0, 24)
  let begin = 0
  const relative = () => (begin ? Math.round(performance.now() - begin) : null)
  if (trace)
    page.on('response', (r) => {
      const path = new URL(r.url()).pathname
      if (path !== '/api/forma/outline') return
      const input = r.request().postDataJSON()
      messages.push({
        ms: relative(),
        operation: 'outline',
        provider: input.provider,
        version: input.engineVersion,
        textDigest: stamp(input.text || ''),
        http: r.status(),
      })
    })
  // Count service messages without displaying or saving their text.
  page.on('websocket', (ws) => {
    audit.providers.push(new URL(ws.url()).searchParams.get('provider'))
    let header = true
    ws.on('framesent', ({ payload }) => {
      if (header) {
        header = false
        audit.hints.push(typeof payload === 'string' && payload.trim() === '')
      }
      if (typeof payload !== 'string' && payload.byteLength === 4800) {
        audit.pcmFrames++
        opening.frame(payload)
        levels.push(...energyProfile(payload))
      }
    })
    ws.on('framereceived', ({ payload }) => {
      if (typeof payload !== 'string') return
      const event = JSON.parse(payload)
      opening.packet(event)
      if (trace && writer === 'deepseek' && event.final)
        observedFinals.push({
          ms: relative(),
          text: event.final,
          speaker: event.speaker,
          at: event.at,
          to: event.to,
          speakerReview: event.speakerReview,
        })
      if (
        trace &&
        ['partial', 'final', 'review', 'warning', 'error', 'end'].some((k) => Object.hasOwn(event, k))
      ) {
        const op = ['final', 'review', 'partial', 'error', 'warning', 'end'].find((k) =>
          Object.hasOwn(event, k),
        )
        const text = typeof event[op] === 'string' ? event[op] : ''
        messages.push({
          ms: relative(),
          operation: op,
          id: event.id,
          at: event.at,
          to: event.to,
          length: text.length,
          digest: text ? stamp(text) : null,
          check: !!event.captionCheck,
          recovered: !!event.gapRestored,
          gapReview: !!event.gapReview,
          speakerReview: event.speakerReview || undefined,
          // An observer-side lower bound. Speaker-specific exclusions and
          // sticky turn suppression are also applied by the real renderer.
          protectedText: !!text && (hiddenSpeech(text) || !policy.safe(text)),
          warning: event.warning
            ? event.captionCheck
              ? 'review'
              : event.warning.includes('复听')
                ? 'relisten'
                : 'other'
            : undefined,
        })
      }
      if (event.final) audit.finals++
      if (event.partial) audit.drafts++
      if (event.error) audit.errors++
      if (event.warning) audit.warnings++
      if (event.end) audit.end = true
    })
  })
  opening.begin()
  await click('开始收音')
  const stop = page.getByRole('button', { name: '停止收音', exact: true }).first()
  try {
    await stop.waitFor({ timeout: 50000 })
    opening.confirm()
  } catch (error) {
    writeFileSync(join(out, 'blind-opening-failed.json'), JSON.stringify(opening.data), { flag: 'wx' })
    throw error
  }
  assert.deepEqual(audit.providers, ['whisper-speakers'])
  assert.deepEqual(audit.hints, [true])
  const screen = await open()
  await screen.locator('.infinite-stage').waitFor()
  const captions = page.locator('.voice-switch')
  if ((await captions.getAttribute('aria-pressed')) !== 'true') await captions.click()
  await click('实时转写')
  await page.locator('.transcript-window').waitFor()
  audit.entryLayout = await transcriptEntry(page)
  if (trace)
    await screen.evaluate(() => {
      window.focusTimeline = []
      let previous = ''
      let lastCamera = ''
      let changed = 0
      window.focusSampler = setInterval(() => {
        const el = document.querySelector('.field-node.is-near')
        const btn = el?.querySelector('.field-piece')
        const plate = el?.querySelector('.ms-score')
        const phrase = plate?.querySelector('.ms-phrase')
        const close = plate?.getBoundingClientRect()
        const box = close || el?.getBoundingClientRect()
        const camera = document.querySelector('.field-layer')?.style.transform
        const now = performance.now()
        if (camera !== lastCamera) {
          changed = now
          lastCamera = camera
        }
        const idle = now - changed >= 300
        // The historical visible flag below measures geometry and the
        // score's own opacity. During a pan, a complete box can be held
        // behind a hidden ancestor. Keep both observations for comparison.
        const onPaper = (item) => {
          if (!item || !box || box.right <= 0 || box.left >= innerWidth ||
              box.bottom <= 0 || box.top >= innerHeight || !box.width || !box.height) return false
          let alpha = 1
          for (let p = item; p; p = p.parentElement) {
            const style = getComputedStyle(p)
            if (style.display === 'none' || style.visibility !== 'visible' ||
                style.contentVisibility === 'hidden') return false
            alpha *= Number(style.opacity)
            if (alpha <= 0.05) return false
          }
          return true
        }
        const data = {
          id: el?.dataset.id,
          painted: onPaper(plate || el),
          arriving: !!el?.hasAttribute('data-arriving'),
          card: phrase?.textContent || btn?.getAttribute('aria-label'),
          visible: !!box && box.right > 0 && box.left < innerWidth && box.bottom > 0 && box.top < innerHeight &&
            (!plate || getComputedStyle(plate).opacity > 0.7),
          lens: document.querySelector('.field-layer')?.dataset.lens,
          idle,
          ...(idle && box && { bounds: [box.left, box.top, box.width, box.height].map(Math.round) }),
          motif: (plate || el)?.querySelector('[data-motif]')?.dataset.motif,
          shot: plate?.dataset.spot,
          draftLeads: !!document.querySelector('.voice-caption[data-leading]'),
          ...(idle && phrase && { overflow: phrase.scrollWidth > phrase.clientWidth + 1 ||
            plate.querySelector('.ms-copy').scrollHeight > plate.clientHeight }),
          text: document.querySelector('.voice-phrase .voice-lines')?.innerText,
        }
        const key = JSON.stringify(data)
        if (previous !== key) {
          window.focusTimeline.push({ wall: performance.timeOrigin + performance.now(), ...data })
          previous = key
        }
      }, 100)
    })
  const pages = [page, screen]
  if (trace) await screen.evaluate(mapProbe)
  const status = () => writeFileSync(join(out, 'audit.json'), JSON.stringify(audit, null, 2))
  const film = await castListenMac({
    out,
    kind: 'blind',
    pages,
    source,
    hash,
    from: 0,
    duration,
    tail,
    sourceName: 'source' + extname(file).toLowerCase(),
  })
  const started = performance.now()
  try {
    begin = started
    opening.arm()
    await page.evaluate(() => window.startSpeechTest())
    opening.data.source = await page.evaluate(() => window.speechStartTrace)
    console.log('原声计时开始，时长', duration, '秒，空白会话', choice)
    let next = 0
    while (true) {
      const time = await page.evaluate(() => window.speechTime())
      if (time >= next) {
        const { bavail, bsize } = statfsSync(out)
        assert.ok(bavail * bsize > 2 * 1024 ** 3)
        audit.seconds = Math.round(time * 100) / 100
        audit.wall = Math.round(performance.now() - started)
        audit.captionVisible = await screen.locator('.voice-caption').isVisible()
        audit.sidebarVisible = await page.locator('.transcript-window').isVisible()
        if (trace) {
          const timeline = await screen.evaluate(() => window.focusTimeline)
          writeFileSync(join(out, 'projection.json'), JSON.stringify(timeline), { mode: 0o600 })
          writeFileSync(join(out, 'events.json'), JSON.stringify(messages), { mode: 0o600 })
        }
        status()
        next += 5
      }
      if (time >= duration + tail + 0.25) break
      if (performance.now() - started > (duration + tail + 60) * 1000) throw Error('音频时钟停滞')
      await wait(205)
    }
    audit.seconds = await page.evaluate(() => window.speechTime())
    const drain = async () => {
      await stop.click()
      const until = performance.now() + 45000
      while (!audit.end && performance.now() < until) await wait(250)
    }
    if (closing) {
      // Keep the same two renderers rolling after the last audio sample.
      // This independent quiet period never changes the spoken interval.
      const wall = () => page.evaluate(() => performance.timeOrigin + performance.now())
      audit.stopWall = await wall()
      try {
        await drain()
        audit.drainedWall = await wall()
        await page.waitForFunction(() => !document.querySelector('.stop-recording') &&
          ![...document.querySelectorAll('button')].some(b => b.innerText.trim() === '整理中'),
          null, { timeout: 30000 })
        await wait(1200)
        const all = page.getByRole('button', { name: '查看全图', exact: true }).first()
        audit.overviewWall = await wall()
        await all.click({ timeout: 5000 })
        await wait(3500)
        audit.overview = await page.getByRole('button', { name: '跟随发言', exact: true })
          .first().getAttribute('aria-pressed') === 'false'
        if (audit.overview) {
          audit.returnWall = await wall()
          const follow = page.getByRole('button', { name: '跟随发言', exact: true }).first()
          await follow.click({ timeout: 3500 })
          await wait(3500)
          audit.followed = await follow.getAttribute('aria-pressed') === 'true'
        }
      } catch (error) {
        audit.closingError = error.name
      }
      audit.lastWall = await wall()
    }
    await film.stopFrames()
    await film(true)
    if (closing) {
      const dir = join(out, 'blind')
      const { clock } = JSON.parse(readFileSync(join(dir, 'host.json')))
      const [wall, ms] = clock.at(-1)
      const last = ms + audit.lastWall - wall
      if (last > ms) {
        const info = JSON.parse(readFileSync(join(dir, 'run.json')))
        clock.push([audit.lastWall, last])
        writeFileSync(join(dir, 'host.json'), JSON.stringify({ clock }))
        writeFileSync(join(dir, 'run.json'), JSON.stringify({ ...info, finish: last / 1000 }))
      }
    }
    if (trace) {
      const timeline = await screen.evaluate(() => {
        clearInterval(window.focusSampler)
        return window.focusTimeline
      })
      // Public projection only. Trial-specific local artifact, never a prompt.
      writeFileSync(join(out, 'projection.json'), JSON.stringify(timeline), { mode: 0o600 })
      writeFileSync(join(out, 'map-proof.json'), JSON.stringify(await screen.evaluate(mapProof)), { mode: 0o600 })
    }
    console.log('已录完，正在排空服务')
    if (!closing) await drain()
    assert.ok(audit.hints.every(Boolean))
    assert.ok(audit.providers.every((s) => s === 'whisper-speakers'))
    // These 10 ms loudness measurements let us check timing without reading
    // a transcript, commissioning a second recognizer, or replaying the take.
    writeFileSync(join(out, 'levels.json'), JSON.stringify({ original: energyProfile(pcm), input: levels }))
  } finally {
    if (trace) writeFileSync(join(out, 'events.json'), JSON.stringify(messages), { mode: 0o600 })
    status()
  }
  if (observedFinals.length) {
    // A diagnostic after capture only. No transcript is replayed into the app.
    const { extractAfterStop } = await import('./extract-blind.mjs')
    const result = extractAfterStop(observedFinals)
    writeFileSync(join(out, 'offline-excerpts.json'), JSON.stringify(result, null, 2), { mode: 0o600 })
  }
}
