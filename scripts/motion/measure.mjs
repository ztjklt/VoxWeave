// Offline projection of the two local, paced *audio-only* runs recorded by
// listen.mjs. Timing here ends with receipt of a final, not with screen paint.
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { streamProjector } from './live/projector.js'

const directory = new URL('../../output/motion/', import.meta.url)

// Mirror Studio.enqueue for a new local microphone session, original excerpts
// and no imported speaker material. A draft may not become a permanent point.
export function measure({ provider, hints, events }, reactions = true) {
  if (hints !== '' || !['whisper', 'whisper-speakers'].includes(provider))
    throw Error('仅复算无提示的本机听写')
  const stream = streamProjector(provider, reactions)
  return events.map(stream.advance).filter(Boolean)
}

function summarize(input) {
  const timeline = []
  for (const { time, graph } of measure(input)) {
    const items = graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items))
    const shot = items.find((p) => p.id === graph.activeId)?.performance
    timeline.push({
      finalMs: time,
      activeId: graph.activeId,
      owner: shot?.owner ?? null,
      ...(shot && {
        point: shot.id,
        kind: shot.kind,
        action: shot.action,
        itemCount: shot.items.length,
        ...(shot.kind === 'receipt' && { main: shot.main, values: shot.items.map((part) => part.value) }),
      }),
    })
  }
  return {
    provider: input.provider,
    packets: input.received,
    partials: input.events.filter((e) => e.partial).length,
    finals: timeline.length,
    ended: input.events.at(-1)?.end === true,
    timeline,
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [first, second] = ['mic.json', 'mic2.json'].map((file) =>
    JSON.parse(readFileSync(new URL(file, directory), 'utf8')),
  )
  const mic = summarize(first)
  const mic2 = summarize(second)
  if (!mic.ended || !mic2.ended) throw Error('请等两次听写都正常结束再比较')
  const comparable = ({ finalMs, ...shot }) => shot
  const finals = (session) => session.events.filter((e) => e.final).map((e) => e.final)
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  const sameFinalText = same(finals(first), finals(second))
  const sameActions = same(mic.timeline.map(comparable), mic2.timeline.map(comparable))
  // Only pair clocks when both the transcript and the projected sequence agree.
  const timing = {}
  if (sameFinalText && sameActions && mic.finals) {
    timing.deltaMs = mic2.timeline.map((entry, i) => entry.finalMs - mic.timeline[i].finalMs)
    timing.maxAbsoluteMs = Math.max(...timing.deltaMs.map(Math.abs))
  }
  const comparison = { sameFinalText, sameActions, ...timing }
  const report = {
    scope:
      '逐次本机定稿经原文摘录与公开图复算。时间为收音开始至定稿到达的毫秒数，差值为第二次减第一次。未测播放器、镜头与成帧。',
    mic,
    mic2,
    comparison,
  }
  writeFileSync(new URL('measured.json', directory), JSON.stringify(report, null, 2) + '\n', { mode: 0o600 })
  console.log(comparison)
}
