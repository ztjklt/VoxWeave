import { matchPresentation } from './presentationMatch.js'
import { namedPhrases } from './namedPhrases.js'
import { isQuestion } from './statementChecks.js'
import { privateTerm } from './terms.js'

// Local, versioned preparation. There is no implicit consent derived from a
// filename, a repeated name, a chapter title, or permission for a nearby card.
const clean = (s) =>
  String(s ?? '')
    .trim()
    .replace(/\s+/gu, ' ')
const fold = (s) => clean(s).normalize('NFKC').toLowerCase()
const separators = /[，,、;；\n]+/u
const segmenter = typeof Intl.Segmenter === 'function' && new Intl.Segmenter('zh', { granularity: 'word' })
const stop =
  /^(?:大家|我们|你们|他们|所以|什么|因为|但是|这样|那样|这个|那个|然后|如果|就是|一个|一种|一下|还有|已经|其实|现在|可以|首先|最后|今天|没有|很多|需要|第一|第二|第三|以及|如何|为什么|应该|这里|那里|它们|非常|不是|只是|进行|通过|使用|问题|这个时候|接下来|比如|关于|时候|来说|可能|来看|看到|介绍|之前|之后|一些|自己|比较|其他|怎么|起来|知道|出来|the|and|that|for|from|with)$/iu
function words(text) {
  const all = segmenter
    ? Array.from(segmenter.segment(text), ({ segment }) => segment)
    : text.match(/[\p{Script=Han}]{2,5}|[a-zA-Z]{2,}/gu) || []
  return all.filter((w) => w.length >= 2 && /[\p{Script=Han}a-zA-Z]/u.test(w) && !stop.test(w))
}
export const maxSections = 240
export const maxTerms = 180
const turn =
  /^(?:#{1,6}\s|第[一二三四五六七八九十\d]+(?:[，、：.\s]|个|章|部分|节|点)|[一二三四五六七八九十\d]{1,3}[.、]\s*[^\d]|(?:下面|接下来|最后|首先|然后|再来|其次|回到|再回到|说到|换个话题)(?:[，,：]|我|来看|讲|说|是)|[【〔])/u
const heading = (text) =>
  clean(text)
    .replace(/^#{1,6}\s*/u, '')
    .split(/[。！？\n]/u)[0]
    .slice(0, 44)
export function textSections(outline, prefix = 's') {
  const lines = outline.split(
    /\n+|(?<=[。！？])(?=第[一二三四五六七八九十\d]|下面|接下来|首先|其次|最后|回到)/u,
  )
  const list = []
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue
    for (const part of line.match(/[\s\S]{1,850}(?:[。！？]|$)|[\s\S]{1,850}/gu)) {
      const last = list.at(-1)
      if (!last || (list.length < maxSections && (turn.test(part) || last.text.length + part.length > 880))) {
        list.push({
          id: prefix + (list.length + 1),
          title: heading(part) || '段落 ' + (list.length + 1),
          text: part,
          share: false,
        })
      } else last.text += '\n' + part
    }
  }
  return list
}

export function presentationSummary(doc) {
  const text =
    doc.sections
      ?.filter((s) => !s.private)
      .map((s) => s.text)
      .join('\n') ?? doc.outline
  const chunks = text
    .split(/[。！？\n]/u)
    .map(clean)
    .filter((x) => x.length > 7 && !x.startsWith('#'))
  // A chapter heading is already visible in the index. Prefer a sentence
  // from the body when the document actually contains one.
  const sentences = chunks.filter(
    (line) =>
      !/^(?:(?:第[一二三四五六七八九十零百0-9]+[章节篇部])|(?:[一二三四五六七八九十0-9]+[.、]))\s*[^，。！？,]{1,36}$/u.test(
        line,
      ),
  )
  const names = (doc.terms || []).slice(0, 20).map((t) => t.name)
  let result = '',
    top = -Infinity
  for (const [i, chunk] of (sentences.length ? sentences : chunks).entries()) {
    const score =
      names.filter((n) => chunk.includes(n)).length * 1.5 +
      (/介绍|帮助|讲述|分享|围绕|主要|目标|解决|探讨|研究|通过|希望/u.test(chunk) ? 4 : 0) -
      Math.min(2, i / 4) -
      Math.max(0, chunk.length - 84) / 20
    if (score > top) {
      result = chunk
      top = score
    }
  }
  result ||= clean(text)
  return result.length > 96 ? result.slice(0, 95) + '…' : result
}

export function presentationTerms(sections, cards) {
  const choices = new Map()
  function add(value, kind, sectionId, weight) {
    const name = clean(value)
    if (
      name.length < 2 ||
      name.length > 64 ||
      !/^[\p{Script=Han}A-Za-z0-9·._+ -]+$/u.test(name) ||
      !/[\p{Script=Han}A-Za-z]/u.test(name) ||
      stop.test(name)
    )
      return
    const key = fold(name)
    const item = choices.get(key) || {
      name,
      kind,
      sectionId,
      reading: '',
      aliases: '',
      selected: false,
      score: 0,
      count: 0,
    }
    item.score = Math.max(item.score, weight)
    item.count++
    choices.set(key, item)
  }
  for (const { id, text, title, private: local } of sections) {
    if (local) continue
    for (const name of namedPhrases(text)) add(name, '名称', id, 9)
    if (title.length <= 15) add(title, '标题', id, 5)
    for (const match of text.matchAll(/[「“《『"]([^」”》』"。！？\n]{2,40})[」”》』"]/gu))
      add(match[1], '原文标注', id, 9)
    for (const match of text.matchAll(
      /(?:名字是|叫做?|名为|简称|产品是|我叫|我是)[「“『"]?([\p{Script=Han}]{2,8})(?=的|是|[，。；：！？、\s”」』]|$)/gu,
    ))
      add(match[1], '名称', id, 10)
    for (const match of text.matchAll(
      /[A-Za-z][A-Za-z0-9._+-]*(?:[ \t]+(?:of|the|and|[A-Z][A-Za-z0-9._+-]*)){0,5}/gu,
    )) {
      const name = match[0].replace(/[.-]+$/u, '')
      add(name, /^[A-Z0-9]+$/u.test(name) ? '缩写' : '外文名', id, /[A-Z]/u.test(name) ? 9 : 4)
    }
    for (const word of words(text))
      if (/\p{Script=Han}/u.test(word)) add(word, '常用词', id, title.includes(word) ? 3 : 1)
  }
  for (const c of cards)
    if (c.visibility !== 'private') {
      add(c.title, '图注', c.sectionId || '', 7)
      for (const k of c.keywords.split(separators)) add(k, '触发语', c.sectionId || '', 6)
    }
  const rank = (x) => x.score + Math.min(6, x.count - 1) + Math.min(3, x.name.length / 4)
  return [...choices.values()]
    .filter((x) => x.score > 1 || x.count > 1)
    .sort((a, b) => rank(b) - rank(a))
    .slice(0, maxTerms)
    .map(({ score, count, ...term }) => term)
}

export function preparePresentation({ outline = '', cards = [], sections, terms }) {
  sections ??= textSections(outline)
  return { version: 2, outline, cards, sections, terms: terms ?? presentationTerms(sections, cards) }
}

// Terms enabled by the presenter go in the same frame as hand-written hints.
// Aliases remain local. Never turn a guessed spelling into a global replacement.
export function presentationHintList(doc, manual = '') {
  const retained = [],
    exceeded = [],
    seen = new Set()
  let withheld = 0
  const privateSections = new Set((doc?.sections || []).filter(s => s.private).map(s => s.id))
  const requested = (doc?.terms || [])
    .filter((t) => {
      if (!t.selected || t.excluded) return false
      if (!t.private && !privateSections.has(t.sectionId) && !privateTerm(t.name)) return true
      withheld++
      return false
    })
    .sort((a, b) => Number(!!a.quickGranted) - Number(!!b.quickGranted))
  for (const item of [...manual.split(separators), ...requested.flatMap((t) => [t.name, t.reading])]) {
    const value = clean(item)
    const key = fold(value)
    if (!value || seen.has(key)) continue
    if (privateTerm(value)) { withheld++; continue }
    seen.add(key)
    if ([...retained, value].join(',').length > 600) exceeded.push(value)
    else retained.push(value)
  }
  return { hints: retained.join(','), exceeded, ...(withheld && { withheld }) }
}
export const presentationHints = (doc, manual = '') => presentationHintList(doc, manual).hints

// A linked original is stronger evidence than a common word in another
// chapter. Resolve against the whole document before checking permissions:
// an unavailable chapter must never make a different one look unique.
function linkedSections(doc, sample, sharedOnly, preview) {
  if (
    isQuestion(sample) ||
    /[?？]|保密|私密|撤回|撤销|取消|否认|先别|别看|别放|别展示|请勿|禁止|暂不|先不|不(?:是|要|必|用|准|该|应|能|会|需|看|放|展示|打开)|并非|稍后|待会|等会|跳过|假如|假设|如果|[“「『"‘'].*(?:看|展示|打开)|(?:比如|例如|引用|他说|她说).{0,30}(?:看|展示|打开)/u.test(
      sample,
    )
  )
    return []
  const allowed = (section) =>
    section && !section.private && (!sharedOnly || section.share === true) ? [section] : []
  // The preview has already checked the complete display instruction, even
  // when a later clause discusses a previous mistake.
  const card =
    !sharedOnly && preview && doc.cards.includes(preview) ? preview : matchPresentation(sample, doc.cards)
  if (card?.sectionId) return allowed(doc.sections.find((s) => s.id === card.sectionId))
  if (!card && doc.cards.some((c) => matchPresentation(sample, [c]))) return []

  // A selected reading can identify a complete name. The extractor records
  // the first occurrence only, so verify uniqueness in the actual chapters.
  const names = new Set()
  for (const t of doc.terms || []) {
    if (!t.selected && !['外文名', '名称', '原文标注', '缩写'].includes(t.kind)) continue
    const keywords = t.selected ? [t.reading, t.aliases].join(',') : ''
    if (matchPresentation(sample, [{ title: t.name, keywords }])) names.add(fold(t.name))
  }
  const exact = doc.sections.filter((s) => {
    const title = fold(s.title)
    if (title.length >= 2 && !stop.test(title) && matchPresentation(sample, [{ title }])) return true
    const body = fold(s.text)
    return [...names].some((name) => body.includes(name) || title.includes(name))
  })
  if (exact.length) return exact.length === 1 ? allowed(exact[0]) : []
}

export function matchingSections(doc, text, sharedOnly = true, preview) {
  if (!doc?.sections?.length || !clean(text)) return []
  const sample = fold(text)
  const linked = doc.cards?.some((c) => c.sectionId)
  if (linked) {
    const sections = linkedSections(doc, sample, sharedOnly, preview)
    if (sections) return sections
  }
  const keys = new Set(words(sample))
  for (const t of doc.terms || []) {
    if (!t.selected) continue
    if (
      [t.name, t.reading, ...t.aliases.split(separators)].some(
        (s) => s.trim().length >= 2 && sample.includes(fold(s)),
      )
    )
      keys.add(fold(t.name))
  }
  const entries = doc.sections
    .filter((s) => !s.private && (!sharedOnly || s.share === true))
    .map((s) => ({ s, title: fold(s.title), body: fold(s.text), score: 0 }))
  for (const word of keys) {
    const found = entries.filter((e) => e.body.includes(word) || e.title.includes(word))
    if (found.length === entries.length && found.length > 1) continue
    for (const e of found)
      e.score += ((e.title.includes(word) ? 3 : 1) * Math.min(5, word.length)) / found.length
  }
  const ranked = entries.filter((e) => e.score >= (linked ? 4 : 2)).sort((a, b) => b.score - a.score)
  return (ranked[0] && ranked[0].score > ranked[1]?.score) || ranked.length === 1 ? [ranked[0].s] : []
}

const bounded = (s, n) => typeof s === 'string' && s.length <= n
const bool = (x) => x === undefined || typeof x === 'boolean'
export function validateMaterials(doc, cards) {
  if (doc.version === undefined && !doc.sections && !doc.terms) return { outline: doc.outline, cards }
  if (
    doc.version !== 2 ||
    !Array.isArray(doc.sections) ||
    doc.sections.length > maxSections ||
    !Array.isArray(doc.terms) ||
    doc.terms.length > maxTerms
  )
    return
  const ids = new Set(),
    sections = [],
    terms = []
  let chars = 0
  for (const s of doc.sections) {
    if (
      !s?.id ||
      !bounded(s.id, 100) ||
      ids.has(s.id) ||
      !bounded(s.title, 100) ||
      !bounded(s.text, 20000) ||
      !bool(s.share) ||
      !bool(s.private) ||
      (s.ocrConfidence !== undefined &&
        (!Number.isInteger(s.ocrConfidence) || s.ocrConfidence < 0 || s.ocrConfidence > 100)) ||
      (s.page !== undefined && (!Number.isSafeInteger(s.page) || s.page < 1)) ||
      (chars += s.text.length) > 20000
    )
      return
    ids.add(s.id)
    sections.push({
      id: s.id,
      title: s.title,
      text: s.text,
      share: !s.private && s.share === true,
      ...(s.private && { private: true }),
      ...(s.page && { page: s.page }),
      ...(s.ocrConfidence !== undefined && { ocrConfidence: s.ocrConfidence }),
    })
  }
  for (const t of doc.terms) {
    if (
      !bounded(t?.name, 64) ||
      !bounded(t.reading, 64) ||
      !bounded(t.aliases, 120) ||
      !bounded(t.kind, 24) ||
      !bounded(t.sectionId, 100) ||
      !bool(t.selected) ||
      !bool(t.excluded) ||
      !bool(t.quickGranted) ||
      (t.excluded && t.selected) ||
      (t.quickGranted && !t.selected) ||
      /[,，、;；\r\n=＝]/u.test(t.name + t.reading)
    )
      return
    terms.push({
      name: t.name,
      reading: t.reading,
      aliases: t.aliases,
      kind: t.kind,
      sectionId: t.sectionId,
      selected: t.selected === true,
      ...(t.custom === true && { custom: true }),
      ...(t.excluded && { excluded: true }),
      ...(t.quickGranted && { quickGranted: true }),
    })
  }
  return { version: 2, outline: doc.outline, cards, sections, terms }
}
