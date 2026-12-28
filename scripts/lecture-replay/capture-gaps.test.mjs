import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { captureGaps } from './capture-gaps.mjs'

function fixture(t, clock, host, screen, meta) {
  const dir = mkdtempSync(join(tmpdir(), 'zhiyu-capture-gaps-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(join(dir, 'clock.json'), JSON.stringify(clock))
  if (meta) writeFileSync(join(dir, 'listen-mode.json'), JSON.stringify(meta))
  for (const [side, times] of Object.entries({ host, screen })) {
    mkdirSync(join(dir, side))
    const rows = times.map((time, i) => time + '\t' + (i % 2 ? 'reel-000000.mjpg@100+20' : i + '.jpg') + '\n')
    writeFileSync(join(dir, side, 'frames.tsv'), rows.join(''))
  }
  return dir
}

test('不等距时钟、部分覆盖、不同双窗速率和严格阈值', (t) => {
  const dir = fixture(
    t,
    [
      [1000, 389500],
      [2000, 390500],
      [3200, 393500],
      [3500, 394000],
    ],
    [1100, 1250, 1500, 1750, 2000, 2500, 3250, 3500, 3700],
    [1200, 3600],
    { from: 389.75, finish: 394.15 },
  )
  const { loss, promise, all, perSecond } = captureGaps(dir)
  assert.deepEqual(loss.observedSec, [390, 394])
  assert.equal(loss.coverage, 'partial')
  assert.equal(loss.wallDurationMs, 2000)
  assert.deepEqual(loss.host, {
    frames: 5,
    captureHz: 2.5,
    intervals: 5,
    p50Ms: 250,
    p95Ms: 700,
    maxMs: 750,
    over250ms: 2,
    over500ms: 1,
    longestGap: { fromSec: 391.75, toSec: 393.5833 },
    includingEdges: {
      maxMs: 750,
      over250ms: 2,
      over500ms: 1,
      longestGap: { fromSec: 391.75, toSec: 393.5833, clippedStart: false, clippedEnd: false },
    },
  })
  assert.equal(loss.screen.frames, 0)
  assert.equal(loss.screen.maxMs, null)
  assert.equal(loss.screen.includingEdges.maxMs, 2000)
  assert.deepEqual(loss.screen.includingEdges.longestGap, {
    fromSec: 390,
    toSec: 394,
    clippedStart: true,
    clippedEnd: true,
  })
  assert.equal(promise.coverage, 'none')
  assert.equal(promise.host, null)
  assert.deepEqual(all.observedSec, [389.75, 394])
  assert.equal(all.host.frames, 6)
  assert.deepEqual(perSecond, { firstSecond: 389, host: [1, 3, 1, 0, 1], screen: [0, 0, 0, 0, 0] })
})

test('窗口正好被长停顿跨过；窗口末端的实帧属于下一秒', (t) => {
  const dir = fixture(
    t,
    [
      [0, 489000],
      [21000, 510000],
    ],
    [0, 21000],
    [1000, 11000, 20000],
  )
  const { promise, perSecond, all } = captureGaps(dir)
  assert.equal(promise.coverage, 'full')
  assert.equal(promise.host.p50Ms, null)
  assert.equal(promise.host.includingEdges.maxMs, 19000)
  assert.equal(promise.host.includingEdges.over500ms, 1)
  assert.equal(promise.screen.frames, 2)
  assert.equal(promise.screen.p50Ms, 9500)
  assert.equal(promise.screen.p95Ms, 9950)
  assert.equal(promise.screen.includingEdges.longestGap.clippedStart, false)
  assert.equal(perSecond.screen[509 - perSecond.firstSecond], 1)
  assert.equal(all.screen.frames, 3)
})

test('旧片时钟与最后不足一秒的区间；CLI 仅读索引并输出一个 JSON', (t) => {
  const clock = [
    [1000, 500500],
    [1500, 501500],
  ]
  const dir = fixture(t, clock, [1000, 1250, 1490], [])
  rmSync(join(dir, 'clock.json'))
  writeFileSync(join(dir, 'host.json'), JSON.stringify({ clock }))
  // Transient partial last line from the capture process.
  writeFileSync(join(dir, 'host/frames.tsv'), '1000\t0.jpg\n1250\t1.jpg\n1490\t2.jpg\n151')
  const before = readdirSync(dir, { recursive: true }).sort()
  const raw = readFileSync(join(dir, 'host/frames.tsv'), 'utf8')
  const cli = fileURLToPath(new URL('./capture-gaps.mjs', import.meta.url))
  const report = JSON.parse(execFileSync(process.execPath, [cli, dir], { encoding: 'utf8' }))
  assert.equal(report.clockFile, 'host.json')
  assert.equal(report.promise.coverage, 'partial')
  assert.equal(report.all.host.captureHz, 6)
  assert.deepEqual(report.perSecond, { firstSecond: 500, host: [1, 2], screen: [0, 0] })
  assert.deepEqual(readdirSync(dir, { recursive: true }).sort(), before)
  assert.equal(readFileSync(join(dir, 'host/frames.tsv'), 'utf8'), raw)
})

test('拒绝倒退时钟、倒序帧或损坏的已提交行', (t) => {
  const dir = fixture(
    t,
    [
      [0, 1],
      [1, 0],
    ],
    [],
    [],
  )
  assert.throws(() => captureGaps(dir), /时钟/)
  writeFileSync(join(dir, 'clock.json'), '[[0,0],[1000,1000]]')
  writeFileSync(join(dir, 'host/frames.tsv'), '12\t0.jpg\n11\t1.jpg\n')
  assert.throws(() => captureGaps(dir), /未递增/)
  writeFileSync(join(dir, 'host/frames.tsv'), 'bad row\n')
  assert.throws(() => captureGaps(dir), /无效帧索引/)
})
