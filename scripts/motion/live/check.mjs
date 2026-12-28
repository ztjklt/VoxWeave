// Check the already observed output. This command cannot call the recognizer,
// change the recorded take or supply direction to the audience window.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { measure } from '../measure.mjs'
import { layoutField } from '../../../src/fieldLayout.js'
import { art } from '../../../src/motion/spread.js'
const dir = process.argv[2]
const trace = JSON.parse(readFileSync(join(dir, 'input.json')))
const statuses = readFileSync(join(dir, 'status.log'), 'utf8').trim().split('\n').map(JSON.parse)
const settled = statuses.at(-1).ok
assert.ok(statuses.find((s) => s.ready && !s.clip && s.limit >= 599))
assert.ok(!statuses.some((s) => s.error || s.gone || s.ok === false))
assert.equal(trace.hints, '')
const finals = trace.events.filter((e) => e.final)
const maps = measure(trace)
assert.equal(finals.length, maps.length)
const all = new Set(),
  active = new Set(),
  pictures = new Set(),
  verse = new Set(),
  feelings = new Set(),
  styles = new Set(),
  kinds = {}
let previous,
  longest = 0,
  lastAt = 0
const changes = []
for (const [index, { time, graph: g }] of maps.entries()) {
  // The projection can legitimately decorate a question without adding
  // a permanent object to the speaker's notes. Inspect the drawing layer.
  const world = layoutField(g)
  const p = world.byId.get(world.activeId)
  assert.ok(p, '找不到现场焦点')
  const shot = p?.performance
  const type = shot?.picture || shot?.kind || 'normal'

  all.add(p.id)
  if (shot) {
    active.add(p.id)
    if (shot.feeling) feelings.add(shot.id)
    if (type === 'verse') verse.add(p.id)
    else if (shot.picture) {
      assert.ok(art[type] && shot.phrase.includes(shot.word))
      pictures.add(p.id)
      styles.add(type)
    }
    assert.ok(!p.poster)
  }
  if (!shot || shot.id !== previous) {
    longest = Math.max(longest, time - lastAt)
    lastAt = time
    kinds[type] = (kinds[type] || 0) + 1
    changes.push({
      time,
      type,
      variant: shot?.variant,
      active: g.activeId,
      source: shot?.id,
      feeling: shot?.feeling?.mood,
      review: !!finals[index].speakerReview,
    })
  }
  previous = shot?.id
}
const frames = readdirSync(dir)
  .filter((n) => n.endsWith('.jpg'))
  .sort()
  .map((n) => parseInt(n))
const gaps = frames.slice(1).map((n, i) => n - frames[i])
// Count a repeated asset only when a different point brings it back.
// The same receipt changing in place is a continuous action.
const pages = changes.filter((c, i) => !i || c.active !== changes[i - 1].active)
const repeated = pages.filter(
  (c, i) => i && art[c.type] && c.type === pages[i - 1].type && c.variant === pages[i - 1].variant,
)
const totals = {
  provider: trace.provider,
  emptyHints: trace.hints === '',
  complete: !!settled,
  packets: trace.received,
  partials: trace.events.filter((e) => e.partial).length,
  finals: finals.length,
  review: finals.filter((e) => e.speakerReview).length,
  firstPartial: trace.events.find((e) => e.partial)?.time,
  firstFinal: finals[0]?.time,
  lastFinal: finals.at(-1)?.time,
  activeNodes: all.size,
  performanceNodes: active.size,
  illustratedNodes: pictures.size,
  verseNodes: verse.size,
  questions: changes.filter((c) => c.variant === 'question').length,
  adjacentIllustrationRepeats: repeated.length,
  ordinarySettlements: changes.filter((c) => c.type === 'normal').length,
  reactions: feelings.size,
  illustrationTypes: [...styles],
  kinds,
  frames: frames.length,
  lastFrame: frames.at(-1),
  largestGapSeconds: Math.max(...gaps) / 30,
  holdsOver300ms: gaps.filter((n) => n > 9).length,
}
if (settled) {
  assert.equal(trace.events.at(-1).end, true)
  assert.equal(frames.length, statuses.at(-1).count)
  assert.equal(frames[0], 0)
  assert.ok(frames.at(-1) / 30 > 598)
  assert.equal(trace.received, 6006)
  writeFileSync(join(dir, 'audit.json'), JSON.stringify({ totals, changes }, null, 2))
}
console.log(JSON.stringify(totals, null, 2))
