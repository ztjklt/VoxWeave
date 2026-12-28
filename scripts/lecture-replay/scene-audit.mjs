// Run against a completed capture. All reported positions use the original MP3 clock.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

function audit(folder) {
  const read = (name) => JSON.parse(readFileSync(join(folder, name + '.json'), 'utf8'))
  const run = read('run'),
    host = read('host'),
    screen = read('screen')
  assert.deepEqual(run.errors, [])
  const clock = host.clock
  assert.ok(clock.length >= 2)
  function media(wall) {
    const later = clock.findIndex(([at]) => at >= wall)
    const i = later < 0 ? clock.length - 1 : Math.max(1, later)
    const [a, x] = clock[i - 1],
      [b, y] = clock[i]
    return Math.round(x + ((wall - a) * (y - x)) / (b - a))
  }

  const changes = []
  assert.equal(host.changes.length, screen.changes.length)
  for (const [index, h] of host.changes.entries()) {
    const s = screen.changes[index]
    assert.deepEqual([h.serial, h.n, h.final], [s.serial, s.n, s.final])
    if (h.at == null || h.at < run.from * 1000 || h.at >= run.finish * 1000) continue
    changes.push({
      eventMs: h.at,
      hostMs: h.paint ? media(h.paint) : null,
      screenMs: s.paint ? media(s.paint) : null,
      hostText: h.visible ?? null,
      screenText: s.visible ?? null,
    })
  }
  const scenes = (side) => {
    const start = run.from * 1000
    const rows = side.scenes.map(([wall, state]) => {
      const [
        subject,
        stage,
        signal,
        accent,
        target,
        water,
        trees,
        site,
        plan,
        legend,
        action,
        layers,
        node,
        headline,
      ] = state.split('|')
      return {
        ms: media(wall),
        subject,
        stage,
        signal,
        accent,
        target,
        water,
        trees,
        site,
        plan,
        legend,
        action,
        layers,
        node,
        headline,
      }
    })
    const initial = rows.findLast((row) => row.ms <= start)
    return [
      ...(initial ? [{ ...initial, ms: start }] : []),
      ...rows.filter((row) => row.ms > start && row.ms < run.finish * 1000),
    ]
  }
  function observed(series) {
    return (series || [])
      .map(([wall, value]) => [media(wall), value])
      .filter(([ms]) => ms >= run.from * 1000 && ms < run.finish * 1000)
  }
  return {
    run,
    hostScenes: scenes(host),
    screenScenes: scenes(screen),
    drawings: [host, screen].map((s) => observed(s.drawings)),
    positions: [host, screen].map((s) => observed(s.positions)),
    changes,
    layout: [host, screen].map((s) => ({ overlaps: s.overlaps, clips: s.clips, visibleFrames: s.shown })),
  }
}

assert.ok(process.argv.length > 2, 'Pass completed capture directories')
console.log(JSON.stringify(process.argv.slice(2).map(audit), null, 2))
