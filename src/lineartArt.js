// Curated minimalist line-art cast shared by the backend director and the
// browser overlay. Only whitelisted local URLs are ever sent to the client;
// the model never sees or chooses an asset path. Every trigger is a literal
// substring of a finalized public sentence, checked against allowDecoration().
//
// Importance order (user-defined):
//   oh-my-gosh hand-drawn > oh-my-gosh line-art > Soyjak pointer > explainer
//   > other line-art. Waiting clips (morshu / skeleton-shield / skeleton-dance /
//   debate) and nod are reserved for their own beats, never used as filler.
import { allowDecoration } from './visuals.js'

export const lineartCatalogue = Object.freeze([
  // Tier 1 — strongest emphasis, only for shock / peak moments.
  {
    id: 'oh-my-gosh-hand',
    src: '/art/lineart/oh-my-gosh-hand.webp',
    caption: '震惊',
    tier: 1,
    tags: [],
  },
  {
    id: 'oh-my-gosh',
    src: '/art/lineart/oh-my-gosh.gif',
    caption: '震惊',
    durationMs: 3400,
    tier: 1,
    tags: [],
  },
  // Tier 2 — explainer's blackboard arrow and the foreground pointer.
  {
    id: 'explain',
    src: '/art/lineart/explain.gif',
    caption: '解说',
    durationMs: 5200,
    tier: 2,
    tags: ['解释', '说明', '讲解', '介绍', '举个例子', '打个比方', '演示'],
  },
  // Tier 3 — everyday reactions and companions.
  {
    id: 'nod',
    src: '/art/lineart/nod.gif',
    caption: '赞同',
    tier: 3,
    reserved: 'approve',
    tags: ['非常棒', '太棒了', '点头', '赞同', '同意', '认可', '支持', '赞成', '点赞'],
  },
  {
    id: 'brow',
    src: '/art/lineart/brow.webp',
    caption: '挑眉',
    tier: 3,
    tags: ['挑眉', '意外', '咦', '没想到', '惊讶', '惊喜', '意料之外'],
  },
  {
    id: 'question',
    src: '/art/lineart/question.webp',
    caption: '疑惑',
    tier: 3,
    tags: ['疑惑', '困惑', '纳闷', '不明白', '一头雾水', '搞不清'],
  },
  {
    id: 'curious-hand',
    src: '/art/lineart/curious-hand.webp',
    caption: '好奇',
    tier: 3,
    tags: [],
  },
  {
    id: 'curious',
    src: '/art/lineart/curious.gif',
    caption: '好奇',
    durationMs: 4760,
    tier: 3,
    tags: ['好奇', '想了解', '感兴趣', '这一块'],
  },
  {
    id: 'debate',
    src: '/art/lineart/debate.gif',
    caption: '辩论',
    durationMs: 13700,
    tier: 3,
    reserved: 'waiting',
    tags: ['辩论', '争论', '反驳', '不同意', '各执一词', '争执'],
  },
  {
    id: 'skeleton-dance',
    src: '/art/lineart/skeleton-dance.gif',
    caption: '庆祝',
    durationMs: 2350,
    tier: 3,
    reserved: 'waiting',
    tags: ['庆祝', '欢呼', '成功', '开心', '高兴', '太好了'],
  },
  {
    id: 'skeleton-shield',
    src: '/art/lineart/skeleton-shield.gif',
    caption: '防守',
    durationMs: 2900,
    tier: 3,
    reserved: 'waiting',
    tags: ['防守', '抵御', '保护', '守住', '稳住', '保卫'],
  },
  {
    id: 'morshu',
    src: '/art/lineart/morshu.gif',
    caption: '交易',
    durationMs: 1190,
    tier: 3,
    reserved: 'waiting',
    tags: ['交易', '成交', '报价', '买卖', '买进', '卖出'],
  },
])

// Two figures face each other and the right one points into the middle gap;
// used sparingly as a foreground layer so the emphasized content sits at the
// fingertip, never as a recurring decorative stamp.
export const POINTER_ASSET = Object.freeze({
  id: 'soyjak-pointer',
  src: '/art/lineart/soyjak.webp',
  caption: '指向重点',
  role: 'pointer',
  tier: 2,
})

// Waiting / silent stretches play one full loop of each clip in order.
export const IDLE_LINEART = Object.freeze(['morshu', 'skeleton-shield', 'skeleton-dance', 'debate'])
// Shock and curiosity each have a hand-drawn still and a line-art loop; the
// strongest still takes the first hit, the loop follows on the next one.
export const SHOCK_TAGS = Object.freeze(['大吃一惊', '天哪', '震惊', '不可思议', '哇'])
export const CURIOUS_TAGS = Object.freeze(['好奇', '想了解', '感兴趣', '这一块'])
// Only non-reserved clips rotate as corner companions: waiting clips and nod
// stay tied to pauses and approval, while every other asset can appear widely.
const COMPANION_ROTATION = Object.freeze([
  'curious-hand', 'brow', 'question', 'curious', 'explain',
])

const byId = new Map(lineartCatalogue.map((item) => [item.id, item]))
const byTag = [...lineartCatalogue]
  .flatMap((item) => item.tags.map((tag) => ({ item, tag })))
  .sort((a, b) => b.tag.length - a.tag.length)

export function lineartById(id) {
  return byId.get(id) || null
}

function toAsset(item, role, extra = {}) {
  if (!item) return null
  return {
    id: item.id,
    src: item.src,
    caption: item.caption,
    tier: item.tier,
    role,
    ...(item.durationMs ? { durationMs: item.durationMs } : {}),
    ...(item.id === 'explain' ? { pointer: 'blackboard' } : {}),
    ...extra,
  }
}

function firstTag(text, tags) {
  return tags.find((tag) => text.includes(tag)) || null
}

// Character reaction chosen from literal words only. Numbers, quantities and
// withheld/denied phrasing stay with the deterministic chart path.
export function lineartFor(final, { shockTurn = 0, curiousTurn = 0 } = {}) {
  const base = String(final || '')
  if (!allowDecoration(base)) return null
  if (firstTag(base, SHOCK_TAGS))
    return toAsset(
      lineartById(shockTurn % 2 === 0 ? 'oh-my-gosh-hand' : 'oh-my-gosh'),
      'reaction',
      { peak: true },
    )
  if (firstTag(base, CURIOUS_TAGS))
    return toAsset(lineartById(curiousTurn % 2 === 0 ? 'curious-hand' : 'curious'), 'reaction')
  for (const { item, tag } of byTag) if (base.includes(tag)) return toAsset(item, 'reaction')
  return null
}

// Deterministic corner companion: beat 1 uses the explainer so the blackboard
// arrow leads into the first data view; peak moments get a Tier-1 shock face;
// the rest rotate through the everyday cast without abusing waiting clips.
export function companionFor(beat = 1, emphasis = 'normal') {
  if (emphasis === 'peak')
    return toAsset(
      lineartById(beat % 2 === 0 ? 'oh-my-gosh-hand' : 'oh-my-gosh'),
      'companion',
      { peak: true },
    )
  const id = beat === 1 ? 'explain' : COMPANION_ROTATION[(beat - 2) % COMPANION_ROTATION.length]
  return toAsset(lineartById(id), 'companion')
}

// A single waiting stretch plays the whole four-clip playlist in order; the
// starting clip rotates between pauses so consecutive waits are not identical.
export function idlePlaylist(turn = 1) {
  const offset = (Math.max(1, turn) - 1) % IDLE_LINEART.length
  return IDLE_LINEART.map((_, i) => toAsset(lineartById(IDLE_LINEART[(offset + i) % IDLE_LINEART.length]), 'idle'))
}

export function idleLineart(turn = 1) {
  return idlePlaylist(turn)[0]
}
