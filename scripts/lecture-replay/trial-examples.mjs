// Optional local trial only. The website, ordinary desktop build, public/
// tree and packaged desktop service never need a lecture archive or model.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { readFileSync, writeFileSync } from 'node:fs'
import { publicRevision, withLectureTerms } from './terms.mjs'

const digest = (value) => createHash('sha256').update(value).digest('hex')
const clips = [
  { kind: 'loss', from: 374, until: 409.6, duration: 36.3 },
  { kind: 'promise', from: 484, until: 502.48, duration: 20.2 },
]

function snapshot({ activeId, branches, revision }) {
  const b = branches.find((b) => b.label === '滨海湿地案例')
  assert.ok(b)
  // Keep only the selected public branch. No sources, provider IDs, links,
  // speaker records, notes, images, access tokens or other topics.
  const groups = b.groups.map(({ id, label, items }) => ({
    id,
    label,
    items: items.map(({ id, text, role, cue }) => ({ id, text, role, cue })),
  }))
  assert.ok(groups.some((g) => g.items.some((p) => p.id === activeId)))
  return {
    title: b.label,
    activeId,
    revision,
    engineVersion: 2,
    theme: 'ink',
    sceneMode: 'auto',
    branches: [
      {
        id: b.id,
        label: b.label,
        collection: true,
        arc: true,
        core: true,
        role: 'navigation',
        category: 'case',
        groups,
      },
    ],
    links: [],
    connections: [],
    weights: {},
    aliases: {},
  }
}

export function trialClips() {
  const stream = readFileSync('output/观众探索验证/证据与多核心原声/原声/events.ndjson')
  const timeline = readFileSync('output/场景迭代/复算/timeline.json')
  assert.equal(digest(stream), '5ba75c19514562013ce0a64a1409aacf2666b23161715874adbf0bd0302450a7')
  assert.equal(digest(timeline), '1c7fd2909fd72be556a45a2489aab9957bf9a63a731b2fb4da368700c1a2c021')
  const events = stream.toString().trim().split('\n').map(JSON.parse).map(withLectureTerms)
  const frames = JSON.parse(timeline).map(publicRevision)
  return clips.map(({ kind, from, until, duration }) => {
    const turns = events
      .filter(({ event: e }) => e.final && e.to > from && e.at < until)
      .map(({ event: e }) => e.id)
    const end = (from + duration) * 1000
    const timeline = events.flatMap(({ event: e, at }) => {
      const id = turns.indexOf(e.id)
      if (id < 0 || at < from * 1000 || at >= end || (!e.final && !e.partial)) return []
      const item = e.final
        ? { id, final: e.final, ...(e.heard && { heard: e.heard }) }
        : { id, partial: e.partial, replace: true }
      return [{ at: at - from * 1000, item }]
    })
    const maps = [{ at: 0, graph: snapshot(frames.findLast((f) => f.at <= from * 1000).graph) }]
    for (const f of frames) {
      if (f.at <= from * 1000 || f.at >= end || f.graph.activeId === maps.at(-1).graph.activeId) continue
      maps.push({ at: f.at - from * 1000, graph: snapshot(f.graph) })
    }
    // The published replanting card arrived after this excerpt's audio
    // ended. Retain its actual delay without including the next utterance.
    if (kind === 'promise') {
      const decision = frames.find((f) => f.at >= end && f.graph.activeId !== maps.at(-1).graph.activeId)
      assert.equal(decision.at, 508261)
      maps.push({ at: decision.at - from * 1000, graph: snapshot(decision.graph) })
    }
    // The initial one-letter hypothesis is intentionally suppressed by
    // the caption channel. Keep it in the input so this remains testable.
    assert.equal(timeline.length, kind === 'loss' ? 53 : 26)
    return { kind, duration: Math.round(duration * 1000), timeline, maps }
  })
}

export function embedTrialClips(site) {
  const source = 'output/场景迭代/受损终审/source.mp3'
  assert.equal(
    digest(readFileSync(source)),
    '3d1a3f5384243fc527277e1f94acea0f0ffab0340c2f8b7408345ae09c543df3',
  )
  const metadata = trialClips()
  for (const { kind, from, until, duration } of clips) {
    const seconds = until - from
    const audio = execFileSync('ffmpeg', [
      '-nostdin',
      '-v',
      'error',
      '-i',
      source,
      '-map_metadata',
      '-1',
      '-vn',
      '-af',
      'atrim=start=' +
        from +
        ':end=' +
        until +
        ',asetpts=PTS-STARTPTS,afade=t=out:st=' +
        (seconds - 0.045) +
        ':d=0.045,apad,atrim=duration=' +
        duration,
      '-ac',
      '2',
      '-ar',
      '44100',
      '-codec:a',
      'libmp3lame',
      '-b:a',
      '160k',
      '-n',
      join(site, 'art', 'local-' + kind + '.mp3'),
    ])
    assert.equal(audio.length, 0)
  }
  const path = join(site, 'index.html')
  const html = readFileSync(path, 'utf8')
  assert.equal(html.split('</body>').length, 2)
  const data = JSON.stringify(metadata).replaceAll('<', '\\u003c')
  writeFileSync(
    path,
    html.replace(
      '</body>',
      () => '<script id="local-rehearsals" type="application/json">' + data + '</script></body>',
    ),
  )
  console.log('已加入本机试用片段 · 原声节选和历史听写 · 36.3 秒、20.2 秒')
}
