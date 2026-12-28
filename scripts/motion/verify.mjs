// Recompute the public graph at every received final. This evaluates renderer
// inputs and layout, never screen latency, transcriber quality or audience taste.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { measure } from './measure.mjs'
import { planField } from '../../src/engine/plan.js'
import { layoutField, stabilizeField } from '../../src/fieldLayout.js'
import { resolveFieldView } from '../../src/fieldCamera.js'
import { motionFocus } from '../../src/motionScore.js'

const directory = new URL('../../output/motion/', import.meta.url)
function verify(name) {
  const trace = JSON.parse(readFileSync(new URL(name + '.json', directory)))
  assert.equal(trace.events.at(-1).end, true)
  const interval = trace.events
    .filter((e) => e.final && Number.isFinite(e.to))
    .map((e) => Math.round(e.time - e.to * 1000))
    .sort((a, b) => a - b)
  const pt = (p) => interval[Math.ceil(interval.length * p) - 1]
  const stats = {
    packets: trace.received,
    partials: trace.events.filter((e) => e.partial).length,
    warnings: trace.events.filter((e) => e.warning).length,
    firstPartial: trace.events.find((e) => e.partial)?.time,
    firstFinal: trace.events.find((e) => e.final)?.time,
    finalAfterSegmentEndMs: { median: pt(0.5), p90: pt(0.9), max: pt(1) },
    endMs: trace.events.at(-1).time,
  }
  const frames = measure(trace)
  const actions = []
  let positioned,
    plan,
    subjects = 0,
    ordinary = 0,
    max = 0,
    basic = 0,
    old
  for (const { time, graph } of frames) {
    plan = planField(graph, plan, null, {}, time)
    positioned = stabilizeField(plan.graph, positioned)
    const world = layoutField(positioned)
    max = Math.max(world.nodes.length, max)
    for (const p of world.nodes) {
      assert.ok([p.x, p.y, p.w, p.h].every(Number.isFinite))
      if (p.actorId) assert.ok(world.byId.has(p.actorId))
    }
    for (const edge of world.wires) assert.ok(world.byId.has(edge.from) && world.byId.has(edge.to))
    for (const [w, h] of [
      [1280, 720],
      [1920, 1080],
      [420, 880],
      [768, 1024],
    ]) {
      const lens = resolveFieldView(world, null, w, h)
      assert.ok([lens.x, lens.y, lens.k].every(Number.isFinite) && lens.k > 0)
    }
    const actor = world.byId.get(world.activeId)?.performance
    if (actor) {
      subjects++
      if (actor.id !== old) actions.push([time, actor.owner, actor.kind, actor.action, actor.id])
    } else if (motionFocus(world)) ordinary++
    else basic++
    old = actor?.id
  }
  return {
    ...stats,
    finals: frames.length,
    peakNodes: max,
    subjectFocus: subjects,
    ordinaryMotionFocus: ordinary,
    otherFocus: basic,
    actions,
  }
}
const report = {}
for (const name of process.argv.slice(2)) {
  if (!['mic', 'mic2', 'full', 'synthetic'].includes(name)) throw Error('未知录音')
  const { actions, ...stats } = (report[name] = verify(name))
  console.log(name, JSON.stringify(stats), 'changes', actions.length)
}
writeFileSync(new URL('verification.json', directory), JSON.stringify(report, null, 2), { mode: 0o600 })
