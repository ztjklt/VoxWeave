import { presentationCue } from './presentation.js'
import { hiddenSpeech } from './speechRelations.js'

// Construct once per edited document, not per partial transcript. Titles and
// verbatim names are match keys, never additions to the ASR hints or canvas.
const fold = (s) => s.normalize('NFKC').toLowerCase().trim()
const leadIn =
  /^(?:(?:今天|今晚|我们|主要|一起|现在|先|要|想|本次|本节|是|介绍|说说|聊聊|看看|分享|讨论|讲讲|讲|关于|第[一二三四五六七八九十0-9]+[节章段部分]*)[，、：: ]*)+/u
export function speakerCueIndex(doc) {
  const names = (doc?.terms || []).filter(
    (t) =>
      t.name.trim().length >= 2 &&
      (t.selected ||
        ['外文名', '名称', '原文标注', '缩写'].includes(t.kind) ||
        (t.kind === '常用词' && t.name.length >= 3)),
  )
  const keys = names.map((term) => ({ ...term, key: fold(term.name) }))
  return (doc?.sections || []).flatMap((section, i) => {
    if (
      section.private ||
      !section.text.trim() ||
      hiddenSpeech(section.title) ||
      hiddenSpeech(section.text) ||
      (section.ocrConfidence !== undefined && section.ocrConfidence < 80)
    )
      return []
    const body = fold(section.title + '\n' + section.text)
    const topic = section.title.replace(leadIn, '').split(/[，。；！：？、,]/u)[0]
    const keywords = topic.length >= 4 && topic !== section.title ? [topic] : []
    // Match against every occurrence, not just a term's first sectionId.
    // Duplicate names then stay ambiguous in presentationCue.
    for (const term of keys) {
      if (!body.includes(term.key)) continue
      keywords.push(term.name)
      if (term.selected) keywords.push(term.aliases, term.reading)
    }
    return [{ title: section.title, keywords: keywords.join(','), section, number: i + 1 }]
  })
}

// A retraction, a new topic or an ambiguous final clears the hint. Don't
// search backwards for something to display when the newest row is unsafe.
export function localSpeakerCue(index, row, previous) {
  if (
    !index.length ||
    !row ||
    row.private ||
    row.withdrawn ||
    row.speakerReview ||
    row.draft ||
    row.repair ||
    row.review ||
    row.captionCheck ||
    row.provisional ||
    row.partial ||
    row.final === false ||
    row.kind === 'withdraw' ||
    hiddenSpeech(row.text) ||
    row.text.length > 800 ||
    /撤销|改口|先不|稍后|之后再|预告|下面将|等会|不对外|不要记录|私密|[？?]/u.test(row.text) ||
    /(?:先别|暂不|稍后|不要|不讲|别讲|跳过|等会)(?:再|看|介绍|提|讲|展示)*[，,\s]*$/u.test(
      previous?.text || '',
    )
  )
    return null
  const hit = presentationCue(row.text, index)
  if (!hit) return null
  const { section, number } = hit
  const body = section.text.replace(/^#+\s*/u, '').trim()
  const text = body.startsWith(section.title)
    ? body.slice(section.title.length).replace(/^[。！？\s]+/u, '')
    : body
  return { number, title: section.title, text, page: section.page }
}
