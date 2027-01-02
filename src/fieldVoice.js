import { quantity, identifierFigures } from './quantityPhrase.js'
import { captionNotice } from './captionNotice.js'
import { captionRows } from './captionFlow.js'
import { captionMeasurement, isCaptionAmount } from './captionMeasurement.js'
import { hits } from './fieldWires.js'
import { headingTerms } from './engine/publicTerms.js'
import { liveSourceSafe, captionAfterCondition } from './motion/album.js'
import { revisionSignal, conditionSignal } from './motion/cadence.js'
import { deniedMotion } from './motion/utterance.js'
import { negationSignal, suppressAccent } from './motion/visualAccent.js'
import { captionTiming } from './captionTiming.js'
import { permitsClippedPhrase } from './voicePhrase.js'

// Allow a visibly growing, multi-line draft to survive one slow local
// final. This is a ceiling from the last update, never a text queue.
const longDraftMs = 5500
const longLine = (text) => Array.from(text).length >= 28

// The caption channel deliberately has no snapshot or history. A new
// destination can join at the next utterance, never halfway through a draft.
export function captionChannel(send, now = Date.now) {
  const listeners = new Set()
  const timing = captionTiming()
  const notice = captionNotice()
  const blocked = new WeakSet()
  const followingTurn = new WeakMap()
  let current,
    session,
    enabled = false,
    checking = false,
    joining = false,
    connected = false,
    publicScreen = false,
    remoteBlocked
  let visibleUntil = 0,
    resumeUntil = 0,
    growth = 0,
    followingChinese = false,
    lastLevel = -Infinity,
    serial = 0
  function emit(event, span) {
    timing.incoming(event, span)
    for (const listener of listeners) listener(event)
  }
  function publish(data, span) {
    emit(data, span)
    if (connected && publicScreen && current !== remoteBlocked) send(data)
    if (data.text && notice.getSnapshot()) notice.reset()
  }
  function erase(reason, keepToken) {
    followingChinese = false
    if (current && !keepToken) blocked.add(current)
    if (visibleUntil) publish({ clear: true }, { reason })
    visibleUntil = 0
    growth = 0
    if (!keepToken) {
      current = null
      resumeUntil = 0
    }
    if (reason === 'withheld' && enabled && !checking) notice.withhold()
    else if (notice.getSnapshot()) notice.reset()
  }
  function clear(reason, token) {
    // A provider can retract this exact, still-public draft. The blank keeps
    // its opaque identity so permission changes and projector joins still gate it.
    erase(reason, reason === 'emptyDraft' && enabled && !checking && token && current === token && !blocked.has(token))
  }
  return {
    timing,
    notice,
    observeTiming: timing.observe,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    // Only the receiving window uses this entry point, after accepting the
    // publisher challenge, graph version and sequence number.
    receive(data) {
      if (data?.clear) emit({ clear: true })
      else if (Number.isFinite(data?.level)) emit({ level: Math.max(0, Math.min(1, data.level)) })
      else if (
        data?.hold === true &&
        Number.isSafeInteger(data.serial) &&
        data.expires > now() &&
        data.expires <= now() + 5000
      )
        emit({ hold: true, serial: data.serial, expires: data.expires })
      else if (typeof data?.text === 'string' && data.expires > now() &&
          data.expires <= now() + (data.final === false && longLine(data.text.slice(-192)) ? longDraftMs : 5000))
        // Bound work on received strings while keeping the same 96 Unicode
        // code points the presenter sent, including characters outside BMP.
        emit({
          text: Array.from(data.text.slice(-192)).slice(-96).join(''),
          final: !!data.final,
          serial: data.serial,
          expires: data.expires,
          ...(data.clipped || data.text.length > 192 || Array.from(data.text).length > 96
            ? { clipped: true }
            : {}),
          ...(data.clipped && data.continued === true ? { continued: true } : {}),
          ...(data.clipped === true && data.continued === true && data.phraseSafe === true && data.final === false &&
              data.text.length <= 192 && Array.from(data.text).length <= 96
            ? { phraseSafe: true, ...(data.pictureSafe === true ? { pictureSafe: true } : {}) }
            : {}),
        })
    },
    configure(id, allowed, project = true, verifying = false) {
      if (id !== session || enabled !== allowed || publicScreen !== project)
        clear(id !== session ? 'session' : 'permission')
      else if (verifying && !checking) {
        // A joining projector must never receive the tail of this turn.
        // Blank both screens during the read. Only a fresh packet, received
        // after approval but before the original deadline, can continue it
        // locally. Retain no words, queue, or right to send it to the projector.
        const resume = joining && enabled && connected && publicScreen && current &&
          current === remoteBlocked && !blocked.has(current) && now() < visibleUntil
        if (resume) resumeUntil = visibleUntil
        erase('permission', resume)
      }
      joining = false
      checking = verifying
      publicScreen = project
      session = id
      enabled = allowed
    },
    connect(active) {
      connected = active
      joining = active
      remoteBlocked = current
    },
    clear,
    // A semantic update of the preceding final can arrive during a new
    // draft. Record only object identity, never the previous words or id.
    follows(token, record) {
      if (enabled && !checking && record?.recorded && token) followingTurn.set(record, token)
    },
    retirePrevious(record) {
      if (!enabled || checking || !current || blocked.has(current) || followingTurn.get(record) !== current)
        return clear('revoked')
      // The old carry must disappear on both screens. Keep the current
      // token addressable so a subsequent permission change can still
      // suppress the rest of the turn before its next fresh packet.
      if (visibleUntil) publish({ clear: true }, { reason: 'priorEdit' })
      visibleUntil = 0
      growth = 0
      followingChinese = false
    },
    // Pausing a local rehearsal may keep a still-visible line in place.
    // It never retransmits text or revives an expired/blocked utterance.
    hold() {
      if (!enabled || !current || now() >= visibleUntil) return false
      visibleUntil = now() + 4200
      publish({ hold: true, serial, expires: visibleUntil })
      return true
    },
    text(text, final, token, previous, span) {
      if (!text?.trim()) return clear()
      if (!enabled || checking || blocked.has(token) || (resumeUntil && token === current && now() >= resumeUntil)) {
        blocked.add(token)
        return
      }
      if (current !== token) {
        if (current && current === remoteBlocked) blocked.add(current)
        resumeUntil = 0
        current = token
        growth = 0
        serial++
      }
      // Trim transmission, not the Studio transcript. Never send a source
      // id, voice label, recording handle, or even the local utterance token.
      // A short, isolated first guess in a different script often lasts
      // only one packet ("Wait" → "我们"). Keep acronyms, mixed lines,
      // continued English and all finals. Never edit the transcript.
      if (!final && followingChinese && !previous && /^\s*[a-zA-Z][a-z]{1,3}\s*$/u.test(text)) return
      if (final) followingChinese = /\p{Script=Han}/u.test(text)
      const display = final ? text : captionDraft(text)
      if (!display.trim()) return
      resumeUntil = 0
      const tail = captionTail(display)
      if (!final && previous && text.length > previous.length) growth = Math.min(2, growth + 1)
      const keep = growth >= 2 && longLine(tail)
      visibleUntil = now() + (final ? 2350 : keep ? longDraftMs : 4200)
      // A rolling window may still describe an *existing* highlight. Permit
      // continuation only when every omitted character is unchanged. Do not
      // send the omitted prefix or hold a transcript in the caption channel.
      const full = display.trim()
      const cut = full.length - tail.length
      const continued = cut > 0 && previous?.trim().startsWith(full.slice(0, cut))
      const scopeSafe = continued && !final && permitsClippedPhrase(full, cut)
      const pictureSafe = scopeSafe && liveSourceSafe(text)
      const phraseSafe = pictureSafe || (scopeSafe && captionAfterCondition(text.trim(), cut))
      publish({
        text: tail,
        final,
        serial,
        expires: visibleUntil,
        ...(cut > 0 ? { clipped: true } : {}),
        ...(continued ? { continued: true } : {}),
        // Only pass the result of the full-source check. The prefix stays local.
        ...(pictureSafe ? { pictureSafe: true } : {}),
        ...(phraseSafe ? { phraseSafe: true } : {}),
      }, span)
      if (final) blocked.add(token)
    },
    level(value) {
      const time = now()
      if (!enabled || !current || blocked.has(current) || time >= visibleUntil || time - lastLevel < 50)
        return
      if (!Number.isFinite(value)) return
      lastLevel = time
      publish({ level: Math.round(Math.min(1, Math.max(0, value)) * 32) / 32 })
    },
  }
}

// Dictation may briefly emit a repeated scale or just the first digit
// of a quantity. Wait for the unit, preserving everything
// already spoken before it. The transcript and final stay verbatim.
export function captionDraft(text) {
  // A lone Latin letter is commonly replaced by an entire first word.
  // Keep it in the raw transcript and show it if it is the final answer.
  if (/^\s*[A-Za-z]\s*$/u.test(text)) return ''
  return text
    // A duplicated scale can arrive together with a short noun. Hold
    // that group only at the tail, never anything after a clause break.
    .replace(/(?<![\d.,])(?:\d{3,}百|\d{4,}千)多[\p{Script=Han}]{0,6}[，。]?$/u, '')
    // A duration immediately following a spatial dimension may still
    // be revised. Never replace the unit with a guess. A verb, a journey
    // or an extra qualifier between the dimension and number releases it.
    .replace(/((?:(?:面积|占地|宽度|高度|体积|容积)(?:大概|大约|约)?有?|(?<!目的|所在)地(?:大概|大约|约)有)\s*)(?:\d+|[零〇一二两三四五六七八九十百千万]+)多?分钟[。]?$/u, '$1')
    // In a spatial count, a cut on the classifier can sound like a
    // price. Hold just that trailing quantity until its noun or final.
    // Do not delay an actual quote, a cost, or a completed count.
    .replace(
      /((?:上面|下面|里面|两边|两岸|沿岸|岸边|周边|附近|这里|那里)(?:还|原来)?有(?:大概|大约|约)?\s*)(?:\d+(?:,\d{3})*(?:\.\d+)?|[零〇一二两三四五六七八九十百千万]+)\s*块\s*$/u,
      '$1',
    )
    // The acoustic cut can land on the first sound of a unit ("700亿"
    // before "700亩"). Never guess its replacement or show a partial
    // number. A following unit, a complete clause or the final releases it.
    .replace(/(?<![\d.])[-+]?\d+(?:,\d{3})*(?:\.\d+)?\s*(?:万亿|亿|万)\s*$/u, '')
    .replace(/((?:补|试)(?:种|植|栽)|移植|移栽|栽种|栽植|种植|砍伐|采购|购入|增设|分配|配发|运送|发放|回收|投放)\s*\d{1,6}$/u, '$1')
}

// Move the bounded transport window in blocks, not one glyph at a time.
// Prefer a complete clause and keep at least 64 glyphs for both line widths.
export function captionTail(text) {
  const chars = Array.from(text.trim())
  if (chars.length <= 96) return chars.join('')
  const start = Math.ceil((chars.length - 96) / 32) * 32
  for (let i = start - 1; i >= Math.max(0, chars.length - 97); i--)
    if (/[，。！？：；]/u.test(chars[i])) return chars.slice(i + 1).join('')
  return chars.slice(start).join('')
}

const segmenter = typeof Intl.Segmenter === 'function' && new Intl.Segmenter('zh', { granularity: 'word' })

// A pause alone says nothing about a topic change. During continuous
// speech, let the line carry emphasis once a full new thought has passed
// without referring to the highlighted card. This is a visual hint only:
// it never selects a destination or remembers words from a live draft.
function mentionsPoint(line, label) {
  if (!segmenter || !label) return false
  const tail = line.slice(-36).toLowerCase()
  for (const { segment } of segmenter.segment(label)) {
    if (segment.length < 2) continue
    if (/^[a-z][a-z0-9]{2,}$/iu.test(segment) && tail.includes(segment.toLowerCase())) return true
    if (headingTerms(segment).some((term) => tail.includes(term))) return true
  }
  return false
}

export function captionFocus(prior, camera, event, now) {
  const world = camera?.world
  const point = world?.byId?.get(world.activeId)
  if (!point || point.opening || camera.mode || camera.settled === false || world.previewFocus ||
      !camera.captionHeight || event.clear || !event.text) return null
  const size = Array.from(event.text).length
  const same = prior?.id === point.id
  const before = same && prior.serial === event.serial ? prior.size : 0
  const growth = Math.max(0, size - before)
  const state = { id: point.id, serial: event.serial, size }
  if (!same || mentionsPoint(event.text, point.label))
    return { ...state, since: now, added: 0, leading: false }
  const added = prior.added + growth
  return {
    ...state,
    since: prior.since,
    added,
    leading: prior.leading || (growth > 0 && added >= 20 && now - prior.since >= 4200),
  }
}
const emphatic = (word) => revisionSignal.test(word) || conditionSignal.test(word) ||
  /[二三四五六七八九十百千万两〇\d０-９]|(?:周|星期)[日天]|零点[零一二三四五六七八九]/u.test(word)
const fixedPhrase =
  /[甲乙丙丁戊己庚辛壬癸]馆|(?:并未|没有|不再|尚未|不能|不要|不会|未能|不是|并非|暂不|还没|不应|已经|已|未|没|不)?(?:取消|开放|举办|确定|开始|通过|结束|签约|公布|完成|改期|延期|推平|填平|填埋|补种|保留|砍掉|拆迁)|(?:周|星期)[日天一二三四五六]/u
const protectedWords = (measurements) => new RegExp([
  fixedPhrase.source,
  ...(measurements ? ['(' + captionMeasurement.source + ')'] : []),
  quantity.source, revisionSignal.source, conditionSignal.source,
].join('|'), 'gu')
const protectedWord = protectedWords(false)
const measuredWord = protectedWords(true)
const pause = /^[，、。！？：；,.!?…）”」]/u
// A grapheme may include combining marks and joiners. They are carried
// in the original offset and glyph, but do not take another full column.
const zeroAdvance = /[\p{Mn}\u200c\u200d]/u
const sizeOf = (word) =>
  Array.from(word).reduce(
    (n, c) => n + (zeroAdvance.test(c) ? 0 : /[MW@%]/.test(c) ? 1 : /[A-Z]/.test(c) ? 0.78 : /[\x20-\x7e]/.test(c) ? 0.61 : 1),
    0,
  )

// Calibrate individual spans once with a public alphabet only. No caption
// strings, glyph caches from speech or layout reads enter the measurement.
export function projectedMeasure(advance) {
  const widths = Array.from({ length: 95 }, (_, i) => {
    const glyph = String.fromCharCode(32 + i)
    const width = advance?.(glyph)
    return Math.max(sizeOf(glyph), Number.isFinite(width) && width > 0
      ? width + 0.02 : /[a-z0-9]/.test(glyph) && !/[mw]/.test(glyph) ? 0.68 : 1)
  })
  return word => Array.from(word).reduce((n, c) =>
    n + (widths[c.codePointAt(0) - 32] ?? (zeroAdvance.test(c) ? 0 : 1)), 0)
}

const captionGlyphs = (text) => Array.from(text.replace(/\s+/gu, ' '))
const graphemes = typeof Intl.Segmenter === 'function' && new Intl.Segmenter('zh', { granularity: 'grapheme' })
const glyphsOf = (word) =>
  graphemes ? Array.from(graphemes.segment(word), (g) => g.segment) : Array.from(word)

// The browser can remount an entire line after a word wraps. Only the
// changed glyphs in this turn should enter again. Store offsets, no text.
export function voiceChange(prior, next) {
  const before = prior && prior.serial === next.serial ? captionGlyphs(prior.text) : []
  const after = captionGlyphs(next.text)
  let from = 0
  while (from < before.length && before[from] === after[from]) from++
  if (next.continued && next.clipped && from < before.length) {
    // The bounded 96-glyph window advances by a clause or by a block.
    // Only reuse a matching tail from this same, confirmed continuation.
    for (let shift = 1; shift + from < before.length; shift++) {
      const n = before.length - shift
      if (n <= after.length && before.slice(shift).every((c, i) => c === after[i])) {
        return { from: n, until: after.length, append: !next.final }
      }
    }
  }
  let tail = 0
  while (tail < Math.min(before.length, after.length) - from &&
    before.at(-tail - 1) === after.at(-tail - 1)) tail++
  return { from, until: after.length - tail, append: !next.final && from === before.length }
}

// ASR can fix the opening and append a new clause in one message. Keep
// the ordered middle on the page, even when its absolute offsets moved.
// Only the 96-character caption window is compared, never the transcript.
export function voiceMotionChange(prior, next) {
  const change = voiceChange(prior, next)
  const { from, until, append } = change
  if (append || !prior || prior.serial !== next.serial || from === until) return change
  const before = captionGlyphs(prior.text)
  const after = captionGlyphs(next.text)
  const a = before.slice(from, before.length - (after.length - until))
  const b = after.slice(from, until)
  if (!a.length || a.length > 96 || b.length > 96) return change
  const rows = Array.from({ length: a.length + 1 }, () => new Uint8Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      rows[i][j] = a[i] === b[j] ? rows[i + 1][j + 1] + 1 : Math.max(rows[i][j + 1], rows[i + 1][j])
  const still = new Set()
  let i = 0, j = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      still.add(from + j)
      i++
      j++
    } else if (rows[i + 1][j] >= rows[i][j + 1]) i++
    else j++
  }
  // Consuming the old text by deletions alone is a replacement. Only a
  // matched end of the old text establishes that new speech follows it.
  const follows = !next.final && until === after.length && i === a.length &&
    still.has(from + j - 1) && a.at(-1) === b[j - 1]
  return { ...change, still, addedAt: follows ? from + j : until }
}

// Use the recognizer's packet as one short beat. Keep digits, units and
// corrections together. Never delay a new packet behind the preceding one.
export function voiceBeats({ visible, tail, accent }, change, final) {
  // Inline grouping is a paint decision. In the presence of model IDs,
  // the original lexical token is still the only candidate for stress.
  // A unit can share its beat only when all of its words remain on screen.
  if (accent?.captionSpan) {
    const { start, end } = accent.captionSpan
    const line = visible.find(row => row.includes(accent))
    const parts = line?.slice(start, end)
    if (parts?.includes(accent)) {
      const joined = { offset: parts[0].offset, word: parts.map(p => p.word).join('') }
      if (parts.includes(tail)) tail = joined
      accent = joined
      visible = visible.map(row => row === line ? [...row.slice(0, start), joined, ...row.slice(end)] : row)
    } else accent = undefined
  }
  let beat = 0
  const lines = visible.map((line) => line.flatMap((part) => {
    const glyphs = glyphsOf(part.word)
    const stressed = part === accent
    const revision = revisionSignal.test(part.word)
    const amount = isCaptionAmount(part.word)
    const emphasis = !stressed ? null : revision ? 'revision' : amount ? 'amount' : 'word'
    const atomic = amount || revision
    // Never flash only the newly appended positive half of a negation.
    const arrival = revision && negationSignal.test(part.word) &&
      part.offset < (change.append ? change.from : change.addedAt) ? null : emphasis
    let offset = part.offset, arrivals = 0
    const output = glyphs.map((glyph, index) => {
      const start = offset
      offset += Array.from(glyph).length
      const fresh = start >= change.from && start < change.until && !change.still?.has(start)
      const append = !final && (change.append || start >= change.addedAt)
      const motion = fresh ? (!append ? 'correct' : arrival || 'reveal') : undefined
      const delay = append && fresh ? beat + (atomic ? 0 : arrivals * 13) : 0
      if (fresh && append) arrivals++
      return {
        glyph,
        offset: start,
        motion,
        delay,
        emphasis,
        edge: stressed && (glyphs.length === 1 ? 'single' : !index ? 'first' : index === glyphs.length - 1 ? 'last' : null),
        recent: part === tail && !final,
      }
    })
    if (arrivals && part.word.trim()) beat += atomic ? 44 : 34 + (arrivals - 1) * 13
    return output
  }))
  // Compress a large burst as a whole so its last few groups don't all
  // snap into view on the same frame.
  if (beat > 128) for (const line of lines) for (const glyph of line)
    glyph.delay = Math.round(glyph.delay * 128 / beat)
  return lines
}

// Keep speech tokens intact for emphasis. Line breaks use the measured
// public words and do not change the tokenizer or its offset convention.
function wrapped(clean, columns, limit, change, measure, pattern, ranges) {
  const words = []
  const push = (word) => {
    if (measure(word) > columns + 1e-7) words.push(...glyphsOf(word))
    else words.push(word)
  }
  function phrase(s) {
    if (!s) return
    if (!segmenter) return Array.from(s).forEach(push)
    for (const word of segmenter.segment(s)) push(word.segment)
  }
  let index = 0
  for (const match of clean.matchAll(pattern)) {
    phrase(clean.slice(index, match.index))
    if (ranges && match[1]) {
      const from = Array.from(clean.slice(0, match.index)).length
      ranges.push({ from, until: from + Array.from(match[0]).length })
    }
    push(match[0])
    index = match.index + match[0].length
  }
  phrase(clean.slice(index))
  // Some segmenters return isolated glyphs for a short, unfamiliar name.
  // Group a whole, unbroken packet for motion only. Do not split a known
  // word, cross punctuation, or infer a boundary in a corrected sentence.
  if (change?.append) {
    const syllables = (start, end) => {
      if (end - start < 2 || end - start > 4 || end - start >= columns) return
      const pieces = words.slice(start, end)
      if (!pieces.every((s) => /^\p{Script=Han}$/u.test(s)) ||
          /[零〇一二两三四五六七八九十百千万亿没未不无]/u.test(pieces.join(''))) return
      words.splice(start, end - start, pieces.join(''))
    }
    let split = 0, cursor = 0
    while (split < words.length && cursor < change.from) cursor += Array.from(words[split++]).length
    if (cursor === change.from) {
      syllables(split, words.length)
      syllables(0, split)
    }
  }
  return captionRows(words, columns, limit, measure, segmenter).slice(-limit)
}

export function voiceLines(text, columns, limit = 2, change, measure = sizeOf) {
  const clean = text.replace(/\s+/gu, ' ')
  const identifier = identifierFigures(clean)
  const ranges = []
  let visible = wrapped(clean, columns, limit, change, measure, measuredWord, ranges)
  // Grouping can move an entire unit to the next row. Keep the original
  // wrap when the new boundary would hide more of the visible sentence.
  if (ranges.length && (identifier || visible[0]?.[0]?.offset)) {
    const prior = wrapped(clean, columns, limit, change, measure, protectedWord)
    if (identifier || prior[0]?.[0]?.offset < visible[0][0].offset) visible = prior
  }
  const spans = visible.flat().filter(({ word }) => /[\p{L}\p{N}]/u.test(word))
  const tail = spans.at(-1)
  // Carry only a veto through wrapping. Never let a louder final word
  // replace an uncertain or quoted subject that just scrolled offscreen.
  const start = visible[0]?.[0]?.offset
  const chars = start && Array.from(clean)
  const omitted = start && chars.slice(0, start).join('').split(/[。！？!?]/u).at(-1)
  // A prohibition can straddle the cut. A completed previous sentence
  // must not suppress an independent new statement.
  const scope = start ? omitted + chars.slice(start).join('') : clean
  if (suppressAccent(text, tail?.word) || (omitted && (revisionSignal.test(omitted) || deniedMotion(omitted))) ||
      (deniedMotion(scope) && !spans.some(p => negationSignal.test(p.word))))
    return { visible, tail, accent: undefined, noAccent: true }
  // Inspect the unwrapped packet: the identifier prefix may have just
  // scrolled offscreen. Keep tail and visible token identities unchanged.
  let eligible = spans
  if (identifier) {
    let index = start ? chars.slice(0, start).join('').length : 0
    eligible = visible.flat().filter(({ word }) => {
      const keep = /[\p{L}\p{N}]/u.test(word) && !identifier(index, word)
      index += word.length
      return keep
    })
  }
  const accent =
    eligible.findLast(({ word }) => emphatic(word)) ||
    eligible.findLast(
      ({ word }) =>
        word.length >= 2 && !/^(我们|他们|你们|一下|这个|那个|已经|因为|所以|如果|这里|就是)$/u.test(word),
    )
  if (accent) {
    const range = ranges.find(r => r.from <= accent.offset && accent.offset < r.until)
    if (range && (range.from !== accent.offset || Array.from(accent.word).length !== range.until - range.from)) {
      const line = visible.find(row => row.includes(accent))
      const start = line.findIndex(p => p.offset === range.from)
      const end = line.findLastIndex(p => p.offset < range.until) + 1
      const word = start < 0 ? '' : line.slice(start, end).map(p => p.word).join('')
      const at = Array.from(clean).slice(0, range.from).join('').length
      if (!word || range.from + Array.from(word).length !== range.until || identifier?.(at, word))
        return { visible, tail, accent: undefined, noAccent: true }
      accent.captionSpan = { start, end }
    }
  }
  return { visible, tail, accent }
}

// Pack backwards so that a final correction never gets split into a single
// orphan syllable by a line break inherited from the previous paragraph.
export function previousLine(text, columns, measure = sizeOf) {
  // A spare line never receives a beat. Keep its established packing so
  // a longer protected unit cannot displace an earlier correction.
  const parts = wrapped(text.replace(/\s+/gu, ' '), columns, Infinity, undefined, measure, protectedWord).flat()
  let line = ''
  for (const { word } of parts.reverse()) {
    if (measure(word + line) > columns - 1 || (pause.test(word) && measure(line) >= columns / 2)) break
    line = word + line
  }
  // A previous correction is optional. A punctuation mark on its own
  // must not claim the spare row or suggest a complete prior statement.
  return /[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(line) ? line.trim() : ''
}

// A short final can be the first time a negation or corrected number is
// legible. Its spare row must expire with the original utterance. Avoid
// bringing back a line for just a few frames when speech resumes late.
export function carryTime(final, now) {
  if (!final?.final || !Number.isFinite(final.settledAt)) return 0
  const important = emphatic(final.text.slice(-24)) || /不曾/u.test(final.text.slice(-24))
  const until = Math.min(final.expires, final.settledAt + (important ? 2100 : 1450))
  return until - now > 500 ? until - now : 0
}

const clamp = (v, min, max) => Math.max(min, Math.min(max, v))
const collides = (a, b, pad) =>
  Math.abs(a.x - b.x) * 2 < a.w + b.w + pad * 2 && Math.abs(a.y - b.y) * 2 < a.h + b.h + pad * 2

export function voiceOverlap({ world, view, width, height, scale, scene, captionHeight = 0 }, box) {
  if (box.x < box.w / 2 || box.x + box.w / 2 > width ||
      box.y < box.h / 2 || box.y + box.h / 2 > height + captionHeight + 0.01) return true
  if (box.docked) return box.y - box.h / 2 < height - 0.01
  if (scene?.gutter && collides(box, scene.gutter, 1)) return true
  if (scene?.reading) return collides(box, scene.reading.bounds, 1)
  const area = {
    x: view.x + (box.x - width / 2) / scale,
    y: view.y + (box.y - height / 2) / scale,
    w: box.w / scale,
    h: box.h / scale,
  }
  // Check the unlabelled paths too, including when a moving camera
  // sweeps a connector under an already placed caption.
  const rect = captionHeight >= 38 && box.y - box.h / 2 <= height && {
    l: area.x - area.w / 2, r: area.x + area.w / 2,
    t: area.y - area.h / 2, b: area.y + area.h / 2,
  }
  return (
    world.nodes.some((n) => collides(area, n, 1)) ||
    world.wires.some(e => (e.caption && collides(area, e.caption, 1)) ||
      (rect && e.points?.some((p, i) => i > 0 && hits(e.points[i - 1], p, rect))))
  )
}

// A line that was beside the outgoing reading can outlive the camera
// move. Keep its exact footprint only if it clears the new map by the
// same margin used for a freshly placed caption.
export function clearReadingExit(info, box, extras = []) {
  if (!box?.side || box.docked || box.opening || box.slot || box.outlet ||
      !info.settled || info.mode || info.scene || info.covered || info.world.previewFocus ||
      !(info.captionHeight >= 62)) return false
  const pad = Math.round(box.font * .36)
  return !extras.some(rect => collides(box, rect, pad)) &&
    !voiceOverlap(info, { ...box, w: box.w + 2 * pad, h: box.h + 2 * pad })
}

// A speech line belongs to the projected object. Reserve the two-line
// footprint before the first syllable, so its length never moves the anchor.
function besidePoint(info, extras, font, edge, space) {
  const { world, mode, view, width, height, captionHeight, scale, scene } = info
  if (info.settled === false || mode?.fit || mode?.region || mode?.anchor ||
      (mode && !mode.focusId) || info.covered) return
  const id = info.focusId || mode?.focusId || world.activeId
  const point = world.byId?.get(id) || world.nodes.find(n => n.id === id) || world.nodes.find(n => n.opening)
  if (!point && !scene?.reading) return
  const anchor = scene?.reading?.bounds || {
    x: width / 2 + (point.x - view.x) * scale,
    y: height / 2 + (point.y - view.y) * scale,
    w: point.w * scale,
    h: point.h * scale,
  }
  if (anchor.x < 0 || anchor.x > width || anchor.y < 0 || anchor.y > height) return
  const gap = Math.max(10, Math.ceil(font * 0.76))
  const padding = Math.round(font * 0.36)
  const left = anchor.x - anchor.w / 2
  const top = anchor.y - anchor.h / 2
  const limit = height + captionHeight - 3
  const h = font * 3.6
  // Stay on the same side when switching from a title to a numbered list.
  // Prefer below, then a side with free space, and only then above.
  for (const side of ['below', 'right', 'left', 'above']) {
    for (const length of [20, 16, 12]) {
      const columns = Math.min(length, Math.floor(space / font - 2.5))
      if (columns < 9) continue
      const w = (columns + 2.5) * font
      const beside = side === 'left' || side === 'right'
      const x = beside
        ? anchor.x + (side === 'left' ? -1 : 1) * ((anchor.w + w) / 2 + gap)
        : clamp(point?.opening ? anchor.x : left + w / 2, edge + w / 2, width - edge - w / 2)
      const y = beside ? clamp(anchor.y, edge + h / 2, limit - h / 2)
        : side === 'below' ? top + anchor.h + gap + h / 2 : top - gap - h / 2
      if (x - w / 2 < edge - 0.01 || x + w / 2 > width - edge + 0.01 ||
          y - h / 2 < edge || y + h / 2 > limit) continue
      const b = { x, y, w, h, columns, font, lines: 2, side }
      if (extras.some(o => collides(b, o, padding))) continue
      const padded = { ...b, w: w + 2 * padding, h: h + 2 * padding }
      if (voiceOverlap(info, padded)) continue
      return point?.opening ? { ...b, opening: true } : b
    }
  }
}

// Use CSS pixels of this display, including its reserved strip exactly once.
// The map zoom and the current utterance never enter this calculation.
function projectionType(width, fullHeight) {
  return Math.max(16, Math.round(Math.min(width / 52, fullHeight / 30, Math.max(32, width / 60))))
}

// The page has its own measured outlet after its controls and QR inset.
// Centre the whole measure, leaving its first glyph in a fixed column.
export function voiceOutlet(page, width, height) {
  const preferred = projectionType(page.width, page.height)
  const font = Math.min(preferred, Math.floor(height / 3.7), Math.floor(width / 8.8))
  if (font < 16) return null
  const columns = Math.min(28, Math.floor(width / font - 2.8))
  if (columns < 6) return null
  return { x: width / 2, y: height / 2, w: (columns + 2.5) * font, h: 3.6 * font,
    font, columns, lines: 2, docked: true }
}

// Two fixed lines first. A floating panel can leave a gap that is neither
// centred nor flush with an edge. Use the widest useful measure in that gap.
function reservedLine(width, height, lane, preferred, edge, extras) {
  const normal = Math.min(preferred, lane >= 62 ? Math.floor((lane - 4) / 3.6) : Math.floor((lane - 8) / 1.85))
  const sizes = new Set([normal, Math.max(16, Math.floor(normal * 0.85))])
  if (lane >= 62) {
    for (const font of sizes) {
      const box = fit(font, 2, height + lane / 2)
      if (box) return box
    }
  }
  for (const font of sizes) {
    const inset = 4 + 1.85 * font / 2
    const box = fit(font, 1, height + inset) || fit(font, 1, height + lane - inset)
    if (box) return box
  }

  function fit(font, lines, y) {
    const h = (lines === 2 ? 3.6 : 1.85) * font
    const pad = Math.max(4, Math.ceil(font * 0.15))
    const blocked = extras.filter(o => 2 * Math.abs(y - o.y) < h + o.h + 8)
      .map(o => [o.x - o.w / 2 - pad, o.x + o.w / 2 + pad])
      .sort((a, b) => a[0] - b[0])
    let best, start = edge
    for (const [left, right] of [...blocked, [width - edge, width]]) {
      const end = Math.min(width - edge, left)
      const columns = Math.min(28, Math.floor((end - start) / font - 2.5))
      if (columns >= 6) {
        const w = (columns + 2.5) * font
        const x = clamp(width / 2, start + w / 2, end - w / 2)
        if (!best || columns > best.columns ||
            (columns === best.columns && Math.abs(x - width / 2) < Math.abs(best.x - width / 2)))
          best = { x, y, w, h, font, columns, lines, docked: true }
      }
      start = Math.max(start, right)
      if (start >= width - edge) break
    }
    return best
  }
}

// Work in projected pixels. No zoom, reading or layout decision consumes
// caption text or audio. A fixed footprint avoids jumping as words arrive.
export function voicePosition(info, extras = []) {
  const { world, view, mode, width, height, scale, scene, captionHeight = 0 } = info
  // 38px holds one 16px line (1.85em) plus two 4px clearances.
  const reserved = captionHeight >= 38
  const preferred = reserved
    ? projectionType(width, height + captionHeight)
    : Math.round(clamp(Math.min(width / 64, (height + captionHeight) / 33), 16, 32))
  const edge = Math.max(8, preferred * 0.65)
  const space = width - 2 * edge
  if (space < 7 * preferred || height < 3 * preferred) return null
  if (reserved) {
    // When the title is the only mark, speech is the main content. Give it
    // the larger size only if the whole, centred two-line footprint still
    // clears the map and presenter tools. Never shrink the word budget.
    if (captionHeight >= 62 && world?.narration && world.simpleMotion && !world.bridge &&
        world.nodes?.length === 1 && world.nodes[0].opening && !mode && !world.previewFocus &&
        !scene?.reading) {
      const titleSize = Math.min(48, Math.floor(width / 25), Math.round(preferred * 1.5))
      if (titleSize > preferred) {
        const inset = Math.max(edge, titleSize * 0.65)
        const start = besidePoint(info, extras, titleSize, inset, width - inset * 2)
        if (start?.opening && start.side === 'below' && start.columns === 20) return start
      }
    }
    const near = captionHeight >= 62 && besidePoint(info, extras, preferred, edge, space)
    if (near) return near
    const dock = reservedLine(width, height, captionHeight, preferred, edge, extras)
    if (dock) return dock
    // A covered or moving surface does not have reliable world-space gaps.
    if (info.covered || info.settled === false || (mode && !mode.focusId)) return null
  }
  const focusId = info.focusId || mode?.focusId || mode?.anchor?.primaryId || world.activeId
  const center = { x: width / 2, y: height * 0.46, w: 0, h: 0 }
  let anchor = center
  let far
  const obstacles = scene?.gutter ? [...extras, scene.gutter] : [...extras]
  const frame = { x: width / 2, y: height / 2, w: width, h: height }
  function project(n) {
    const b = {
      x: width / 2 + (n.x - view.x) * scale,
      y: height / 2 + (n.y - view.y) * scale,
      w: n.w * scale,
      h: n.h * scale,
    }
    if (!collides(frame, b, 0)) return
    obstacles.push(b)
    if ((n.id && n.id === focusId) || n.opening) anchor = b
  }
  if (scene?.reading) {
    anchor = scene.reading.bounds
    obstacles.push(anchor)
  } else {
    for (const n of world.nodes) project(n)
    for (const e of world.wires) if (e.caption) project(e.caption)
  }
  // A dense branch may have just a narrow gutter. Try a slightly smaller
  // two-line setting before losing the previous clause and its corrections.
  for (const [cols, lines, compact] of [
    [18, 2],
    [13, 2],
    [18, 2, true],
    [13, 2, true],
    [16, 1],
    [9, 1],
  ]) {
    const font = compact ? Math.max(16, Math.floor(preferred * 0.85)) : preferred
    const pad = Math.max(5, font * 0.38)
    const gap = lines === 1 || compact ? pad + 1 : font * 1.08
    const columns = Math.min(cols, Math.floor(space / font - 2.5))
    const w = (columns + 2.5) * font,
      h = (lines === 1 ? 1.85 : 3.7) * font
    if (h > height - 2 * edge) continue
    let best,
      cost = Infinity
    function offer(x, y) {
      const b = {
        x: clamp(x, edge + w / 2, width - edge - w / 2),
        y: clamp(y, edge + h / 2, height - edge - h / 2),
        w,
        h,
      }
      const dx = Math.abs(b.x - anchor.x),
        dy = b.y - anchor.y
      const score = Math.hypot(dx, dy) + (dy < 0 ? font * 0.85 : 0) + dx * 0.25
      if (score >= cost || obstacles.some((o) => collides(b, o, pad))) return
      if (reserved && voiceOverlap(info, { ...b, w: w + 2 * pad, h: h + 2 * pad })) return
      best = b
      cost = score
    }
    // The numbered notes may switch from two lines to four while a
    // sentence is still being spoken. Reserve the same baseline for both.
    if (scene?.reading && !captionHeight && lines === 2 && Number.isFinite(scene.reading.captionY)) {
      offer(scene.map.x, scene.reading.captionY)
      if (best) return { ...best, font, columns, lines }
    }
    for (const b of [anchor, ...obstacles, frame]) {
      const dy = (b.h + h) / 2 + gap,
        dx = (b.w + w) / 2 + gap
      for (const x of [anchor.x, b.x, b.x - dx, b.x + dx]) {
        offer(x, b.y + dy)
        offer(x, b.y - dy)
      }
      for (const y of [anchor.y, b.y]) {
        offer(b.x + dx, y)
        offer(b.x - dx, y)
      }
    }
    // A narrow one-line space beside this clause is preferable to
    // skipping over a second card to the far side of the map.
    if (best && scene && !scene.reading && lines === 2 && cost > anchor.h / 2 + font * 7) {
      far ??= { ...best, font, columns, lines }
      continue
    }
    if (best) return { ...best, font, columns, lines }
  }
  if (far) return far
  // An extreme manual crop can fill every pixel with a single formula.
  // Let that crop own the screen instead of covering its contents.
  return null
}
