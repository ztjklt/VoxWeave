import { hits } from './fieldWires.js'
import { headingTerms } from './engine/publicTerms.js'
import { liveSourceSafe, captionAfterCondition } from './motion/album.js'
import { revisionSignal, conditionSignal } from './motion/cadence.js'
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
  const blocked = new WeakSet()
  const followingTurn = new WeakMap()
  let current,
    session,
    enabled = false,
    connected = false,
    publicScreen = false,
    remoteBlocked
  let visibleUntil = 0,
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
  }
  function clear(reason) {
    followingChinese = false
    if (current) blocked.add(current)
    if (visibleUntil) publish({ clear: true }, { reason })
    visibleUntil = 0
    current = null
  }
  return {
    timing,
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
    configure(id, allowed, project = true) {
      if (id !== session || enabled !== allowed || publicScreen !== project)
        clear(id !== session ? 'session' : 'permission')
      publicScreen = project
      session = id
      enabled = allowed
    },
    connect(active) {
      connected = active
      remoteBlocked = current
    },
    clear,
    // A semantic update of the preceding final can arrive during a new
    // draft. Record only object identity, never the previous words or id.
    follows(token, record) {
      if (enabled && record?.recorded && token) followingTurn.set(record, token)
    },
    retirePrevious(record) {
      if (!enabled || !current || blocked.has(current) || followingTurn.get(record) !== current)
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
      if (!enabled || blocked.has(token)) {
        blocked.add(token)
        return
      }
      if (current !== token) {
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
  /[二三四五六七八九十百千万两〇\d]|(?:周|星期)[日天]/u.test(word)
// Keep the sign and qualifier inside the same accent as the amount.
// A line break between "不是" or a minus sign and the number reverses
// its meaning for a viewer catching only the last row.
const quantity =
  /(?:(?:并非|不是|不超过|不到|至少|至多|超过|大约|约)\s*)?(?:(?<!\d)[+＋−－负-]\s*|零下)?[¥￥$]?(?:\d+(?:[.,:]\d+)*|[零一二三四五六七八九十百千万亿两〇]+(?:点[零一二三四五六七八九〇]+)?)(?:\s*[%％万亿])?(?:\s*(?:多?(?:公顷|亩|条|棵|块钱?|美元|欧元|港元|元)|摄氏度|度|个人|人次|分钟|小时|公里|天|人|个|座|场|点|年|月|日|米|秒|页|次|家|岁))?/u
const fixedPhrase =
  /[甲乙丙丁戊己庚辛壬癸]馆|(?:并未|没有|不再|尚未|不能|不要|不会|未能|不是|并非|暂不|还没|不应|已经|已|未|没|不)?(?:取消|开放|举办|确定|开始|通过|结束|签约|公布|完成|改期|延期|推平|填平|填埋|补种|保留|砍掉|拆迁)|(?:周|星期)[日天一二三四五六]/u
const protectedWord = new RegExp(
  [fixedPhrase, quantity, revisionSignal, conditionSignal].map((p) => p.source).join('|'), 'gu',
)
const pause = /^[，、。！？：；,.!?…）”」]/u
const sizeOf = (word) =>
  Array.from(word).reduce(
    (n, c) => n + (/[MW@%]/.test(c) ? 1 : /[A-Z]/.test(c) ? 0.78 : /[\x20-\x7e]/.test(c) ? 0.61 : 1),
    0,
  )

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
  let beat = 0
  const lines = visible.map((line) => line.flatMap((part) => {
    const glyphs = glyphsOf(part.word)
    const stressed = part === accent
    const revision = revisionSignal.test(part.word)
    const amount = /\d|[零一二两三四五六七八九十百千万亿]+(?:多块|块|元|个|人|天|次|小时|分钟|度|米|岁|年)/u.test(part.word)
    const emphasis = !stressed ? null : revision ? 'revision' : amount ? 'amount' : 'word'
    const atomic = amount || revision
    let offset = part.offset, arrivals = 0
    const output = glyphs.map((glyph, index) => {
      const start = offset
      offset += Array.from(glyph).length
      const fresh = start >= change.from && start < change.until && !change.still?.has(start)
      const append = !final && (change.append || start >= change.addedAt)
      const motion = fresh ? (!append ? 'correct' : emphasis || 'reveal') : undefined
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

// Greedy from the start, so appending a syllable never rebalances prior
// lines. Preserve numbers with their units and negations with the verb.
export function voiceLines(text, columns, limit = 2, change) {
  const words = []
  const push = (word) => {
    if (sizeOf(word) > columns - 1) words.push(...glyphsOf(word))
    else words.push(word)
  }
  function phrase(s) {
    if (!s) return
    if (!segmenter) return Array.from(s).forEach(push)
    for (const word of segmenter.segment(s)) push(word.segment)
  }
  const clean = text.replace(/\s+/gu, ' ')
  let index = 0
  for (const match of clean.matchAll(protectedWord)) {
    phrase(clean.slice(index, match.index))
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
  const lines = [[]]
  let used = 0,
    offset = 0
  for (const word of words) {
    const width = sizeOf(word)
    const afterPause = pause.test(lines.at(-1).at(-1)?.word || '')
    if (
      (afterPause && used >= columns * 0.6 && !pause.test(word)) ||
      (used && used + width > columns - (pause.test(word) ? 0 : 1))
    ) {
      lines.push([])
      used = 0
    }
    if (used || word.trim()) {
      lines.at(-1).push({ word, offset })
      used += width
    }
    offset += Array.from(word).length
  }
  const visible = lines.slice(-limit)
  const spans = visible.flat().filter(({ word }) => /[\p{L}\p{N}]/u.test(word))
  const tail = spans.at(-1)
  const accent =
    spans.findLast(({ word }) => emphatic(word)) ||
    spans.findLast(
      ({ word }) =>
        word.length >= 2 && !/^(我们|他们|你们|一下|这个|那个|已经|因为|所以|如果|这里|就是)$/u.test(word),
    )
  return { visible, tail, accent }
}

// Pack backwards so that a final correction never gets split into a single
// orphan syllable by a line break inherited from the previous paragraph.
export function previousLine(text, columns) {
  const parts = voiceLines(text, columns, Infinity).visible.flat()
  let line = ''
  for (const { word } of parts.reverse()) {
    if (sizeOf(word + line) > columns - 1 || (pause.test(word) && sizeOf(line) >= columns / 2)) break
    line = word + line
  }
  return line.trim()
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
  return (
    world.nodes.some((n) => collides(area, n, 1)) ||
    world.wires.some((e) => e.caption && collides(area, e.caption, 1))
  )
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
  // A connector can cross empty paper even where no label is present.
  function crossesLine(b) {
    if (scene?.reading || b.y - h / 2 > height) return false
    const x = view.x + (b.x - width / 2) / scale
    const y = view.y + (b.y - height / 2) / scale
    const dx = (b.w / 2 + padding) / scale
    const dy = (h / 2 + padding) / scale
    const rect = { l: x - dx, r: x + dx, t: y - dy, b: y + dy }
    return world.wires.some(({ points }) =>
      points?.some((p, i) => i > 0 && hits(points[i - 1], p, rect)),
    )
  }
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
      if (voiceOverlap(info, padded) || crossesLine(b)) continue
      return point?.opening ? { ...b, opening: true } : b
    }
  }
}

// Work in projected pixels. No zoom, reading or layout decision consumes
// caption text or audio. A fixed footprint avoids jumping as words arrive.
export function voicePosition(info, extras = []) {
  const { world, view, mode, width, height, scale, scene, captionHeight = 0 } = info
  const preferred = Math.round(clamp(Math.min(width / 64, (height + captionHeight) / 33), 16, 32))
  const edge = Math.max(8, preferred * 0.65)
  const space = width - 2 * edge
  if (space < 7 * preferred || height < 3 * preferred) return null
  if (captionHeight >= 62) {
    const near = besidePoint(info, extras, preferred, edge, space)
    if (near) return near
    // The dock is sized when captions are enabled. It never depends on
    // recognized text or the pan/zoom transform. Avoid transcript and QR
    // panels even when they cover a corner of the reserved strip.
    const font = Math.min(preferred, Math.floor((captionHeight - 4) / 3.6))
    const h = 3.6 * font
    const y = height + captionHeight / 2
    for (const limit of [28, 22, 16, 10]) {
      const columns = Math.min(limit, Math.floor(space / font - 2.5))
      const w = (columns + 2.5) * font
      for (const x of [width / 2, edge + w / 2, width - edge - w / 2]) {
        const box = { x, y, w, h, font, columns, lines: 2, docked: true }
        if (!extras.some((o) => collides(o, box, 4))) return box
      }
    }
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
