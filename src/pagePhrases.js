import { matchPresentation } from './presentationMatch.js'
import { hasConditionalContext } from './captionScope.js'

// An arbitrary slide, attachment or restored file can claim a page number.
// Only a raster produced here from this very text layer can propose passages.
// Both maps are process-local. Their contents are not serialized or sent.
const renders = new WeakMap()
const printed = new WeakMap()

export function indexPageRender(render, page, text) {
  renders.set(render, { page, text })
}

export function rememberPage(render, section, card) {
  const entry = renders.get(render)
  if (
    !entry?.text ||
    entry.text !== section.text ||
    section.page !== entry.page ||
    section.id !== card.sectionId ||
    section.title !== card.title
  )
    return
  printed.set(card, { ...entry, id: section.id, title: card.title, src: card.src })
}

export function transferPage(card, copy) {
  const record = printed.get(card)
  if (record) printed.set(copy, record)
  return copy
}

const instructions =
  /听说|说过|说到|原话|举例|例如|比如|打比方|比方说|要是|想象|假设|预告|稍后|接下来|待会|下一页|回头再|请|点击|点开|展示|投屏|上屏|注意看|看这|打开|忽略|翻到|读到|跳过|播放|指令|口令|谢谢|感谢|欢迎|主要内容|仅供|勿|将会|以后再/u
const fragment =
  /^(?:只|但|因为|为了|由于|所以|比如|[这那]一|其实|在.+时候)|(?:[的得和与把及为是否向要在于到将但而能可让有按又或]|时候|一些|一种|一个|什么|任何|然后|其中|之前|之后|如果|当时|怎么|如何|可以|进行|虽然|比较|认为|包括|这次|这样|那个|这个|大家|我们|他们|等等)$/u

// 不同的 is an attributive comparison, not a command to withhold. Use
// this only for matching the speaker's locally approved original.
export function conditionalCue(text) {
  return (
    hasConditionalContext(text.replace(/不同的/gu, '各异的')) ||
    /(?:他们?|她们?|有人|讲者|主持人|旁人|老师|对方|别人|工作人员)(?:曾经|之前|刚才|会|还)?(?:说|写道|表示|提到)|举例|打比方|比喻|将来再|预告|以后再|暂时别|稍后再/u.test(
      text,
    )
  )
}

export function pagePhrases(section, card) {
  const record = printed.get(card)
  if (
    !record ||
    record.src !== card.src ||
    card.sectionId !== record.id ||
    section.id !== record.id ||
    section.page !== record.page ||
    section.text !== record.text ||
    card.title !== record.title ||
    section.title !== record.title ||
    card.keywords ||
    section.private ||
    section.ocrConfidence !== undefined
  )
    return []
  const body = record.text.replace(/\s+/gu, '')
  if (body.length > 1200 || conditionalCue(body) || instructions.test(body)) return []
  const title = record.title.replace(/\s+/gu, '')
  // Do not splice around a heading or invent a break in continuous speech.
  // A line wrap inside text in a PDF is usually typography, not punctuation.
  const lines = record.text.split(/\r?\n/u)
  if (lines.length > 1 && lines[0].replace(/\s+/gu, '') === title) lines.shift()
  const sentences = lines
    .join('')
    .replace(/\s+/gu, '')
    .split(/[。！!；;]+/u)
  // One internal pause belongs to the whole sentence. Neither side
  // becomes a separate trigger. Keep the original length and scope limits.
  const continuous = body.replace(/[，,]/gu, '')
  const paused = sentences.filter(s => /^\p{Script=Han}{4,20}[，,]\p{Script=Han}{4,20}$/u.test(s))
  // Preserve both existing slots if plain verbatim sentences already fill them.
  return [...sentences, ...paused.map(s => s.replace(/[，,]/u, ''))]
    .filter(
      (s) =>
        /^[\p{Script=Han}]{8,24}$/u.test(s) &&
        !title.includes(s) &&
        !fragment.test(s) &&
        !instructions.test(s) &&
        !conditionalCue(s) &&
        continuous.indexOf(s) === continuous.lastIndexOf(s) &&
        new Set(s).size >= 6,
    )
    .slice(0, 2)
}

// A fresh desk validates and copies the approved document before first use.
// A file restored from storage has no matching in-memory render to transfer.
export function keepApprovedPages(doc, checked) {
  checked?.cards.forEach((copy, i) => {
    if (!copy.quickGranted || !copy.cueHints) return
    const section = checked.sections?.find(s => s.id === copy.sectionId)
    if (!section) return
    const approved = copy.cueHints.split('，')
    if (pagePhrases(section, doc.cards[i]).some(s => approved.includes(s))) transferPage(doc.cards[i], copy)
  })
  return checked
}

export function approvedPagePhrase(card, phrase) {
  const page = printed.get(card)
  return !!page && card.quickGranted && card.visibility === 'auto' &&
    card.cueHints?.split('，').includes(phrase) && pagePhrases(page, card).includes(phrase)
}

const normalize = (text) =>
  (text || '')
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .toLowerCase()
// A document may have many images. Normalize the text and the private
// vocabulary once per permission check, not once per phrase per image.
export function cueScope(doc) {
  const bodies = new Map((doc.sections || []).map(s => [s, normalize(s.title + '\n' + s.text)]))
  const blocked = (doc.terms || [])
    .filter(t => t.excluded || t.private)
    .flatMap(t => [t.name, t.reading, t.aliases].filter(Boolean).join('，').split(/[，,、;；\n]+/u))
    .map(normalize)
    .filter(Boolean)
  // A spoken hesitation might be part of another page's literal text,
  // including one held back from display. This comparison can only veto.
  const paused = [...bodies].filter(([, text]) => /[嗯呃]/u.test(text))
    .map(([section, text]) => [section, text.replace(/[嗯呃]/gu, '')])
  const pausedWords = blocked.filter(word => /[嗯呃]/u.test(word)).map(word => word.replace(/[嗯呃]/gu, ''))
  function available(section, cue, owner) {
    const key = normalize(cue)
    if (!key || blocked.some(word => key.includes(word))) return false
    for (const [other, body] of bodies) if (other !== section && body.includes(key)) return false
    if (section?.page && /^\p{Script=Han}{8,24}$/u.test(key) &&
        (paused.some(([other, body]) => other !== section && body.includes(key)) ||
         pausedWords.some(word => word && key.includes(word)))) return false
    return !doc.cards.some(other =>
      (owner ? other !== owner : other.sectionId !== section?.id) && matchPresentation(cue, [other]))
  }
  return { bodies, available }
}

export function uniquePassage(doc, section, cue) {
  return cueScope(doc).available(section, cue)
}

// Revisit only the triggers that were actually approved. A name from a
// text chapter can become ambiguous just as a longer PDF passage can.
// Removing the conflict later must never re-grant a retired trigger.
export function recheckPassages(doc, individualCues) {
  if (!doc?.cards?.some((c) => c.quickGranted && c.cueHints)) return doc
  const { available } = cueScope(doc)
  let changed = false
  const cards = doc.cards.map((c) => {
    if (!c.quickGranted || !c.cueHints) return c
    const s = doc.sections?.find((x) => x.id === c.sectionId)
    const shared = s && doc.cards.some((other) => other !== c && other.sectionId === s.id)
    // An adjacent caption still belongs to this image. A chapter-wide
    // keyword cannot choose between the old image and an added one.
    const direct = shared && individualCues?.(c, s)
    const cues = c.cueHints.split(/[，,、;；\r\n]+/u)
    const keep = cues.filter((cue) => {
      if (!available(s, cue, c)) return false
      if (s?.page && /^[\p{Script=Han}]{8,24}$/u.test(cue))
        return !shared && !s.private && s.ocrConfidence === undefined && normalize(s.text).includes(cue)
      return !shared || direct?.includes(cue)
    })
    if (keep.length === cues.length) return c
    changed = true
    const { cueHints, ...copy } = c
    return transferPage(c, keep.length ? { ...copy, cueHints: keep.join('，') } : copy)
  })
  return changed ? { ...doc, cards } : doc
}
