// Session-level animation director. The first finalized sentence creates the
// stage ("动画生成"); every later sentence continues that same stage
// ("动画演绎") using the accumulated imagery and previous beat as context.
// Deterministic and zero-cost: every label shown on screen is a literal
// substring of a finalized public sentence, never an invented entity or number.
import { animationPlan, fallbackPlan, numbersOf, pickSubjects, routeOf } from './animation.js'
import { allowEmphasis } from '../src/visuals.js'
import {
  CURIOUS_TAGS,
  SHOCK_TAGS,
  lineartFor,
  companionFor,
  idleLineart,
  idlePlaylist,
  POINTER_ASSET,
} from '../src/lineartArt.js'
import {
  COMPARE_TAGS,
  DUEL_KIND_TAGS,
  duelBackdrop,
} from '../src/duelArt.js'

// A sentence's beat lingers long enough to read its chart, names and notes
// before the idle playlist takes over; short pauses within a sentence do not
// yet trigger the waiting animation.
export const WAIT_AFTER_MS = 4500
export const phases = Object.freeze(['birth', 'evolve', 'waiting'])
export const transitions = Object.freeze([
  'emerge', 'morph', 'pan', 'ink-flow', 'split', 'settle', 'breathe',
  'data-to-reaction', 'reaction-to-data',
])

const CHART_SCENES = new Set(['metric', 'trend', 'comparison', 'flow'])
const PEAK_RE = /震惊|大吃一惊|天哪|不可思议|暴涨|暴跌|崩盘|历史新高|突破/u
const softRe = /不|没|无|非|别|否|未|禁止|拒绝|取消|如果|假如|未必|除非|是否|能否|或许|可能|大概|预计|希望|争取/u
const compareRe = /对比|相比|高于|低于|占比|同比|环比|一边|另一边| versus /iu

// Ordered by specificity: a verb is only ever taken verbatim from the final.
const ACTIONS = [
  { kind: 'record', re: /历史新高|新高|创纪录|突破/u },
  { kind: 'flow', re: /资金回流|回流|流入|流出|传导|转化/u },
  { kind: 'rise', re: /上涨|增长|上升|提高|升至|增至|走高|高于|超过|抬升|反弹/u },
  { kind: 'fall', re: /下跌|下降|回落|减少|降至|低于|下滑|走低|收缩|萎缩/u },
  { kind: 'approve', re: /赞同|同意|认可|非常棒|太棒|支持|赞成|点头|点赞/u },
]

export function stageOf(animation) {
  return CHART_SCENES.has(animation?.scene) ? 'chart' : 'story'
}

// Pure pause detector so the speech sidecar can emit a waiting frame whenever
// the speaker stops for a noticeable beat, without touching finals or transcripts.
export function shouldWait(now, lastAt, waitingSent, enabled = true, waitAfterMs = WAIT_AFTER_MS) {
  return !!(
    enabled &&
    !waitingSent &&
    Number.isFinite(lastAt) &&
    Number.isFinite(now) &&
    now - lastAt >= waitAfterMs
  )
}

// Pull the action word that should actually move on screen ("上涨", "增长",
// "新高", "资金回流", "赞同"). Negation and condition downgrade the motion so
// a hypothetical statement never becomes a confident trend.
export function extractCue(final) {
  const base = String(final || '')
  for (const action of ACTIONS) {
    const hit = base.match(action.re)
    if (!hit) continue
    let kind = action.kind
    if (softRe.test(base) && ['rise', 'fall', 'record'].includes(kind)) kind = 'connect'
    return { verb: hit[0], kind }
  }
  return null
}

// Build a two-sided comparison from literal subject + value pairs. Both labels
// and values must appear verbatim in the finalized sentence.
export function extractComparison(final) {
  const base = String(final || '')
  if (numbersOf(base).length < 2 && !compareRe.test(base)) return null
  const sides = []
  const clauseRe = /([A-Za-z\u4e00-\u9fa5]{1,8}?)(?:增长|上涨|下降|下跌|回落|升至|为|达|是)?\s*([+-]?\d+(?:[.,]\d+)*%?)/gu
  for (const match of base.matchAll(clauseRe)) {
    const label = (match[1] || '').replace(/^[，,。；;、\s]+/, '').trim()
    const value = match[2]
    if (!label || !base.includes(label) || !base.includes(value)) continue
    if (sides.some((s) => s.label === label && s.value === value)) continue
    sides.push({ label, value })
  }
  if (sides.length < 2) return null
  const unique = [...new Map(sides.map((s) => [s.label, s])).values()]
  if (unique.length < 2) return null
  return { left: unique[0], right: unique[1] }
}

// --- Comparison backdrops (新宿决战 line-art) --------------------------------
// Only literal tokens from finalized sentences become side names or note text.
// The primary side (一方) is the main subject being introduced; every other
// named side is 另一方, including in multi-party comparisons.
const STOP_NAMES = new Set([
  '我们', '他们', '你们', '大家', '双方', '两边', '一方', '另一方', '这边', '那边',
  '这个', '那个', '对比', '相比', '优点', '缺点', '优势', '劣势', '结论', '结果',
  '总体', '综合', '主要', '分别', '各自', '什么', '怎么', '如何', '可以', '但是',
  '因为', '所以', '而且', '其实', '如果', '例如', '比如', '还是', '以及',
  '并', '还', '也', '又', '而', '且', '同时', '另外', '此外', '然后', '接着',
  '因此', '于是', '不过', '然而', '今天', '这次', '这里', '现在', '其实',
])
const PRIMARY_SIGNAL = /主要|先说|先看|先介绍|重点介绍|介绍的是|介绍|主角|以.{0,6}为例|一方/u
const LEAD_NOISE = /^(?:并|还|也|又|而|且|同时|另外|此外|然后|接着|以及|再|就|都|把|被|让|在|对|将|从|按)/u
const TRAIL_NOISE = /(?:做|进行|开展|对比|相比|比较|来看|来说|而言|一下|的|是|有|更|最|也|还|都|就|吧|呢)$/u

function cleanName(raw, base) {
  let name = String(raw || '')
    .replace(/^[，,。；;、\s的与和跟在把被为是了]+|[，,。；;、\s的与和跟在把被为是了]+$/gu, '')
    .trim()
  while (TRAIL_NOISE.test(name)) name = name.replace(TRAIL_NOISE, '').trim()
  if (!name || name.length > 8 || /^\d/.test(name) || LEAD_NOISE.test(name)) return ''
  if (STOP_NAMES.has(name) || !base.includes(name)) return ''
  return name
}

function candidateNames(final, context = {}) {
  const base = String(final || '')
  const found = []
  const add = (raw) => {
    const name = cleanName(raw, base)
    if (name && !found.includes(name)) found.push(name)
  }
  // "A的优点…B的缺点…" gives the cleanest literal entity names.
  const possessiveRe = /([\u4e00-\u9fa5A-Za-z]{1,8}?)(?:的|这边)(?:优点|优势|缺点|劣势|长处|短板|好处|不足|强项|亮点)/gu
  for (const match of base.matchAll(possessiveRe)) add(match[1])
  const comparison = context.comparison || extractComparison(base)
  if (comparison) {
    add(comparison.left?.label)
    add(comparison.right?.label)
  }
  for (const subject of context.subjects || []) add(subject)
  const introRe = /(?:主要介绍|重点介绍|先介绍|先说|先看|介绍的是|介绍)\s*([\u4e00-\u9fa5A-Za-z0-9]{1,8}?)(?=[，,。；;、的与和对比相比]|$)/gu
  for (const match of base.matchAll(introRe)) add(match[1])
  // "A和B对比" / "A与B相比" / "A vs B" without any numbers.
  const pairRe = /(?:^|[，,。；;、\s])([\u4e00-\u9fa5A-Za-z]{1,8}?)\s*(?:和|与|跟|versus|vs)\s*([\u4e00-\u9fa5A-Za-z]{1,8}?)(?=[，,。；;、\s的对比相比与和]|$)/giu
  for (const match of base.matchAll(pairRe)) {
    add(match[1])
    add(match[2])
  }
  // Enumerations like "方案A和方案B、方案C对比" keep every named side.
  for (const match of base.matchAll(/([\u4e00-\u9fa5A-Za-z0-9]{1,8}?)(?:、|和|与|跟|对比|相比)/gu)) add(match[1])
  return found
}

function duelBeatText(base) {
  return (
    COMPARE_TAGS.some((tag) => base.toLowerCase().includes(tag.toLowerCase())) ||
    Object.values(DUEL_KIND_TAGS).some((tags) => tags.some((tag) => base.includes(tag))) ||
    !!extractComparison(base)
  )
}

export function duelSidesOf(final, context = {}) {
  const base = String(final || '')
  if (!allowEmphasis(base) || softRe.test(base)) return null
  const thread = context.thread || null
  const prior = thread?.duel || null
  const names = candidateNames(base, context)
  if (names.length < 2) {
    if (!prior || !duelBeatText(base)) return null
    return { primary: prior.primary, others: [...prior.others], names: [...prior.names] }
  }
  const historyText = (thread?.history || []).map((item) => item.text || '').join(' ')
  let primary = null
  for (const name of names) {
    const at = base.indexOf(name)
    if (at >= 0 && PRIMARY_SIGNAL.test(base.slice(Math.max(0, at - 8), at))) {
      primary = name
      break
    }
  }
  if (!primary && prior?.primary && names.includes(prior.primary)) primary = prior.primary
  if (!primary && thread?.motif && names.includes(thread.motif)) primary = thread.motif
  if (!primary) {
    const scored = names.map((name) => ({
      name,
      score: (historyText.split(name).length - 1) * 2 + (base.indexOf(name) === 0 ? 1 : 0),
    }))
    scored.sort((a, b) => b.score - a.score)
    primary = scored[0].name
  }
  const others = names.filter((name) => name !== primary)
  return { primary, others, names: [primary, ...others] }
}

function firstDuelKind(base) {
  for (const kind of ['victory', 'flaw', 'advantage']) {
    if (DUEL_KIND_TAGS[kind].some((tag) => base.includes(tag))) return kind
  }
  return null
}

function clipLiteral(text, limit) {
  if (text.length <= limit) return text
  let cut = text.slice(0, limit)
  if (/[\d.%,]$/.test(cut)) cut += (text.slice(limit).match(/^[\d.,%]*/) || [''])[0]
  return cut
}

// Take a literal substring of the finalized sentence as the on-image note.
function extractDuelNote(base, kind) {
  const clauses = base.split(/[，,。；;！!？?]/u).map((part) => part.trim()).filter(Boolean)
  const tags = kind && DUEL_KIND_TAGS[kind] ? DUEL_KIND_TAGS[kind] : COMPARE_TAGS
  const clause = clauses.find((part) => tags.some((tag) => part.includes(tag))) || clauses[0] || ''
  if (!clause || !base.includes(clause)) return ''
  if (kind === 'advantage' || kind === 'flaw') {
    const tag = tags.find((item) => clause.includes(item))
    const at = tag ? clause.indexOf(tag) + tag.length : 0
    const after = clause.slice(at).replace(/^(?:是|为|在|在于|主要|：|:)+/u, '').trim()
    if (after && base.includes(after)) return clipLiteral(after, 18)
  }
  return clipLiteral(clause, kind === 'victory' || !kind ? 28 : 20)
}

export function duelKindOf(final, sides, context = {}) {
  const base = String(final || '')
  if (!allowEmphasis(base) || softRe.test(base) || !sides?.names?.length) return null
  const kind = firstDuelKind(base)
  const compareOnly =
    COMPARE_TAGS.some((tag) => base.toLowerCase().includes(tag.toLowerCase())) ||
    !!context.comparison
  if (!kind && !compareOnly) return null
  const mentioned = sides.names.filter((name) => base.includes(name))
  let side = null
  if (mentioned.length === 1) {
    side = mentioned[0] === sides.primary ? 'primary' : 'other'
  } else if (mentioned.length > 1) {
    const cue = Object.values(DUEL_KIND_TAGS).flat().find((tag) => base.includes(tag))
    const at = cue ? base.indexOf(cue) : base.length
    const before = mentioned
      .map((name) => ({ name, at: base.lastIndexOf(name) }))
      .filter((item) => item.at < at)
      .sort((a, b) => b.at - a.at)
    const nearest = before[0]?.name || mentioned[0]
    // "A比B更好" puts B right before the cue, but the side before 比 is the winner.
    const ratioAt = base.search(/相比|比/u)
    const preRatio = ratioAt >= 0 && ratioAt < at
      ? mentioned
          .filter((name) => base.lastIndexOf(name) < ratioAt)
          .sort((a, b) => base.lastIndexOf(b) - base.lastIndexOf(a))
      : []
    const winner = preRatio[0] || nearest
    side = winner === sides.primary ? 'primary' : 'other'
  } else {
    side = context.thread?.duel?.lastSide || 'primary'
  }
  return {
    kind: kind || 'standoff',
    side,
    note: !kind || kind === 'standoff' ? clipLiteral(base, 36) : extractDuelNote(base, kind),
    winner: kind === 'victory' ? side : null,
  }
}

export function modeOf(animation, cue, lineart = null) {
  if (lineart || cue?.kind === 'approve' || animation?.asset?.meme) return 'reaction'
  if (CHART_SCENES.has(animation?.scene)) return 'data'
  return 'concept'
}

// --- Rolling context card (prompt-only, never rendered on screen) -----------
// Every term is a literal substring of a finalized public sentence. The card
// tells the planner what the speech is about, what was already introduced and
// which numbers were verified, so importance can follow the argument instead
// of rewarding isolated keywords.
const AGENDA_SWITCH =
  /再说说|再讲讲|再介绍|接下来(?:看|说|讲|介绍)|下面(?:看|说|讲|介绍)|先看|先说|先讲|再看|再讲/u
const AGENDA_RE =
  /(?:再说说|再讲讲|再介绍|接下来(?:看|说|讲|介绍)|下面(?:看|说|讲|介绍)|先看|先说|先讲|再看|再讲)\s*([一二三四五六七八九十两\d]+个)?\s*([\u4e00-\u9fa5A-Za-z0-9]{2,12}?)(?=[，,。；;、]|$)/gu
const TOPIC_PREFIX =
  /^(?:今年|本次|这次|今天|当前|关于|对于|聊聊|说说|讲讲|我们|大家|这个|这些|首先|其次|然后|接着|最后|先看|先说|再说说|再讲讲|接下来|下面)+/u

function topicOf(final) {
  const base = String(final || '')
  const clause = base.split(/[，,。；;！!？?]/u)[0] || ''
  const word = clause
    .replace(TOPIC_PREFIX, '')
    .replace(/^[的了是和在把将对为与和]+/u, '')
    .trim()
  if (word.length < 2 || word.length > 12 || /\d/.test(word) || !base.includes(word)) return ''
  return word
}

function agendaOf(final) {
  const base = String(final || '')
  const found = []
  for (const match of base.matchAll(AGENDA_RE)) {
    const phrase = `${match[1] || ''}${match[2] || ''}`.trim()
    if (
      phrase.length >= 2 &&
      phrase.length <= 12 &&
      base.includes(phrase) &&
      !found.includes(phrase)
    )
      found.push(phrase)
  }
  return found
}

export function contextCardOf(thread = null, final = '') {
  const base = String(final || '')
  const cast = Array.isArray(thread?.cast) ? thread.cast : []
  const history = Array.isArray(thread?.history) ? thread.history : []
  const prior = {
    topic: thread?.topic || '',
    agenda: [...(thread?.agenda || [])],
    entities: [
      ...new Set(cast.filter((item) => item.kind === 'entity').map((item) => item.label)),
    ],
    values: [
      ...new Set([
        ...cast.filter((item) => item.kind === 'value').map((item) => item.label),
        ...history.flatMap((item) => item.values || []),
      ]),
    ],
    route: [...(thread?.route || [])],
    sides: [...(thread?.duel?.names || [])],
    text: history[history.length - 1]?.text || '',
  }
  const topic = thread?.topic || topicOf(base)
  const agenda = agendaOf(base)
  const route = routeOf(base)
  const focus = [
    ...agenda.filter((term) => !prior.agenda.includes(term) && !prior.entities.includes(term)),
    ...route,
    ...(topic && base.includes(topic) ? [topic] : []),
    ...prior.agenda.filter((term) => base.includes(term)),
    ...(prior.topic && base.includes(prior.topic) ? [prior.topic] : []),
  ].filter((term, index, list) => term.length >= 2 && term.length <= 12 && base.includes(term) && list.indexOf(term) === index)
  return {
    topic,
    agenda,
    route,
    focus,
    entities: [...new Set([...prior.entities, ...focus])],
    values: [...new Set([...prior.values, ...numbersOf(base)])],
    sides: prior.sides,
    prior,
  }
}

function contextHighlightOf(base, card) {
  if (!card || softRe.test(base)) return false
  const prior = card.prior || {}
  const seen = new Set([...(prior.agenda || []), ...(prior.entities || []), ...(prior.sides || [])])
  // An agenda switch that names a newly introduced subject ("再说说甲管…").
  if (
    AGENDA_SWITCH.test(base) &&
    (card.agenda || []).some((term) => term.length >= 2 && !seen.has(term))
  )
    return true
  // Re-anchoring the running topic or agenda in the current sentence.
  if (prior.topic && prior.topic.length >= 2 && base.includes(prior.topic)) return true
  if ((prior.agenda || []).some((term) => term.length >= 2 && base.includes(term))) return true
  // Opening beat establishes both the topic and the agenda ("春日书展…再看两个场地").
  if (card.topic && (card.agenda || []).length) return true
  return false
}

// Content importance drives which tier of the curated cast appears:
//   peak      -> Tier 1 oh-my-gosh hand-drawn / line-art
//   highlight -> Tier 2 Soyjak pointer (throttled), otherwise Tier 3 companion
//   normal    -> Tier 3 everyday companion
// Withheld, conditional or private sentences never earn emphasis.
// Context can raise a beat to highlight, but never bypass allowEmphasis().
export function emphasisOf(final, animation = {}, cue = null, comparison = null, context = null) {
  const base = String(final || '')
  if (!allowEmphasis(base)) return 'normal'
  if (PEAK_RE.test(base) || SHOCK_TAGS.some((tag) => base.includes(tag))) return 'peak'
  if (
    comparison ||
    numbersOf(base).length > 0 ||
    ['rise', 'fall', 'record', 'flow'].includes(cue?.kind)
  )
    return 'highlight'
  const card = context?.threadCard || context
  if (contextHighlightOf(base, card)) return 'highlight'
  return 'normal'
}

export function gestureOf(final, cue) {
  if (cue?.kind !== 'approve') return null
  return /非常棒|太棒|点赞|赞成|竖拇指/.test(String(final || '')) ? 'thumbs-up' : 'nod'
}

// The Soyjak pointer layer highlights a key phrase/value lifted verbatim from
// the finalized sentence ("上涨", "9.3%", "资金回流"), never an invented label.
export function pointerFocus(final, animation = {}, cue = null, comparison = null, context = null) {
  const base = String(final || '')
  const literal = (value) => {
    const text = String(value || '').trim()
    return text && text.length <= 12 && base.includes(text) ? text : ''
  }
  const verb = literal(cue?.verb)
  let value = literal(animation.emphasis)
  if (!value && comparison) value = literal(comparison.left?.value) || literal(comparison.right?.value)
  // Context focus is a last resort: verified quantity / cue always wins.
  const card = context?.threadCard || context
  if (!value && card?.focus) {
    for (const term of card.focus) {
      value = literal(term)
      if (value) break
    }
  }
  if (value === verb) value = ''
  if (!verb && !value) return null
  return { verb, value }
}

// Extract only literal tokens from the finalized sentence. Values (percentages,
// amounts) and entities are tracked separately so an evolving scene can carry
// prior values forward as the new ones arrive.
export function extractImagery(final, animation = {}, lineart = null, context = null) {
  const base = String(final || '')
  const out = []
  const add = (label, kind) => {
    const text = String(label || '').trim()
    if (!text || text.length > 14 || !base.includes(text)) return
    if (out.some((item) => item.label === text)) return
    out.push({ label: text, kind })
  }
  for (const value of numbersOf(base)) add(value, 'value')
  const card = context?.threadCard || context
  const route = routeOf(base)
  for (const term of card?.focus || []) add(term, 'entity')
  for (const cue of pickSubjects(base, 6)) {
    // A route node such as "花园小径" already covers the generic tag "花园".
    if (route.length && route.some((node) => node.includes(cue))) continue
    add(cue, 'entity')
  }
  const verb = extractCue(base)?.verb
  if (verb) add(verb, 'action')
  if (lineart) add(lineart.caption, 'reaction')
  else if (animation?.asset?.meme) add(animation.asset.caption, 'meme')
  return out.slice(0, 8)
}

export function mergeCast(cast, imagery, beat) {
  const next = Array.isArray(cast) ? cast.map((item) => ({ ...item })) : []
  for (const item of imagery) {
    const found = next.find((old) => old.label === item.label)
    if (found) {
      found.lastBeat = beat
      if (item.kind === 'value') found.value = item.label
    } else {
      next.push({ ...item, firstBeat: beat, lastBeat: beat, ...(item.kind === 'value' ? { value: item.label } : {}) })
    }
  }
  // Keep the stage legible: recent and recurring imagery first, bounded to 6.
  next.sort((a, b) => b.lastBeat - a.lastBeat || a.firstBeat - b.firstBeat)
  return next.slice(0, 6)
}

// Smooth continuity between consecutive beats: a data-to-reaction switch
// pulls the camera back and blurs the chart before the character enters;
// comparisons split the stage, steps pan, same-stage changes morph.
export function chooseTransition(previous, current, imagery = [], mode = 'data') {
  if (!previous?.scene) return 'emerge'
  if (current.duel) return current.duel.kind === 'standoff' ? 'split' : 'morph'
  if (previous.mode === 'data' && mode === 'reaction') return 'data-to-reaction'
  if (previous.mode === 'reaction' && mode === 'data') return 'reaction-to-data'
  if (current.scene === 'comparison' || current.comparison) return 'split'
  if (current.scene === 'flow' || previous.scene === 'flow') return 'pan'
  if (current.scene === previous.scene) return imagery.length ? 'morph' : 'settle'
  return 'ink-flow'
}

// Only a literal tag match turns a beat into a character reaction. The old ink
// frames / meme pack are retired for character actions, so if the base planner
// returns one, substitute a deterministic line-art character; charts keep
// their cue/comparison animation untouched and only gain a corner companion.
function lineartCharacter(final, beat, base, turns = {}) {
  const matched = lineartFor(final, turns)
  if (matched) return matched
  const legacyCharacter = base?.asset?.meme || base?.asset?.kind === 'frames'
  return legacyCharacter ? companionFor(beat) : null
}

export function createDirector(options = {}) {
  let beat = 0
  let thread = null
  let waitingSent = false
  let standbySent = false
  let pause = 0
  let shockTurn = 0
  let curiousTurn = 0
  let lastPointerBeat = -99
  let highlightStreak = 0

  async function next(env, final, context = {}, opts = {}) {
    const plan = options.plan || animationPlan
    const card = contextCardOf(thread, final)
    const planContext = { ...context, threadCard: card }
    let out = null
    try {
      out = await plan(env, final, planContext, opts)
    } catch {
      // A planner failure must never drop a sentence from the joined piece.
    }
    // Every public sentence contributes one segment to the finished animation.
    // If the planner returned null or threw, the literal concept fallback
    // fills the gap without inventing words, numbers or trends. Withheld
    // sentences stay omitted by fallbackPlan's own guardrails.
    if (!out?.animation && options.allowFallback) {
      try {
        out = await fallbackPlan(final, planContext, { meme: false, ...opts })
      } catch {}
    }
    const base = out?.animation
    if (!base || base.phase === 'waiting') return null
    beat++
    waitingSent = false
    standbySent = false
    // A literal-only question or negation can neither introduce facts into
    // the next context card nor trigger a reaction from a previous comparison.
    if (out.literalOnly) {
      highlightStreak = 0
      thread = {
        ...(thread || { stage: stageOf(base), history: [], cast: [], agenda: [], route: [] }),
        beat, scene: 'concept', mode: 'concept',
      }
      return { ...out, animation: {
        ...base, beat, phase: beat === 1 ? 'birth' : 'evolve', transition: 'settle',
        mode: 'concept', emphasis: 'normal', thread, wait: false,
      } }
    }
    const cue = extractCue(final)
    const comparison = extractComparison(final)
    const hardHighlight = !!(
      comparison ||
      numbersOf(final).length > 0 ||
      ['rise', 'fall', 'record', 'flow'].includes(cue?.kind)
    )
    const ranked = emphasisOf(final, base, cue, comparison, card)
    // Context-derived highlights are capped at two consecutive beats so the
    // audience still sees a contrast; verified evidence is never downgraded.
    const emphasis =
      !hardHighlight && ranked === 'highlight' && highlightStreak >= 2 ? 'normal' : ranked
    highlightStreak = emphasis === 'highlight' ? highlightStreak + 1 : 0
    const text = String(final || '')
    const turns = { shockTurn, curiousTurn }
    if (SHOCK_TAGS.some((tag) => text.includes(tag))) shockTurn++
    if (CURIOUS_TAGS.some((tag) => text.includes(tag))) curiousTurn++
    const lineart = lineartCharacter(final, beat, base, turns)
    const mode = modeOf(base, cue, lineart)
    const imagery = extractImagery(final, base, lineart, card)
    const cast = mergeCast(thread?.cast, imagery, beat)
    const stage = thread?.stage || stageOf(base)
    const motif =
      thread?.motif || imagery.find((item) => item.kind === 'entity')?.label || base.emphasis || ''
    const phase = beat === 1 ? 'birth' : 'evolve'

    // Two-or-more-sided comparisons use the curated 新宿决战 line-art as a
    // themed backdrop instead of a chart card, with literal side names and
    // advantage/flaw/verdict notes carried from the finalized sentence.
    const sides = duelSidesOf(final, { subjects: base?.subjects, thread, comparison })
    const duelBeat = sides && duelKindOf(final, sides, { thread, comparison })
    let duel = null
    if (duelBeat) {
      const prevTurns = thread?.duel?.advantageTurns || {}
      let advantageIndex = 0
      if (duelBeat.kind === 'advantage') {
        const rng = options.rng || Math.random
        advantageIndex = Math.floor(rng() * 3) % 3
        if (prevTurns[duelBeat.side] === advantageIndex) advantageIndex = (advantageIndex + 1) % 3
      }
      const backdrop = duelBackdrop({
        kind: duelBeat.kind,
        side: duelBeat.side,
        advantageIndex,
      })
      duel = {
        primary: sides.primary,
        others: sides.others,
        names: sides.names,
        kind: duelBeat.kind,
        side: duelBeat.side,
        note: duelBeat.note,
        winner: duelBeat.winner,
        advantageIndex,
        backdrop: {
          id: backdrop.id,
          src: backdrop.src,
          caption: backdrop.caption,
          head: backdrop.head || null,
          heads: backdrop.heads || null,
          note: backdrop.note || null,
        },
      }
    }
    const beatMode = duel ? 'duel' : mode
    const transition = chooseTransition(thread, { ...base, comparison, duel }, imagery, beatMode)
    const history = [
      ...(Array.isArray(thread?.history) ? thread.history : []),
      {
        beat,
        scene: base.scene,
        mode: beatMode,
        emphasis: base.emphasis || '',
        values: numbersOf(final),
        text: String(final).slice(0, 120),
      },
    ].slice(-4)
    const duelState = duel
      ? {
          primary: duel.primary,
          others: duel.others,
          names: duel.names,
          lastSide: duel.side,
          advantageTurns: {
            ...(thread?.duel?.advantageTurns || {}),
            ...(duel.kind === 'advantage' ? { [duel.side]: duel.advantageIndex } : {}),
          },
        }
      : thread?.duel || null
    thread = {
      stage,
      motif,
      topic: card.topic,
      agenda: [...new Set([...(thread?.agenda || []), ...card.agenda])].slice(-4),
      route: card.route.length ? card.route : [...(thread?.route || [])],
      scene: base.scene,
      mode: beatMode,
      cast,
      history,
      beat,
      ...(duelState ? { duel: duelState } : {}),
    }
    // Data beats keep their deterministic chart/cue/comparison and place a
    // line-art companion in the blank corner. Character beats render the
    // line-art sprite as the actor instead of the retired ink frames.
    const actor = !duel && mode === 'reaction' ? { ...lineart, role: 'reaction' } : null
    let companion = actor ? undefined : companionFor(beat, emphasis === 'peak' ? 'peak' : 'normal')
    // The Soyjak pointer is Tier 2: only high-importance beats, at most once
    // every three beats, never on reactions or blackboard beats. Every other
    // beat uses the rotating everyday cast instead of stamping the same face.
    const focus =
      actor || companion?.pointer === 'blackboard'
        ? null
        : pointerFocus(final, base, cue, comparison, card)
    const pointerDue =
      !duel &&
      !actor &&
      beat > 1 &&
      emphasis === 'highlight' &&
      !!focus &&
      beat - lastPointerBeat >= 3
    let pointer = null
    if (pointerDue) {
      pointer = { ...POINTER_ASSET, focus }
      companion = undefined
      lastPointerBeat = beat
    }
    const animation = duel
      ? {
          ...base,
          asset: { kind: 'duel', src: duel.backdrop.src, caption: duel.backdrop.caption },
          duel,
        }
      : actor
        ? {
            ...base,
            asset: { kind: 'sprite', src: actor.src, caption: actor.caption, lineart: true },
          }
        : { ...base, companion, ...(pointer ? { pointer } : {}) }
    return {
      ...out,
      animation: {
        ...animation,
        phase,
        beat,
        transition,
        emphasis,
        cue,
        comparison,
        gesture: gestureOf(final, cue),
        lineart: actor,
        mode: beatMode,
        ...(duel ? { duel } : {}),
        thread,
        wait: false,
      },
    }
  }

  function waiting() {
    if (!thread || waitingSent) return null
    waitingSent = true
    pause++
    return {
      animation: {
        phase: 'waiting',
        beat: thread.beat,
        transition: 'breathe',
        thread,
        idle: idleLineart(pause),
        idlePlaylist: idlePlaylist(pause),
        wait: true,
        duration: 0,
      },
    }
  }

  // Before the first finalized sentence, a listening character keeps the
  // stage alive instead of showing nothing during a long silence.
  function standby() {
    if (thread || standbySent) return null
    standbySent = true
    pause++
    return {
      animation: {
        phase: 'waiting',
        beat: 0,
        transition: 'breathe',
        thread: null,
        idle: idleLineart(pause),
        idlePlaylist: idlePlaylist(pause),
        wait: true,
        duration: 0,
      },
    }
  }

  function reset() {
    beat = 0
    thread = null
    waitingSent = false
    standbySent = false
    pause = 0
    shockTurn = 0
    curiousTurn = 0
    lastPointerBeat = -99
    highlightStreak = 0
  }

  return {
    next,
    waiting,
    standby,
    reset,
    get thread() {
      return thread
    },
    get beat() {
      return beat
    },
    get waitingSent() {
      return waitingSent
    },
  }
}
