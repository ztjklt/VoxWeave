import { literalTurn } from '../../src/topicFlow.js'
import { appendExcerpt } from '../../src/corrections.js'
import { speakerSession } from '../../src/listen.js'
import { createHash } from 'node:crypto'
export const digest = (text) => createHash('sha256').update(text).digest('hex').slice(0, 24)
// Only run after the isolated session has been stopped. Keep the same
// speaker names as Studio, not raw numeric clusters from the ASR socket.
export function extractAfterStop(observedFinals) {
  const speakers = speakerSession([])
  const s = { writer: 'excerpt', speech: 'whisper-speakers', records: [], outline: [], sources: {} }
  const result = observedFinals.map(({ ms, text, speaker, speakerReview }, i) => {
    const voice = speakers.identify(speaker, speakerReview)
    const record = {
      text,
      recorded: true,
      speaker: voice.speaker,
      speakerReview: voice.review,
    }
    const turn = literalTurn(s, record, i) || appendExcerpt(s.outline, s.sources, record, i)
    const point =
      turn.active === -1 ? null : turn.outline[turn.active ?? turn.outline.length - 1]?.points.at(-1)
    s.records.push(record)
    s.outline = turn.outline
    s.sources = turn.sources
    return { ms, digest: digest(text), excerptCandidate: point }
  })
  return result
}
