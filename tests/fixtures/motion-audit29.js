// Offline only. Test labels are never passed to the selectors. Recompute from
// scratch after each final, just as a re-projection from public text would do.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { isDeepStrictEqual as same } from 'node:util'
import { createCanvas } from '@napi-rs/canvas'
import { plainVerse } from '../../src/motion/spread.js'
import { paintPerformance, W, H } from '../../src/motion/painting.js'
import { fieldIllustrations } from '../../src/fieldIllustrations.js'
import { illustrationLexicon } from '../../src/illustrationLexicon.js'
import { motionPoint } from '../../src/motionScore.js'
import { layoutField } from '../../src/fieldLayout.js'
import { voiceBeats, voiceLines, voiceMotionChange } from '../../src/fieldVoice.js'
import { illustrateRows, livingDetail } from '../../src/motion/album.js'
import { directSpeech } from '../../src/motion/director.js'
import { stagePerformances, previewIntent } from '../../src/motion/score.js'
import { cadence, accentByVoice } from '../../src/motion/cadence.js'
import { partPose, projectedSubject, subjectView } from '../../src/motion/partScore.js'
import { printScene } from '../../src/motion/print.js'
import { createShadow } from '../../src/engine/adapters.js'
import { recordedExcerpt } from '../../src/engine/recordedExcerpt.js'
import { streamProjector } from '../../scripts/motion/live/projector.js'
import { contexts, runs } from './motion-context29.js'
import { fixed, responses, stories, transforms } from './motion-actions29.js'

const sha = (value) => createHash('sha256').update(value).digest('hex')
const hash = (value) => sha(JSON.stringify(value)).slice(0, 16)
const key = (i) => 'n' + i
const rows = (lines) => lines.map((text, i) => ({ id: key(i), text, role: 'claim' }))
const values = (shot) => shot?.items?.map((item) => item.value)
const direct = (lines) => directSpeech(rows(lines))
const pick = (items, originals = items, proposals) => {
  const shots = []
  illustrateRows(items, originals, shots, new Map(), proposals)
  return shots
}
export function frozen() {
  for (const [name, digest] of [
    ['context', 'bbccc8a4a0432b89a0d446cdce0c7a644f642d5c3e42b4af5cd3c113f5fd9b9d'],
    ['actions', 'eab308f18ed493dd22d3793d0911f07d22b3ecf4c680a9862803217bbcb54b96'],
  ])
    assert.equal(sha(readFileSync(new URL('./motion-' + name + '29.js', import.meta.url))), digest)
  assert.equal(Object.keys(contexts).length, 6)
  const labels = Object.values(contexts).flat()
  assert.equal(new Set(labels.map(([, s]) => s)).size, 120)
  for (const block of Object.values(contexts)) {
    assert.equal(block.length, 20)
    assert.equal(block.filter(([x]) => x.startsWith('@')).length, 4)
    assert.equal(block.filter(([x]) => x === '-').length, 6)
  }
  assert.equal(Object.keys(transforms).length, 10)
  for (const cases of Object.values(transforms)) assert.equal(cases.length, 5)
}

function project(items, cues) {
  const graph = {
    engineVersion: 2,
    theme: 'ink',
    sceneMode: 'talk',
    narrated: true,
    activeId: items.at(-1).id,
    branches: [{ id: 'b', label: '片段 1', groups: [{ id: 'g', label: '', items }] }],
  }
  stagePerformances(
    graph,
    items.map((p) => p.id),
    cues,
  )
  return graph
}
function subject(graph) {
  const nodes = graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items))
  return nodes.find((n) => n.id === graph.activeId)?.performance
}
const concrete = (s) => (s?.picture === 'verse' ? '' : s?.picture || '')
function staticIcon(label, detail) {
  const icon = fieldIllustrations([{ id: 'n', kind: 'note', label, detail, w: 560, panel: true }]).get('n')
  return icon?.kind || icon?.landscape || ''
}
export function dictionary() {
  return illustrationLexicon.flatMap(({ kind, words }) => words.filter((word) => staticIcon(word) !== kind))
}

function observe([expected, detail, text = detail], code) {
  const event = { text: detail, serial: 1, final: false }
  const item = { id: key(0), role: 'claim', text, detail }
  const album = pick([item], [{ text: detail }])[0]
  if (album) assert.ok(text.includes(album.word))
  const graph = project([item])
  const field = layoutField(graph, { simpleMotion: false })
  const full = field.byId.get(field.activeId)?.performance
  const world = layoutField(graph, { simpleMotion: true })
  const card = world.byId.get(world.activeId)
  const compact = card.performance
  // At the score boundary a second selector can fill an apparently empty
  // caption with a static icon. It is not the same as a motion picture id.
  const score =
    !compact &&
    !card.annotation &&
    !card.artSlot &&
    !world.bridge &&
    !world.stories?.has(card.id) &&
    motionPoint(card, world.byId.get(card.inside) || world.byId.get(card.owner))
  const secondary = !compact && fieldIllustrations([score?.node || card]).get(card.id)
  return {
    code,
    expected,
    album: concrete(album),
    live: concrete(livingDetail(event, { ...event })),
    full: concrete(full),
    compact: concrete(compact),
    static: staticIcon(text, detail),
    secondary: secondary?.kind || secondary?.landscape || '',
    verse: full?.picture === 'verse' && !plainVerse(full) ? full.variant : '',
    action: full && full.kind !== 'spread' ? full.kind : '',
  }
}
export function pictures() {
  const results = Object.values(contexts).map((block, topic) =>
    block.map((entry, i) => observe(entry, 'ABCDEF'[topic] + String(i + 1).padStart(2, '0'))),
  )
  const metrics = (list, channel) => {
    const out = { correct: 0, shown: 0, miss: 0, wrong: 0, blankInsert: 0, linkInsert: 0, errors: [] }
    for (const row of list) {
      const got = row[channel]
      const relation = row.expected.startsWith('@'),
        blank = row.expected === '-'
      if (got) out.shown++
      if (blank || relation) {
        if (!got) continue
        if (relation) out.linkInsert++
        else out.blankInsert++
      } else if (got && row.expected.split('|').includes(got)) {
        out.correct++
        continue
      } else if (!got) out.miss++
      else out.wrong++
      out.errors.push(row.code + '=' + (got || '∅'))
    }
    return out
  }
  const all = results.flat()
  const failures = (c) => all.filter((x) => x[c] && /^[-@]/u.test(x.expected)).map((x) => x.code + '=' + x[c])
  return {
    topics: results.map((block) => metrics(block, 'album')),
    album: metrics(all, 'album'),
    live: metrics(all, 'live'),
    full: metrics(all, 'full'),
    compact: metrics(all, 'compact'),
    wrongAction: failures('action'),
    staticNegatives: failures('static'),
    compactFallback: failures('secondary'),
    ornamental: failures('verse'),
    staticPositiveCount: all.filter((x) => x.static && !/^[-@]/u.test(x.expected)).length,
    hash: hash(results),
  }
}

export function consecutive() {
  const errors = []
  let last,
    repeated = 0,
    blank = 0,
    shown = 0
  for (const [index, run] of runs.entries()) {
    const shots = pick(rows(run.map(([s]) => s)))
    last = ''
    for (const [i, [, goal]] of run.entries()) {
      const got = concrete(shots.find((s) => s.id === key(i)))
      if (got) shown++
      if (got && got === last) repeated++
      if (!goal && !got) blank++
      if (goal !== got) errors.push([index + 1, i + 1, got])
      last = got
    }
  }
  return { shown, repeated, blank, errors }
}

function assess(kind, script, read) {
  const results = { expected: 0, shown: 0, correct: 0, falseMoves: 0, missing: 0, wrong: 0, errors: [] }
  for (const [i, [, owner, action, want, extra = {}]] of script.entries()) {
    const got = read(i)
    if (got) results.shown++
    if (owner === '-') {
      if (!got) continue
      results.falseMoves++
    } else {
      results.expected++
      if (
        got?.owner === key(owner) &&
        got.kind === kind &&
        got.action === action &&
        same(values(got), want) &&
        Object.entries(extra).every(([k, v]) => (k === 'role' ? got.items.at(-1)?.role : got[k]) === v)
      ) {
        results.correct++
        continue
      }
      if (got) results.wrong++
      else results.missing++
    }
    results.errors.push([i + 1, got ? [got.owner, got.kind, got.action, ...values(got)] : '∅'])
  }
  return results
}
export function sequences() {
  const byKind = {}
  for (const [kind, script] of Object.entries(stories)) {
    const items = rows(script.map(([s]) => s))
    const shots = directSpeech(items)
    const projections = items.map((p, i) => {
      const part = items.slice(0, i + 1)
      assert.deepEqual(
        directSpeech(part),
        shots.filter((s) => part.some((x) => x.id === s.id)),
      )
      const graph = project(part)
      const active = subject(graph)
      return active?.id === p.id && (active.kind !== 'spread' || concrete(active)) ? active : undefined
    })
    byKind[kind] = {
      direct: assess(kind, script, (i) => shots.find((s) => s.id === key(i))),
      stage: assess(kind, script, (i) => projections[i]),
    }
  }
  return byKind
}

// Render-independent keyframes; the same physical corner, face, attachment and
// disclosure calculations as the canvas. No native window or GPU is sampled.
export function keyframes() {
  const { actors, clock, seed, viewport, actor } = fixed
  return {
    seed,
    viewport,
    actor,
    sequence: actors.map((shot) => {
      const frames = clock.map((t) => {
        const pose = partPose(shot, { age: t / 1000 })
        const geometry =
          shot.kind === 'print' &&
          printScene({
            ...pose,
            layers: pose.rows.map((r) => r.item.value),
          }).pieces
        return { t, pose, geometry }
      })
      const still = partPose(shot, { age: 0.21, still: true })
      assert.deepEqual(still.rows, frames.at(-1).pose.rows)
      assert.equal(still.flip, frames.at(-1).pose.flip)
      assert.equal(still.split, frames.at(-1).pose.split)
      return { id: shot.id, owner: shot.owner, action: shot.action, frames, still }
    }),
  }
}

// Small in-memory sample of the actual painter. No PNGs, snapshots or
// baseline pixels on disk. A different host font may give a different digest.
export function rasterReplay() {
  const { actor, viewport, actors, clock } = fixed
  assert.deepEqual(actor, [W, H])
  const x = (viewport[0] - W) / 2,
    y = (viewport[1] - H) / 2
  const ctx = createCanvas(...viewport).getContext('2d')
  ctx.translate(x, y)
  const draw = (shot, t, still = false) => {
    const age = t / 1000
    paintPerformance(ctx, shot, { landscape: true, age: still ? 8 : age, time: still ? 0 : age, still })
    const pixels = ctx.getImageData(x, y, W, H).data
    return sha(pixels).slice(0, 16)
  }
  return repeat(() => {
    const turn = [clock[0], clock[4], clock.at(-1)].map((t) => draw(actors[3], t))
    assert.equal(new Set(turn).size, 3)
    const still = actors.map((shot) => draw(shot, 0, true))
    assert.equal(new Set(still).size, actors.length)
    return { turn, still }
  })
}

export function interruptions() {
  const card = fixed.actors[2]
  const manual = projectedSubject(card, subjectView(card, { partSide: 1, partIndex: 0 }))
  assert.equal(partPose(manual, { age: 0.1 }).flip, 1)
  assert.equal(manual.separated, false)
  assert.equal(projectedSubject(fixed.actors[3], subjectView(card, { partSide: 0 })), fixed.actors[3])
  const front = printScene({ split: 1, layers: ['底纹', '图案', '文字'] })
  const back = printScene({ split: 1, flip: 1, layers: ['底纹', '图案', '文字'] })
  assert.deepEqual(
    front.pieces.map((p) => p.id),
    [0, 1, 2],
  )
  assert.deepEqual(
    back.pieces.map((p) => p.id),
    [2, 1, 0],
  )
  assert.ok(front.pieces.every((p) => p.face === 'front'))
  assert.ok(back.pieces.every((p) => p.face === 'back'))
  const edge = printScene({ flip: 0.5 - 0.21 / Math.PI, thickness: 7 }).pieces[0]
  assert.equal(edge.face, 'edge')
  assert.notDeepEqual(edge.edges[0], edge.edges[1])
}

function pulse(end, strong) {
  const c = cadence()
  c.packet(0, 0, true)
  for (let i = 1; i <= 5; i++) c.level(strong && i === 5 ? 0.92 : 0.25, (end * i) / 6)
  return c.packet(end, 2)
}
function newAccent(first, tail, loud) {
  const beat = pulse(360, loud)
  const text = first + tail
  const change = voiceMotionChange({ text: first, serial: 1 }, { text, serial: 1 })
  const words = accentByVoice(voiceLines(text, 24, 2, change), change, beat.stress, beat.sampled)
  return voiceBeats(words, change, false)
    .flat()
    .filter((p) => p.motion === 'word')
    .map((p) => p.glyph)
    .join('')
}
function pair(type, args) {
  const [a, b, c, d, e, f] = args
  const closes = (list, kind, act, owner = 0) => {
    const shot = direct(list).at(-1)
    return (
      shot?.id === key(list.length - 1) &&
      shot.owner === key(owner) &&
      shot.kind === kind &&
      shot.action === act
    )
  }
  switch (type) {
    case '同义':
      return [a, b].every((text) => closes([text], c, 'introduce'))
    case '数目':
      return [a, b].every((ns) =>
        same(
          values(direct(['看这张小票', ...ns.map((n, i) => '第' + (i + 1) + '笔' + n + '元')]).at(-1)),
          ns,
        ),
      )
    case '顺序':
      return [
        [a, b],
        [b, a],
      ].every((parts) =>
        same(
          values(direct(['这是海报', ...parts.map((name, i) => '第' + (i + 1) + '层' + name)]).at(-1)),
          parts,
        ),
      )
    case '重音':
      return newAccent(a, b, false) === '' && newAccent(a, b, true) === b
    case '快慢': {
      const timed = (gap) => rows([a, b]).map((row, i) => ({ ...row, time: gap * i }))
      return (
        pulse(145, false).pace < pulse(535, false).pace &&
        closes([a, b], c, d) &&
        same(directSpeech(timed(145)), directSpeech(timed(535)))
      )
    }
    case '否定':
      return closes([a], c, 'introduce') && !direct([b]).length
    case '改口':
      return (
        same(values(direct([a, b]).at(-1)), [d]) &&
        closes([a, b, c], direct([a])[0]?.kind, 'revise') &&
        same(values(direct([a, b, c]).at(-1)), [e])
      )
    case '插话': {
      const opening = f ? [a, f] : [a]
      const interrupted = direct([...opening, b, c])
      return (
        closes([...opening, c], d, e) &&
        closes([...opening, b, c], d, e) &&
        !interrupted.some((s) => s.id === key(opening.length)) &&
        same(values(direct([...opening, c]).at(-1)), values(interrupted.at(-1)))
      )
    }
    case '同名':
    case '回指': {
      const openings = ['看第一张' + a, '这是另一张' + a]
      const kind = /票|收据|账单/u.test(a) ? 'receipt' : 'print'
      if (!closes(openings, kind, 'introduce', 1)) return false
      const first = closes([...openings, '回到第一张' + a], kind, 'return', 0)
      return (
        first &&
        (type === '同名'
          ? direct([...openings, '回到刚才那张' + a]).length === 2
          : closes([...openings, '回到第二张' + a], kind, 'return', 1))
      )
    }
  }
}
export function variations() {
  return Object.fromEntries(
    Object.entries(transforms).map(([type, group]) => [
      type,
      group.flatMap((args, i) => (pair(type, Array.isArray(args) ? args : [args]) ? [] : [i + 1])),
    ]),
  )
}

// Only caption packets enter the preview. Only finals enter the existing offline
// excerpt projector. Keep raw selector drift separate from upstream omissions.
export function transcript() {
  return Object.values(stories).map((script) => {
    const stream = streamProjector('whisper')
    const feed = []
    const observed = new Map()
    let actor
    return script.map(([text], i) => {
      const first = text.slice(0, Math.ceil(text.length * 0.7))
      const at = i * 1700
      const prior = { text: first, serial: i, final: false }
      const next = { text, serial: i, final: false }
      const change = voiceMotionChange(prior, next)
      const heard = pulse(310, i % 3 === 0)
      const words = accentByVoice(voiceLines(text, 20, 2, change), change, heard.stress, heard.sampled)
      const painted = voiceBeats(words, change, false)
        .flat()
        .filter((p) => p.motion === 'word' || p.motion === 'amount' || p.motion === 'revision')
        .map((p) => p.glyph)
        .join('')
      const prev = livingDetail(prior, next, null, Infinity, actor)
      const intent = previewIntent(actor?.kind, first, text, actor?.phrase)
      for (const [time, partial] of [
        [at + 180, first],
        [at + 490, text],
      ])
        assert.equal(stream.advance({ id: key(i), time, partial, replace: true }), undefined)
      const { graph } = stream.advance({
        id: key(i),
        time: at + 890,
        at: at / 1000,
        to: (at + 840) / 1000,
        final: text,
      })
      const current = subject(graph)
      // A corrected node can keep its id. Ignore an already presented shot
      // only if the full active performance is unchanged.
      const live = current && !same(observed.get(current.id), current) ? current : null
      for (const branch of graph.branches)
        for (const group of branch.groups)
          for (const item of group.items)
            if (item.performance) observed.set(item.performance.id, item.performance)
      actor = current
      feed.push(text)
      const selected = direct(feed).find((s) => s.id === key(i))
      return {
        time: at + 890,
        prev,
        intent,
        painted,
        accent: words.accent?.word,
        selected,
        live,
        active: graph.activeId,
      }
    })
  })
}
// Diagnostic only. Mirror the excerpt decision for the synthetic story;
// do not feed a rejected edit or the transcript back to the renderer.
export function excerptHolds(script = stories.receipt) {
  const stream = streamProjector('whisper')
  let now = 0
  const shadow = createShadow(stream.session().id, () => now)
  return script.flatMap(([text], i) => {
    const prior = stream.session()
    const at = i * 1700
    now = at + 890
    const begin = at / 1000,
      end = (at + 840) / 1000
    stream.advance({ id: key(i), time: now, at: begin, to: end, final: text })
    const { records } = stream.session()
    const topics = prior.outline.map((b) => ({ id: b.topicId, label: b.label }))
    shadow.sync(records, topics, { begin, end })
    const decision = recordedExcerpt(prior, records[i], i, shadow.rows)
    return decision.reason ? [[i + 1, decision.reason, same(decision.outline, prior.outline)]] : []
  })
}

export function proposals() {
  return responses.map(([text, word, picture]) => {
    const items = rows([text])
    const cues = new Map([[key(0), { word, picture }]])
    const shot = subject(project(items, cues))
    return [concrete(shot), shot?.word, shot?.owner, shot?.action]
  })
}
export function repeat(fn, first = fn()) {
  const results = [first, fn(), fn()]
  assert.deepEqual(results[1], results[0])
  assert.deepEqual(results[2], results[0])
  return results.map(hash)
}
function publicSequence(script, kind, stream) {
  const ids = new Map()
  const turns = assess(kind, script, (i) => {
    const shot = stream[i].live
    if (!shot || shot.picture === 'verse') return
    if (shot.id === shot.owner && shot.action === 'introduce') ids.set(shot.owner, key(i))
    return { ...shot, owner: ids.get(shot.owner) }
  })
  const temporary = stream.flatMap(({ prev, intent }, i) =>
    intent || prev ? [[i + 1, intent || prev.picture]] : [],
  )
  const falsePreviews = temporary.filter(([n]) => script[n - 1][1] === '-')
  const wrongLabels = stream.flatMap(({ live }, i) => {
    const action = live?.picture === 'verse' ? undefined : live?.action
    return action === script[i][2] ? [] : [i + 1]
  })
  const emphasis = stream.flatMap(({ accent, painted }, i) => (accent ? [[i + 1, accent, painted]] : []))
  return { turns, wrongLabels, temporary, falsePreviews, emphasis }
}

export function report() {
  frozen()
  interruptions()
  const map = pictures()
  const stream = transcript()
  const sim = proposals()
  const verified = {
    frames: repeat(keyframes),
    raster: rasterReplay(),
    speech: repeat(transcript, stream),
    replies: repeat(proposals, sim),
  }
  const upstream = Object.fromEntries(
    Object.entries(stories).map(([kind, script], i) => [kind, publicSequence(script, kind, stream[i])]),
  )
  return {
    map,
    vocabularyErrors: dictionary(),
    runs: consecutive(),
    stories: sequences(),
    variants: variations(),
    proposals: sim.map(([got], i) => [got, responses[i][3]]),
    verified,
    upstream,
  }
}
