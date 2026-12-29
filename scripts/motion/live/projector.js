// Keep the live trial and the retrospective checks on the same one-way path.
import { recordedExcerpt } from '../../../src/engine/recordedExcerpt.js'
import { stageView } from '../../../src/editorial.js'
import { createShadow } from '../../../src/engine/adapters.js'
import { projectStage } from '../../../src/engine/project.js'
import { clockLabel, speakerSession } from '../../../src/listen.js'
import { identifyTopics } from '../../../src/topicFlow.js'

export function streamProjector(provider, reactions = true) {
  let live = {
    id: 'motion-replay',
    title: '现场记录',
    subtitle: '',
    speech: provider,
    writer: 'excerpt',
    sceneMode: 'auto',
    theme: 'ink',
    page: 0,
    artLimit: 0,
    photos: {},
    records: [],
    outline: [],
    sources: {},
  }

  let now = 0,
    previous
  const shadow = createShadow(live.id, () => now)
  const speakers = speakerSession([])
  function advance(event) {
    if (!Number.isFinite(event.time) || event.time < now) throw Error('听写事件时钟异常')
    now = event.time
    if (!event.final || event.partial || event.replayed || event.captionCheck || event.review) return
    const { speaker, review } = speakers.identify(event.speaker, event.speakerReview)
    const record = {
      text: event.final,
      speaker,
      recorded: true,
      at: clockLabel(event.at),
      ...(event.to != null && { to: clockLabel(event.to) }),
      ...(review && { speakerReview: review }),
      ...(event.private && { private: true }),
      ...(event.withdrawn && { withdrawn: true }),
      ...(event.draft && { draft: true }),
    }
    const records = [...live.records, record]
    const index = records.length - 1
    const topics = live.outline.map((b) => ({ id: b.topicId, label: b.label }))
    shadow.sync(records, topics, { begin: event.at, end: event.to })
    const next = recordedExcerpt(live, record, index, shadow.rows)
    live = {
      ...live, records, outline: identifyTopics(next.outline, live.outline), sources: next.sources,
      ...(next.spokenEdits && { spokenEdits: next.spokenEdits }),
    }
    previous = projectStage(
      stageView(live, true, undefined, reactions),
      shadow,
      { playable: () => false },
      previous,
    )

    return { time: now, graph: previous.graph }
  }
  return {
    session: () => live,
    advance,
    opening: () =>
      projectStage(stageView(live, true, undefined, reactions), shadow, { playable: () => false }).graph,
  }
}
