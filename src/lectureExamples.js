// These are read-only excerpts from a local trial, outside user documents.
// The signed trial supplies only the two public sequences it can play.
const descriptions = {
  loss: {
    label: '原声 · 湿地受损',
    clock: '06:14',
    name: '00:36',
    audio: '/art/local-loss.mp3',
    chapters: [
      [0, '原貌'],
      [5000, '河涌'],
      [19000, '推平'],
      [24400, '填河'],
      [27800, '砍树'],
    ],
  },
  promise: {
    label: '原声 · 保留与补种',
    clock: '08:04',
    name: '00:20',
    audio: '/art/local-promise.mp3',
    chapters: [
      [0, '来电'],
      [4200, '承诺'],
      [7000, '河涌'],
      [10000, '红树'],
      [15000, '补种'],
    ],
  },
}

export function lectureExample(data) {
  return narratedTimeline(data, descriptions[data.kind])
}

// The local replay packager supplies a closed, build-time example. The
// desktop loader below remains limited to its own signed descriptions.
export function narratedTimeline({ kind, timeline, maps, duration }, info) {
  const transcript = timeline.filter((c) => c.item.final)
  const graphAt = (t, reactions = true) => {
    const frame = maps.findLast((m) => m.at <= t)
    return !reactions && frame?.withoutReactions ? frame.withoutReactions : frame?.graph
  }
  const events = timeline.map((c) => (c.item.final ? { ...c, step: c.at } : c))
  const published = new Set(transcript.map(({ at }) => at))
  for (const { at } of maps) if (at && at < duration && !published.has(at)) events.push({ at, step: at })
  const lines = info.chapters.map(([at, title], i) => [
    at,
    (info.chapters[i + 1]?.[0] ?? duration) - at,
    title,
  ])
  const last = maps.at(-1).at
  return {
    ...info,
    kind,
    lines,
    original: true,
    duration,
    overview: duration,
    graphAt,
    description: info.description ?? '李文洁 · 原声 ' + info.clock + ' · 历史听写',
    timeline: events.sort((a, b) => a.at - b.at),
    after: last > duration ? last : undefined,
    build(t) {
      return {
        title: info.label,
        subtitle: info.subtitle ?? '一座城市的发展方向，谁说了算？',
        theme: 'ink',
        speech: 'local',
        writer: 'excerpt',
        saving: false,
        showcase: true,
        voiceDemo: kind,
        ...(info.motionSession && {motionSession:true}),
        topicStep: t,
        overview: true,
        records: transcript
          .filter((c) => c.at <= t)
          .map(({ item }) => ({
            text: item.final,
            ...(item.heard && { heard: item.heard }),
            ...(item.speakerReview && { speakerReview: item.speakerReview, recorded: true }),
          })),
        outline: [],
        sources: {},
      }
    },
  }
}

function localExamples() {
  if (!globalThis.window?.zhiyu?.desktop) return []
  const data = document.getElementById('local-rehearsals')?.textContent
  if (!data) return []
  return JSON.parse(data).map(lectureExample)
}
export const lectureExamples = new Map(localExamples().map((sample) => [sample.kind, sample]))
