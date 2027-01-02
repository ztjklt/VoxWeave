// Opt-in, low-priority, single-process offline comparison. The argument is
// a baseline project directory. Only its source files are read. Both module
// graphs run with the same installed dependencies and identical journal.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { PerformanceObserver } from 'node:perf_hooks'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { graphStream, atlasInput } from './fixtures/long-graph.js'

if (!process.argv[2]) throw Error('Pass the baseline project directory')
const src = new URL('../src/', import.meta.url)
const baseline = pathToFileURL(resolve(process.argv[2], 'src') + '/')
const tag = '?baseline'
const hook = registerHooks({
  resolve(id, context, next) {
    const r = next(id, context)
    if (context.parentURL?.endsWith(tag) && r.url.startsWith(src.href)) return { ...r, url: r.url + tag }
    return r
  },
  load(url, context, next) {
    if (!url.startsWith(src.href) || !url.endsWith(tag)) return next(url, context)
    const file = new URL(url.slice(src.href.length, -tag.length), baseline)
    return { format: 'module', source: readFileSync(file), shortCircuit: true }
  },
})

async function engine(suffix) {
  const modules = ['project', 'graph', 'longSession', 'sessionAtlas', 'plan']
  const loaded = await Promise.all(modules.map(name => import('../src/engine/' + name + '.js' + suffix)))
  return Object.assign({}, ...loaded)
}
const old = await engine(tag), candidate = await engine('')
hook.deregister()
assert.notEqual(old.projectStage, candidate.projectStage)
assert.notEqual(old.sectionIndex, candidate.sectionIndex)

function readAtlasParts(api, input, place, prior) {
  const start = performance.now()
  const quote = api.currentQuote(input)
  const quoted = performance.now()
  const atlas = api.composeAtlas(input, place, prior)
  const composed = performance.now()
  const directory = api.directoryQuotes(input)
  const end = performance.now()
  return { result: { quote, atlas, directory }, start, end,
    ms: [end - start, quoted - start, composed - quoted, end - composed] }
}

function run(api, stream, before, now, timed) {
  const { session, shadow } = stream
  const start = performance.now()
  const projection = api.projectStage(session, shadow, {}, before?.projection)
  const projected = performance.now()
  const input = atlasInput(stream, projection, api)
  const place = api.branchAt(input)
  const interaction = { sessionId: session.id }
  let plan = api.planField(input.visible, before?.plan, null, interaction, now)
  if (plan.pending) plan = api.planField(input.visible, plan, null, interaction, plan.nextAt)
  const planned = performance.now()
  const parts = readAtlasParts(api, input, place, before?.place)
  if (timed) timed.push([parts.start, parts.end])
  return {
    projection, place, plan, input, ...parts.result,
    stats: api.knowledgeStats(projection.knowledge),
    ms: [projected - start, planned - projected, ...parts.ms],
  }
}

const ms = value => +value.toFixed(3)
const readingKeys = ['atlasAndDirectory', 'quote', 'atlas', 'directory']
const gc = []
const observer = new PerformanceObserver(list => {
  for (const e of list.getEntries()) gc.push([e.startTime, e.startTime + e.duration])
})
const overlap = (from, to) => gc.some(([start, end]) => start < to && end > from)
async function flushTimings() {
  await new Promise(resolve => setImmediate(resolve))
  await new Promise(resolve => setImmediate(resolve))
}
function report(label, pairs, keys = ['project', 'sectionAndPlan', ...readingKeys]) {
  const summary = { label, pairs: pairs.length }
  for (const [i, key] of keys.entries()) {
    summary[key] = [0, 1].map(side => {
      const list = pairs.map(pair => pair[side][i])
      if (list.length < 30) return list.map(ms)
      const ascending = [...list].sort((a,b) => a-b)
      return { p50: ms(ascending[Math.ceil(list.length * .5) - 1]),
        p90: ms(ascending[Math.ceil(list.length * .9) - 1]), max: ms(ascending.at(-1)),
        worst: list.indexOf(ascending.at(-1)) + 1 }
    })
  }
  console.log(JSON.stringify(summary))
}

// Compare just the three reads of the SAME fully projected input. Each
// final is visited in both orders. Keep no historical graph or raw words.
// GC overlaps are diagnostic only. Include every sample in the quantiles.
async function isolate() {
  const stream = graphStream()
  let projection, prior
  for (const phase of ['repeat', 'append']) {
    const pairs = []
    for (let i = 0; i < 30; i++) {
      if (phase === 'append') stream.next()
      if (!projection || phase === 'append')
        projection = candidate.projectStage(stream.session, stream.shadow, {}, projection)
      const input = atlasInput(stream, projection, candidate)
      const place = candidate.branchAt(input)
      assert.deepEqual(place, old.branchAt(input))
      for (const first of [i % 2, 1 - i % 2]) {
        const pair = []
        for (const side of [first, 1 - first])
          pair[side] = readAtlasParts(side ? candidate : old, input, place, prior)
        assert.deepEqual(pair[1].result, pair[0].result)
        const { quote, atlas, directory } = pair[1].result
        assert.equal(quote?.number, stream.session.records.length)
        assert.equal(directory?.total, stream.session.records.length)
        assert.equal(atlas?.here.page, input.section.latest + 1)
        pairs.push(pair.map(({ start, end, ms }) => ({ start, end, ms })))
      }
      prior = place
    }
    await flushTimings()
    report('isolated/' + phase, pairs.map(pair => pair.map(r => r.ms)), readingKeys)
    console.log('paired', phase, JSON.stringify({
      faster: readingKeys.map((_, j) => pairs.filter(([a, b]) => b.ms[j] < a.ms[j]).length),
      gcOverlap: [0, 1].map(side => pairs.flatMap((pair, i) =>
        overlap(pair[side].start, pair[side].end) ? [i + 1] : [])),
    }))
  }
}

async function compare(kind) {
  const stream = graphStream(504, kind), reference = graphStream(504, kind)
  let a, b, tick = 0
  const timed = [[], []]
  const runPairs = (name, count, change) => {
    const pairs = []
    const times = name === 'append' ? timed : []
    for (let i = 0; i < count; i++) {
      change?.(stream, i)
      change?.(reference, i)
      const n = stream.session.records.length
      const now = ++tick * 4000
      if (tick % 2) {
        a = run(old, reference, a, now, times[0])
        b = run(candidate, stream, b, now, times[1])
      } else {
        b = run(candidate, stream, b, now, times[1])
        a = run(old, reference, a, now, times[0])
      }
      pairs.push([a.ms, b.ms])
      // Include the complete serialized graph, private IDs, references,
      // rejections, changes, chapter previews and the settled focus.
      const { ms: left, ...expected } = a, { ms: right, ...actual } = b
      assert.deepEqual(actual, expected, kind + '/' + name + '/' + i)
      assert.equal(actual.projection.graph.activeId, actual.projection.publicIds.get('p:r' + n + ':1'))
      assert.equal(actual.plan.targetId, actual.projection.graph.activeId)
      assert.equal(actual.quote?.number, n)
      assert.equal(actual.directory?.total, n - actual.projection.blocked.size)
      assert.equal(actual.atlas?.here.page, actual.input.section.latest + 1)
    }
    report(kind + '/' + name, pairs)
  }
  runPairs('first', 1)
  runPairs('repeat', kind === 'meeting' ? 30 : 3)
  if (kind === 'meeting') {
    runPairs('append', 30, data => data.next())
    runPairs('change', 4, (data, i) => [
      () => data.revise(212, '中间位置现已复核完毕'),
      () => data.withdraw(212),
      () => data.withdraw(0),
      () => data.next(),
    ][i]())
    await flushTimings()
    console.log('append ms and GC overlaps', JSON.stringify(timed.map(list => ({
      ms: list.map(([start, end]) => ms(end - start)),
      gcOverlap: list.flatMap(([start, end], i) => overlap(start, end) ? [i + 1] : []),
    }))))
  }
  console.log(kind, 'rows', stream.session.records.length, 'branches', b.projection.graph.branches.length,
    'points', b.directory.total, 'sections', b.input.section.total)
}

// Separate diagnostic process, never force GC in either timing run. Hold
// all public results and only weak handles to the discarded private inputs.
function releasedInputs(api) {
  const stream = graphStream()
  const before = api.projectStage(stream.session, stream.shadow)
  stream.next()
  const projection = api.projectStage(stream.session, stream.shadow, {}, before)
  const input = atlasInput(stream, projection, api)
  const place = api.branchAt(input)
  const { result } = readAtlasParts(api, input, place, null)
  assert.equal(result.quote.number, 505)
  assert.equal(result.directory.total, 505)
  assert.ok(result.atlas)
  const handles = {
    session: stream.session, records: stream.session.records, row: input.rows[0], rows: input.rows,
    graph: input.graph, visible: input.visible, pages: input.section.pages, knowledge: projection.knowledge,
    node: projection.knowledge.nodes[0], ids: projection.publicIds, projection, before,
  }
  if (api.sectionProofIndex) handles.proof = api.sectionProofIndex(input.graph, projection, input.rows)
  const refs = Object.entries(handles).map(([name, object]) => [name, new WeakRef(object)])
  return { refs, result }
}

async function lifetime() {
  assert.equal(typeof global.gc, 'function', 'use node --expose-gc')
  const samples = [old, candidate].map(releasedInputs)
  for (let i = 0; i < 3; i++) {
    await new Promise(resolve => setImmediate(resolve))
    global.gc()
  }
  const remaining = samples.map(({ refs }) => refs.filter(([, ref]) => ref.deref()).map(([name]) => name))
  assert.deepEqual(samples[0].result, samples[1].result)
  console.log('weak inputs', samples.map(s => s.refs.length), 'still live', remaining)
  assert.deepEqual(remaining, [[], []])
}

console.log(process.version, process.platform, process.arch, 'milliseconds, [baseline, candidate]')
if (process.argv[3] === '--lifetime') await lifetime()
else {
  observer.observe({ entryTypes: ['gc'] })
  if (process.argv[3] === '--atlas') await isolate()
  else for (const kind of ['meeting', 'topics', 'route', 'grounded']) await compare(kind)
  observer.disconnect()
}
