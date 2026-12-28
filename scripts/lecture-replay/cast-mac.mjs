// Capture the two application renderers, never the user's desktop. No
// microphone, system mix or unrelated windows take part in the recording.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statfsSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { nativeFrame } from './frame-size.mjs'
import { frameStore, frameBytes } from './frame-store.mjs'

async function renderer(page, dest, id, width, waitForFrame) {
  const cdp = await page.context().newCDPSession(page)
  const height = 900
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  })
  const dir = join(dest, id)
  mkdirSync(dir)
  const log = join(dir, 'frames.tsv')
  const store = process.env.ZHIYU_PACK_FRAMES === '1' && frameStore(dir)
  let count = 0,
    time = 0
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
    const now = metadata.timestamp * 1000
    // Sample a little above the export rate. A 30 ms cut-off discards the
    // early side of a jittery 30 Hz pair and can double a visible hold.
    if (now - time < 18) return
    const bytes = Buffer.from(data, 'base64')
    if (!count && !nativeFrame(bytes, width, height)) return
    time = now
    const name = String(count++).padStart(6, '0') + '.jpg'
    if (store) {
      store.push(now, bytes)
      return
    }
    writeFileSync(join(dir, name), bytes)
    appendFileSync(log, now + '\t' + name + '\n')
  })
  await cdp.send('Page.startScreencast', {
    format: 'jpeg',
    quality: 90,
    maxWidth: width,
    maxHeight: height,
    // A ProMotion renderer can deliver 120 composited frames a second.
    // The presentation window can update much less frequently than the
    // presenter. Let it keep every frame of a short, sparse animation.
    everyNthFrame: ['1', id].includes(process.env.ZHIYU_CAST_HALF) ? 2 : 1,
  })
  if (waitForFrame) {
    const deadline = performance.now() + 5000
    while (!count && performance.now() < deadline) await wait(25)
    assert.ok(count, id + ' 窗口未收到录制首帧')
  }
  return async (marks, out) => {
    await cdp.send('Page.stopScreencast')
    await cdp.detach()
    if (store) store.close()
    if (!marks) return
    assert.ok(count > 100, id + ' 窗口取帧不足 ' + count)
    const frames = readFileSync(log, 'utf8')
      .trim()
      .split('\n')
      .map((s) => s.split('\t'))
    for (const [label, at] of marks) {
      const [, file] = frames.find(([stamp]) => Number(stamp) >= at) || frames.at(-1)
      const image = join(out, label + (id === 'screen' ? '·大屏' : '·讲者') + '.jpg')
      if (store) writeFileSync(image, frameBytes(dir, file))
      else copyFileSync(join(dir, file), image)
    }
    console.log(id, count, '帧')
  }
}

function renderers(pages, dest, waitForFrame = false) {
  return Promise.all([
    renderer(pages[0], dest, 'host', 1380, waitForFrame),
    renderer(pages[1], dest, 'screen', 1440, waitForFrame),
  ])
}

export async function castListenMac({ out, kind, pages, source, hash, from, duration, tail, sourceName = 'source.mp3' }) {
  const dest = join(out, kind)
  mkdirSync(dest)
  const full = kind === 'lecture'
  const publish = (name, value) => {
    const file = join(dest, name)
    writeFileSync(file + '.tmp', JSON.stringify(value))
    renameSync(file + '.tmp', file)
  }
  const spokenUntil = from + duration
  const finish = spokenUntil + tail
  const info = { mac: true, listen: true, kind, from, spokenUntil, finish, hash, errors: [] }
  const freeBytes = () => {
    const { bavail, bsize } = statfsSync(dest)
    return bavail * bsize
  }
  const failed = (error) => publish('capture-error.json', { error: String(error) })
  let stops
  try {
    if (full) assert.ok(freeBytes() > 2 * 1024 ** 3, '整讲录像可用空间不足 2 GiB')
    assert.match(sourceName, /^source\.[a-z0-9]+$/)
    writeFileSync(join(dest, sourceName), source)
    if (full) publish('listen-mode.json', { ...info, capturePid: process.pid })
    stops = await renderers(pages, dest, true)
  } catch (error) {
    if (full) failed(error)
    throw error
  }
  let closing
  const stopFrames = (passed) =>
    (closing ??= Promise.all(stops.map((close) => close(passed ? [] : null, dest))))
  const closeFilm = async (passed, reason) => {
    if (full && !passed) failed(reason || '整讲采集未通过')
    await stopFrames(passed)
    if (!passed) return
    const samples = await pages[0].evaluate(() => window.listenFilmClock)
    assert.ok(samples.length > 100 && samples[0][1] <= 0, '缺少收音开始时的时钟')
    assert.ok(samples.at(-1)[1] >= (duration + tail) * 1000, '没有录满原声和片尾')
    // Frame timestamps are epoch milliseconds. The encoder's media timestamps
    // are milliseconds in the complete, unmodified source recording.
    const clock = samples.map(([stamp, ms]) => [stamp, from * 1000 + ms])
    publish('host.json', { clock })
    if (full) publish('clock.json', clock)
    publish('run.json', info)
  }
  if (!full) {
    closeFilm.stopFrames = () => stopFrames(true)
    return closeFilm
  }
  const stop = async (...args) => {
    try {
      await closeFilm(...args)
    } catch (error) {
      failed(error)
      throw error
    }
  }
  let encoded = 0
  const clock = []
  stop.stopFrames = () => stopFrames(true)
  stop.checkpoint = async (measure) => {
    const errorFile = join(dest, 'encode-error.json')
    assert.ok(!existsSync(errorFile), '并行编码失败，请查看 ' + errorFile)
    const free = freeBytes()
    assert.ok(free > 2 * 1024 ** 3, '整讲录像可用空间不足 2 GiB')
    const next = await pages[0].evaluate((index) => window.listenFilmClock.slice(index), clock.length)
    clock.push(...next)
    publish('clock.json', clock)
    while (existsSync(join(dest, 'films', 'span-' + encoded + '.mp4'))) encoded += 30000
    const elapsed = clock.at(-1)?.[1] || 0
    if (elapsed > 30000) {
      const owner = join(dest, 'encoder.json')
      assert.ok(existsSync(owner), '整讲录像缺少并行编码进程')
      const encoder = JSON.parse(readFileSync(owner))
      process.kill(encoder.pid, 0)
      if (!encoder.deferUntilDone)
        assert.ok(elapsed - encoded < 120000, '并行编码超过 120 秒未跟上，已停止采集')
    }
    if (measure) {
      const status = { ...measure, clockSamples: clock.length, encodedMs: encoded, freeBytes: free }
      publish('checkpoint.json', status)
      appendFileSync(join(dest, 'measurements.ndjson'), JSON.stringify(status) + '\n')
      console.log('整讲进度', Math.floor(elapsed / 1000), '秒，已编码', encoded / 1000, '秒')
    }
  }
  return stop
}

export async function castMac(bundle, out, kind, pages) {
  const dest = join(out, kind)
  const finish = kind === 'loss' ? 36.3 : 26.2
  const spokenUntil = kind === 'loss' ? 36.3 : 20.2
  mkdirSync(dest)
  const source = readFileSync(join(bundle, 'Contents/Resources/app/site/art/local-' + kind + '.mp3'))
  const hash = createHash('sha256').update(source).digest('hex')
  writeFileSync(join(dest, 'source.mp3'), source)
  const stops = await renderers(pages, dest)
  await wait(950)
  await pages[0].evaluate(() => {
    const a = document.querySelector('.voice-demo audio')
    const clock = []
    const now = () => performance.timeOrigin + performance.now()
    const sample = () => {
      const t = a.currentTime * 1000
      if (!clock.length || t > clock.at(-1)[1]) clock.push([now(), t])
      if (!a.ended) requestAnimationFrame(sample)
    }
    a.addEventListener('playing', sample, { once: true })
    a.addEventListener(
      'ended',
      () => {
        window.filmEnd = now()
      },
      { once: true },
    )
    window.filmClock = clock
  })
  // A second CDP screenshot during an animation stalls both app windows.
  // Extract the first actual cast frame at each milestone after recording.
  const marks = []
  const snapshot = async (label) => {
    marks.push([label, Date.now()])
  }
  const stop = async () => {
    const { clock, end } = await pages[0].evaluate(() => ({ clock: window.filmClock, end: window.filmEnd }))
    // Keep recording during the quiet wait for the final graph. Its
    // timestamp comes from the original public revision, not a shortcut.
    if (end && finish > spokenUntil)
      await wait(Math.max(0, end + (finish - spokenUntil) * 1000 + 150 - Date.now()))
    for (const close of stops) await close(marks, out)
    assert.ok(end && clock.length > 100 && clock[0][1] < 200)
    assert.ok(Math.abs(clock.at(-1)[1] - spokenUntil * 1000) < 80)
    if (finish > spokenUntil) clock.push([end + (finish - spokenUntil) * 1000, finish * 1000])
    writeFileSync(join(dest, 'host.json'), JSON.stringify({ clock }))
    writeFileSync(
      join(dest, 'run.json'),
      JSON.stringify({ from: 0, finish, spokenUntil, hash, errors: [], kind, mac: true }),
    )
  }
  return { snapshot, stop }
}
