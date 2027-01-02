import { artWithheld, numericPoint, sourceOnly } from './intent.js'
import { inkSubject, literalSubject, penCatalog, playfulInk, spreadDrawing } from './library.js'
import { branchPoints } from '../fieldIndex.js'
import { disputed, isQuestion, unreliable } from '../statementChecks.js'
import { localBookmarks } from './directorySpace.js'
import { compactDirectory } from './directoryMarks.js'

// These are wayfinding cues, never a second summary. Read the same approved
// captions as the open directory. No transcript, source, or off-page lookup.
const words = typeof Intl.Segmenter === 'function' && new Intl.Segmenter('zh', { granularity: 'word' })
const filler =
  /^(?:我们|他们|你们|大家|自己|别人|那个|这个|这样|那样|这些|那些|什么|怎么|那么|现在|这里|那里|所有|另外|进行|一下|开始|已经|刚才|之前|之后|今天|明天|昨天|所以|比较|还是|然后|但是|就是|其实|因为|可以|还有|需要|觉得|只是|知道|一个|一些|一切|里面|时候|上面|下面|出来|出来了|终于|发现|东西|有个|一点|那种|这种|非常|看到|说到|能够|一定|起来|很多|上次|那家|这家|附近|到处|很快|刚好|足够|准备|采取|发生|剩下|考虑|经过|常常|这边|大多|刚刚|过来|过去|回去|以来|正在|使用|了解|完成|接着|提出|the|that|here|there|and|but|from|with|this|your|our|for|have|are|you|was|were|some|just|has|can|will|now|then|into|all)$/iu
const amount =
  /[零一二三四五六七八九十百千万亿两〇]+(?:元|块|钱|万|亿|折|吨|个|千克|公斤|小时|分钟|秒|度|米|美元|份|人|年|月|日|天|项|倍|分之)|[０-９0-9]/u
const subject =
  /^(?:第[一二三四五六七八九十]|我|你|他|她|它|这[个种些里边项]|那[个种些里边项]|大家|如果|至于|后来|刚刚|前面|以下|下边|当时|往往|正在|必须|应该|想要|都是|无论|已经|然后|非常|一下|最后|发现|最好|有点|比如|可以|觉得|能否|还有|经常|刚好|通常|刚才|通过|大约|直接|目前|一些)/u
const particle =
  /^(?:[的着了过在地是会有将来也都还正又则或和去再要为把并及等于给因很可让但而从到才能与向对上里下一拥做们用以被由原哪就好更比最得吗呢呀吧啊便仅请后前怕某刚按拿想成]|正要)$/u
const ending =
  /^(?:者|师|员|家|馆|站|店|室|厂|局|院|机|器|社|界|团|城|园|系|课|组|队|车|书|板|区|部|厅|房|箱|包|卡|船|手|图|纸|片|层|会所|水|油|粉|鞋|服|帽|瓶|杯|网|管|球|杆|笔|灯|盘|架|轮|塔|壶)$/u
// A bookmark should identify a thing. ICU also yields standalone counts,
// ordinals and determiners. Never show one as the title of its whole branch.
// Anchor both ends so that e.g. an instrument with a numeral in its name
// remains a valid literal subject.
const countOnly =
  /^(?:第|近|约|共|有|数|好)?[零〇一二三四五六七八九十百千万亿几两]+(?:多|余|左右|以上|以下)?$/u
const counted =
  /^(?:(?:第|某|[这那上下前后]|好)?[零〇一二三四五六七八九十百千万亿几两]+|[每某这那多]|[上下前后这那]几)[台片支头张本段个所种名只串座组辆条双次家份点间把位排副块队对些杯层套步样件项天边周句页轮首米阵批类处期款回届笔盒节章场][多余]?$/u
const fragment =
  /^(?:[上下前后](?:个|次|页|条|届|章|节|段|一代)|若干|更多|更少|大量|少量|很多|几个|以上|以下|左右|好几|第几|各自|总共|其中|以及)$/u
const vagueCount = word => countOnly.test(word) || counted.test(word) || fragment.test(word)
const unit = /^(?:[\p{Script=Han}]{2,7}|[a-zA-Z]{2,10})$/u
const sensitive =
  /[?？…“”‘’「」『』《》<>@#:/\\_~—]|不|没有|未曾|从未|没能|别再|并非|撤[销消回]|假如|否定|禁止|错误|转述|提问|据称|传闻|保密|私密|删掉|隐去|打码|(?:^|\s)(?:not|never|no|without|avoid|if|maybe|cancelled|private)(?=\s|$)/iu
const measure = (s) => [...s].reduce((sum, c) => sum + (/[a-z]/u.test(c) ? 0.7 : 1), 0)
const count = (s, box) => measure(s) * box.size <= box.w - 8
function excluded(text) {
  return (
    !text ||
    text.length > 160 ||
    /[\p{Cf}\p{Cc}]/u.test(text) ||
    sourceOnly(text) ||
    numericPoint(text) ||
    sensitive.test(text) ||
    amount.test(text) ||
    unreliable.test(text) ||
    disputed.test(text) ||
    isQuestion(text)
  )
}

// On a tiny map the numbered branch may contain an illustration from a
// different sentence. A location cue must refer to the point itself. Give
// a short, complete public line first choice of a vacant shelf. Allow one
// break at a real word boundary, never a prefix or a fitted-down title.
function quoteLines(label) {
  const text = label.replace(/[。！]$/u,'')
  if (!/^[\p{Script=Han}]{3,14}$/u.test(text) || excluded(label) || vagueCount(text) || filler.test(text)) return
  const breaks = words && Array.from(words.segment(label), ({ index }) => index)
    .filter(i => i >= 2 && i <= text.length - 2)
    .sort((a,b) => Math.abs(a*2-label.length) - Math.abs(b*2-label.length))
  const at = breaks?.[0]
  return at ? [label.slice(0,at), label.slice(at)] : [label]
}

function candidates(text, box, subjectWord) {
  if (excluded(text)) return []
  if (unit.test(text) && !filler.test(text) && !vagueCount(text) && count(text, box))
    return [{ word: text, score: 6 }]
  if (!words) return []
  const parts = Array.from(words.segment(text))
  const options = new Map()
  function tryWord(word, index, confidence = 0) {
    if (
      !unit.test(word) ||
      filler.test(word) ||
      vagueCount(word) ||
      subject.test(word) ||
      (word.length >= 3 && /(?:上|里|中|下|旁|内|外)$/u.test(word)) ||
      !count(word, box) ||
      /[的了着与和并及也从是会能要把被将到得]$/u.test(word)
    )
      return
    // Never detach a qualifier, sign, unit, model suffix or part of a URL.
    const left = text.slice(0, index).trimEnd(),
      right = text.slice(index + word.length).trimStart()
    if (
      /[０-９.·+\-−%％¥￥$]$/u.test(left) ||
      /^[０-９·+\-−%％¥￥$]/u.test(right) ||
      /^\.[a-zA-Z\d]/u.test(right) ||
      /[零一二三四五六七八九十百千万亿两〇]$/u.test(left)
    )
      return
    // Prefer a complete object after a possessive or a verb, then a subject.
    // Inflected words and single-character suffixes belong together.
    const value =
      Math.min(4, measure(word)) +
      confidence +
      (subjectWord && word === subjectWord ? 3 : 0) +
      (/[的了是把将由给对与为于向用从]$/u.test(left) ? 1.7 : 0) +
      (/^[在是正将们也都与按需有能会可应]/u.test(right) ? 1.1 : 0) +
      (/^(?:[，,。！!；;]|$)/u.test(right) ? 0.85 : 0) -
      (/^[着了起来下去过]/u.test(right) ? 1.3 : 0)
    if ((options.get(word) || 0) < value) options.set(word, value)
  }
  // The renderer may have a complete noun that ICU split into syllables.
  // Prefer its literal form when both boundaries are real and it still fits.
  let start = -1,
    stop = -1
  if (subjectWord && unit.test(subjectWord)) {
    const offset = text.indexOf(subjectWord)
    const end = offset + subjectWord.length
    if (
      parts.some((p) => p.index === offset) &&
      (end === text.length || parts.some((p) => p.index === end)) &&
      !parts.some((p) => p.index === end && ending.test(p.segment))
    ) {
      start = offset
      stop = end
      tryWord(subjectWord, offset)
    }
  }
  for (const [i, { isWordLike, segment, index }] of parts.entries()) {
    if (!isWordLike || particle.test(segment) || (index >= start && index < stop)) continue
    const next = parts[i + 1]
    if (next?.index === start) {
      tryWord(segment, index)
      continue
    }
    if (next?.isWordLike && ending.test(next.segment) && !particle.test(next.segment)) {
      if (segment.length > 1 || !parts[i - 1]?.isWordLike || particle.test(parts[i - 1].segment))
        tryWord(segment + next.segment, index, 1.1)
      continue
    }
    if (
      segment.length === 1 &&
      next?.isWordLike &&
      next.segment.length === 1 &&
      !particle.test(next.segment) &&
      (!parts[i + 2]?.isWordLike ||
        /^(?:的|是|在|已经|需要|必须|可以|能够|正在)$/u.test(parts[i + 2].segment))
    )
      tryWord(segment + next.segment, index, 0.7)
    tryWord(segment, index)
  }
  return Array.from(options, ([word, score]) => ({ word, score }))
}
const overlap = (a, b) =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 1 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + 1

// The narrow map can still have generous space outside its bounding box.
// Share the exact same eligibility checks for in-card words and margin tabs.
function* publishedNotes(world, layout, rows) {
  const seen = new Set(),
    repeated = new Set()
  for (const n of world.nodes) {
    if (seen.has(n.id) || n !== world.byId.get(n.id)) repeated.add(n.id)
    seen.add(n.id)
  }
  const present = new Set()
  for (const row of rows) {
    if (!layout.rows.includes(row) || repeated.has(row.mark) || !seen.has(row.mark)) continue
    for (const { id, label, evidence } of branchPoints(world, row)) {
      const n = world.byId.get(id)
      if (
        !row.members.includes(id) ||
        present.has(id) ||
        !seen.has(id) ||
        !seen.has(n.owner) ||
        (n.inside && !seen.has(n.inside)) ||
        repeated.has(id) ||
        repeated.has(n.owner) ||
        repeated.has(n.inside) ||
        evidence ||
        n.formula ||
        n.artSlot ||
        n.manual ||
        n.mark ||
        n.annotation ||
        n.variable ||
        n.listPart ||
        n.actorId ||
        n.paperBlank ||
        n.generated ||
        n.sceneLabel ||
        n.image ||
        artWithheld(n) ||
        n.role === 'question' ||
        (n.performance && (artWithheld(n.performance) || n.performance.action === 'revise'))
      )
        continue
      present.add(id)
      yield { row, n, id, label }
    }
  }
}

// Reuse a published subject only when the complete literal still agrees
// with this card. No transcript or external source can nominate a new stamp.
function approvedCue(n, label) {
  const shot = n.performance
  if (!shot) {
    const { penKey: key, penWord: word } = n
    if (
      key &&
      typeof word === 'string' &&
      word &&
      label.includes(word) &&
      inkSubject(key) &&
      !playfulInk(key) &&
      penCatalog.spokenFor(key).includes(word) &&
      literalSubject(key, label, word)
    )
      return { key, word }
  } else if (
    shot.kind === 'spread' &&
    shot.id === n.id &&
    shot.phrase === label &&
    typeof shot.word === 'string' &&
    shot.word &&
    label.includes(shot.word)
  ) {
    const key = spreadDrawing(shot)?.[0]
    if (key && !playfulInk(key)) return { key, word: shot.word }
  }
  return {}
}

// A measured card is not necessarily illustrated. Use the same reservation
// for in-card words and for numbered tabs, including a bare spread.
function reservesPicture(n, scale) {
  if (Math.min(n.w, n.h) * scale < 28) return false
  const shot = n.performance
  return n.penKey || (shot?.kind === 'spread' &&
    (!shot.picture || (shot.picture !== 'verse' && spreadDrawing(shot))))
}

export function directoryWords(world, layout, rows, pins = [], locators = []) {
  if (
    !world.simpleMotion ||
    world.bridge ||
    world.engineVersion !== 2 ||
    layout.hidden ||
    !(layout.scale > 0)
  )
    return []
  const { map, height, scale, type } = layout
  const blocked = []
  for (const p of [...pins, ...locators]) {
    // Include a displaced leader line, not just its endpoint.
    const { x, y } = p.origin || p
    blocked.push({
      x: (p.x + x) / 2,
      y: (p.y + y) / 2,
      w: Math.abs(p.x - x) + (p.w || 2 * p.radius),
      h: Math.abs(p.y - y) + (p.h || 2 * p.radius),
    })
  }
  const choices = [],
    frequency = new Map()
  for (const { row, n, id, label } of publishedNotes(world, layout, rows)) {
    const w = n.w * scale,
      h = n.h * scale
    const size = Math.min(Math.floor((h - 4) / 1.13), Math.max(14, Math.ceil(type * 0.86)))
    if (size < Math.max(14, Math.round(type * 0.69)) || w < size * 2 + 8) continue
    // Preserve any miniature already on screen. A missing picture never
    // grants permission to look for a different one during a visit.
    if (reservesPicture(n, scale)) continue
    const x = map / 2 + (n.x - world.extent.x) * scale,
      y = height / 2 + (n.y - world.extent.y) * scale
    const box = { x, y, w, h, size }
    if (
      ![x, y, w, h, size].every(Number.isFinite) ||
      x - w / 2 < 0 ||
      x + w / 2 > map ||
      y - h / 2 < 0 ||
      y + h / 2 > height
    )
      continue
    const terms = candidates(label, box, approvedCue(n, label).word)
    if (!terms.length) continue
    for (const { word: term } of terms) frequency.set(term, (frequency.get(term) || 0) + 1)
    choices.push({ id, box, terms, tone: (row.number - 1) % 4 })
  }
  const captions = [],
    used = new Set()
  for (const { id, box, terms, tone } of choices) {
    const rank = ({ word, score }) => score / Math.sqrt(frequency.get(word))
    terms.sort((a, b) => rank(b) - rank(a))
    for (const { word } of terms) {
      if (used.has(word)) continue
      const slot = {
        x: box.x,
        y: box.y,
        w: Math.ceil(measure(word) * box.size) + 6,
        h: Math.min(Math.floor(box.h) - 2, Math.ceil(box.size * 1.32)),
      }
      if (blocked.some((b) => overlap(b, slot))) continue
      captions.push({ id, word, ...slot, size: box.size, tone })
      used.add(word)
      blocked.push(slot)
      break
    }
  }
  return captions
}

function bookmarkable(n, label, world) {
  const shot = n.performance
  return !n.paired && !n.manual && !n.cover && !artWithheld(world.byId.get(n.owner)) &&
    (!n.inside || !artWithheld(world.byId.get(n.inside))) &&
    (!shot || (!shot.manual && !shot.cover && !shot.live &&
      (!shot.phrase || shot.phrase === label) && (!shot.word || label.includes(shot.word))))
}

// Pointer and keyboard activations must still name this point on this
// page. A late correction can invalidate a stamp without changing its id.
export function bookmarkTarget(world, layout, rows, tab) {
  if (!world.simpleMotion || world.bridge || world.engineVersion !== 2 || layout.hidden ||
      !rows.includes(tab.row) || !tab.word) return
  for (const { id, n, label } of publishedNotes(world, layout, [tab.row])) {
    if (id !== tab.id || label !== tab.label || !label.includes(tab.word) || !bookmarkable(n, label, world))
      continue
    if (tab.ink) {
      const cue = approvedCue(n, label)
      if (cue.key !== tab.ink || cue.word !== tab.word) return
    }
    return { id, mark:tab.row.mark }
  }
}

// For a tall map the miniatures can be smaller than a single readable word.
// Use the vacant margins for numbered bookmarks, never put an extra edge
// through the map. A bookmark goes directly to the point it quotes.
export function directoryTabs(world, layout, rows, pins = [], locators = [], captions = [], compact, orientation) {
  if (!world.simpleMotion || world.bridge || world.engineVersion !== 2 || layout.hidden || !pins.length)
    return []
  const { height, map, scale, type } = layout
  const free = (map - world.extent.w * scale) / 2
  const size = Math.max(14, Math.round(type * 0.82))
  // A mixed map can hold several words but no picture and no outer
  // margin. In that case only try to recover the two orientation marks.
  // Keep every word, miniature and target in its existing place.
  const margin = Math.floor(free - 12)
  // For callers that do not request compact paint, keep its tiny cards
  // intact. The mounted map already provides this measurement.
  const waypoints = margin < 5.1 * size && !(compact ?? compactDirectory(world, layout))
  const local = compact || waypoints
  const width = Math.min(local ? map - 8 : margin, Math.round(size * 8))
  if (
    ![height, map, scale, width, size].every(Number.isFinite) ||
    scale <= 0 ||
    width < 5.1 * size ||
    height < 7 * size
  )
    return []
  const numbered = new Set(pins.map((p) => p.row))
  const printed = new Set(captions.map((c) => c.id))
  const candidatesByRow = new Map()
  const covered = new Set()
  const frequencies = new Map()
  for (const { n, row, id, label } of publishedNotes(world, layout, rows)) {
    if (!numbered.has(row) || !Number.isSafeInteger(row.number) || row.number < 1) continue
    if (waypoints && !row.current && !row.previous) continue
    if (printed.has(id) || (local ? reservesPicture(n, scale) : Math.min(n.w, n.h) * scale >= 28)) {
      covered.add(row)
      continue
    }
    if (!bookmarkable(n, label, world)) continue
    // No second art selection here. The note and the exact word both
    // have to remain public. Never reuse a sticker as evidence.
    const guide = compact && ['current','previous'].find(k =>
      row[k] && orientation?.[k]?.id === id && orientation[k].label === label)
    const { key: ink, word: subject } = approvedCue(n, label)
    const terms = candidates(label, { w: width - size * 1.6, size }, subject)
    const lines = guide && quoteLines(label)
    if (lines) terms.unshift({ word: label, score: 1, lines })
    if (!terms.length) continue
    if (!candidatesByRow.has(row)) candidatesByRow.set(row, [])
    for (const { word, score, lines } of terms) {
      frequencies.set(word, (frequencies.get(word) || 0) + 1)
      candidatesByRow.get(row).push({
        word,
        score,
        id,
        label,
        guide, lines, ink: !lines && word === subject ? ink : null,
        x: map / 2 + (n.x - world.extent.x) * scale,
        home: height / 2 + (n.y - world.extent.y) * scale,
        left: n.x < world.extent.x,
      })
    }
  }
  const blocks = [...pins, ...locators].map((p) => {
    const { x, y } = p.origin || p
    return {
      x: (p.x + x) / 2,
      y: (p.y + y) / 2,
      w: Math.abs(p.x - x) + (p.w || 2 * p.radius),
      h: Math.abs(p.y - y) + (p.h || 2 * p.radius),
    }
  })
  const tabs = []
  const used = new Set(captions.map((c) => c.word))
  const rank = (t) => (t.score + (t.ink ? 7 : 0)) / Math.sqrt(frequencies.get(t.word))
  const priority = (row) => (row.current ? 2 : row.previous ? 1 : 0)
  const entries = []
  const emphasis = t => t.guide ? (t.guide === 'current' ? 4 : 2) + Number(!!t.lines) : 0
  for (const [row, pool] of candidatesByRow) {
    const options = covered.has(row) ? pool.filter(t => t.guide) : pool
    if (!options.length) continue
    options.sort((a, b) => emphasis(b) - emphasis(a) || rank(b) - rank(a))
    entries.push([row, options])
  }
  entries.sort(
    ([a, u], [b, v]) => priority(b) - priority(a) || rank(v[0]) - rank(u[0]) || a.number - b.number,
  )
  if (local) return localBookmarks(world, layout, entries, pins, locators, captions, size)
  for (const [row, options] of entries) {
    if (tabs.length >= 18) break
    const pick = options.find((t) => !used.has(t.word))
    if (!pick || !Number.isFinite(pick.home) || pick.home < 0 || pick.home > height) continue
    const h = Math.round(size * (pick.ink ? 3.9 : 2.1))
    const bottom = height - h / 2 - Math.max(7, size * 0.8)
    const anchor = Math.min(bottom, Math.max(h / 2 + 6, pick.home))
    const shifts = [0]
    for (let i = 1; i <= 9; i++) {
      const amount = i * size * 0.55
      if (amount > height * 0.27) break
      shifts.push(-amount, amount)
    }
    let cell
    for (const offset of shifts) {
      const y = anchor + offset
      if (y - h / 2 < 5 || y > bottom) continue
      for (const left of [pick.left, !pick.left]) {
        const x = left ? 5 + width / 2 : map - 5 - width / 2
        const box = { x, y, w: width, h }
        if (blocks.some((b) => overlap(b, box))) continue
        cell = box
        break
      }
      if (cell) break
    }
    if (!cell) continue
    blocks.push({ ...cell, h: h + 5 })
    used.add(pick.word)
    tabs.push({ ...cell, size, id: pick.id, word: pick.word, ink: pick.ink, label:pick.label, row })
  }
  return tabs.sort((a, b) => a.row.number - b.row.number)
}

// If the miniature is unreadable and both margins are full, a wide enough
// title can keep its own ink mark. Never borrow a sibling's noun. Leave
// room for the number, detail button and a full line of unabridged text.
export function directoryBadges(world, layout, rows, pins, tabs, captions) {
  const result = new Map()
  const { scale, room, type, across, line } = layout
  if (
    !world.simpleMotion ||
    world.bridge ||
    world.engineVersion !== 2 ||
    layout.hidden ||
    ![scale, room, type, across, line].every((n) => Number.isFinite(n) && n > 0) ||
    line < type * 2.9
  )
    return result
  const visible = new Set(pins.map((p) => p.row))
  const marked = new Set(tabs.filter((t) => t.shape !== 'word' && !t.lines).map((t) => t.row))
  const seen = new Set(captions.map((c) => c.id))
  for (const { row, n, id, label } of publishedNotes(world, layout, rows)) {
    if (
      !visible.has(row) ||
      marked.has(row) ||
      result.has(row) ||
      row.evidence ||
      n.paired ||
      n.cover ||
      n.manual ||
      seen.has(id) ||
      Math.min(n.w, n.h) * scale >= 28
    )
      continue
    // Even a short label may contain long unbreakable tokens or amounts.
    // Only the literal note used as the navigation title can be stamped.
    if (
      label !== row.label ||
      row.id !== id ||
      !/^[\p{Script=Han}。！，、]+$/u.test(label) ||
      ([...label].length + 8.3) * type > (room - type) / across
    )
      continue
    const { key, word } = approvedCue(n, label)
    if (key && candidates(label, { size: type, w: room }, word).some((c) => c.word === word))
      result.set(row, key)
  }
  return result
}

// A branch can be too small to contain even a two-character label. Its
// unscaled reading list may repeat a *mounted* drawing beside its own words.
// No sibling lookup, private material, second search or animation.
export function detailDrawings(world, layout, row) {
  const allowed = new Map()
  if (!row || !world.simpleMotion || world.bridge || world.engineVersion !== 2 || layout.hidden ||
      !layout.rows.includes(row)) return allowed
  for (const { id, n, label } of publishedNotes(world, layout, [row])) {
    if (!bookmarkable(n, label, world) || n.allowArt === false || n.live || n.paperProof ||
        n.paperSober || n.paperQuiet || n.paperBlank || excluded(label) ||
        (n.detail && (typeof n.detail !== 'string' || n.detail.replace(/[。.!！]$/u,'') !== label.replace(/[。.!！]$/u,'')))) continue
    const { key, word } = approvedCue(n, label)
    if (!key || !word || label.indexOf(word) !== label.lastIndexOf(word)) continue
    allowed.set(id, { key, word })
  }
  return allowed
}
