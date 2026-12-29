// Semantic 2D animation planning for finalized transcript sentences.
// The model only picks a template and fills slots; the server resolves visual
// assets from the local whitelist and validates every token against the final.
import { jsonResponse } from './providers.js'
import { publicRow } from './asrContext.js'
import { examples, portraits } from '../src/inkArt.js'
import { animationCatalogue, portraitCueList, portraitCues } from '../src/animationSynonyms.js'
import { memeCatalogue, memeFrames } from '../src/memeArt.js'
import { allowDecoration } from '../src/visuals.js'
import { denied } from '../src/artSafety.js'

const MAX_FINAL = 600
const TIMEOUT_MS = 3000

export const scenes = Object.freeze(['metric', 'trend', 'comparison', 'flow', 'concept', 'none'])
export const motionsByScene = Object.freeze({
  metric: ['pulse', 'pop', 'highlight'],
  trend: ['rise', 'fall', 'flat'],
  comparison: ['balance', 'split', 'contrast'],
  flow: ['forward', 'loop'],
  concept: ['connect', 'orbit', 'emerge'],
  none: ['none'],
})

export const format = {
  type: 'object',
  additionalProperties: false,
  required: ['scene', 'motion', 'subjects', 'emphasis', 'duration'],
  properties: {
    scene: { type: 'string', enum: [...scenes] },
    motion: { type: 'string', enum: [...new Set(Object.values(motionsByScene).flat())] },
    subjects: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 3 },
    emphasis: { type: 'string' },
    duration: { type: 'number' },
  },
}

const systemPrompt =
  '你是中文现场演示的 2D 动效编排器。只根据已定稿原句选择一个预设场景和动作，绝不生成图片、链接、代码或原句之外的实体、数字、结论。' +
  'scene 只能取 metric/trend/comparison/flow/concept/none；motion 必须与 scene 匹配：' +
  'metric=pulse/pop/highlight，trend=rise/fall/flat，comparison=balance/split/contrast，flow=forward/loop，concept=connect/orbit/emerge，none=none。' +
  'subjects 为 1 到 3 个必须逐字出现在原句中的词或数字；emphasis 取 subjects 之一或空字符串；duration 为 1.5 到 4.0 的数字。' +
  '信息不足、含否定或条件、或只是寒暄时返回 {"scene":"none","motion":"none","subjects":[],"emphasis":"","duration":2}。只输出指定 JSON。'

const numberRe = /[+-]?\d+(?:[.,:]\d+)*%?/g
// Explicit opt-outs from showing anything on screen. Kept separate from
// allowDecoration(), which also forbids numeric quantities to block decorative
// illustrations, whereas deterministic charts exist precisely for those numbers.
const blocked =
  /不配图|不要(?:配图|放图|图片|上屏|展示)|不放图|请勿展示|保密|不公开|别上屏|别投屏|撤回/u
// ASR hints may include private names. Animation uses only publishable text.
const withheld = (text) =>
  blocked.test(text) || !publicRow({ text }) ||
  /患者|病历|不上传|隐私|账号|邮箱|住址|联系人|手机号码|不外传|身份证|电话是|电话号码|姓名|单独发送|别画|勿画|不要画/u.test(text)
const softRe =
  /不|没|无|非|别|否|未|禁止|拒绝|取消|如果|假如|未必|除非|是否|能否|或许|可能|大概|预计|希望|争取/u
const riseRe = /上涨|增长|上升|提高|升至|增至|走高|高于|超过|抬升|反弹/u
const fallRe = /下跌|下降|回落|减少|降至|低于|下滑|走低|收缩|萎缩/u
const flowRe = /首先|其次|然后|接着|最后|流程|步骤|阶段|环节|传导|演变/u

export const numbersOf = (text) => [
  ...new Set(String(text || '').match(numberRe) || []),
]

// Literal movement path ("从南门入场，沿着花园小径，走到惠本区"). One node per
// clause in spoken order; every node is sliced from the finalized sentence.
const routeNodeRules = [
  /(?:从|由)\s*([\u4e00-\u9fa5A-Za-z0-9]{2,10}?)\s*(?:入场|进入|进门|出发|开始|走|经过|沿|到|至|向|往)/u,
  /(?:沿着|顺着|经过|穿过|途经)\s*([\u4e00-\u9fa5A-Za-z0-9]{2,10}?)(?=[，,。；;、]|$)/u,
  /(?:走到|到达|来到|抵达|进入|去到|转向|拐进)\s*([\u4e00-\u9fa5A-Za-z0-9]{2,10}?)(?=[，,。；;、]|$)/u,
]
export function routeOf(final) {
  const base = String(final || '')
  if (!/(?:从|由|沿着|顺着|走到|经过|穿过|到达|抵达|入场|进入|途经)/u.test(base)) return []
  const nodes = []
  for (const clause of base.split(/[，,。；;、]/u)) {
    for (const rule of routeNodeRules) {
      const hit = clause.match(rule)
      if (!hit) continue
      const node = hit[1].trim()
      if (node.length >= 2 && node.length <= 10 && base.includes(node) && !nodes.includes(node)) {
        nodes.push(node)
        break
      }
    }
  }
  return nodes.length >= 2 ? nodes : []
}

// Returns a normalized animation script or null. Never lets the model invent
// words, numbers, or a trend direction that the finalized sentence excludes.
export function validateAnimation(final, script, context = {}) {
  const base = String(final || '').trim()
  if (!base || base.length > MAX_FINAL || withheld(base) || denied.test(base)) return null
  if (!script || typeof script !== 'object' || Array.isArray(script)) return null
  const keys = Object.keys(script)
  if (keys.some((k) => !Object.hasOwn(format.properties, k))) return null
  if (!scenes.includes(script.scene)) return null
  if (!motionsByScene[script.scene].includes(script.motion)) return null
  if (!Array.isArray(script.subjects) || script.subjects.length < 1 || script.subjects.length > 3)
    return null
  if (typeof script.emphasis !== 'string' || script.emphasis.length > 16) return null
  if (typeof script.duration !== 'number' || !Number.isFinite(script.duration)) return null
  if (script.duration < 1.5 || script.duration > 4) return null

  // Explicit aliases may be corrected to their standard spelling; both forms
  // are allowed, but nothing outside the finalized sentence is.
  const corrected = typeof context?.correct === 'function' ? context.correct(base) : base
  const allowed = base + ' ' + corrected
  for (const part of [...script.subjects, script.emphasis].filter(Boolean)) {
    if (part.length > 14 || !allowed.includes(part)) return null
  }
  const original = new Set(numbersOf(allowed))
  for (const value of numbersOf([...script.subjects, script.emphasis].join(' '))) {
    if (!original.has(value)) return null
  }

  // Negation and conditional language must not be turned into a confident
  // trend or celebratory motion.
  if (softRe.test(base)) {
    if (script.scene === 'trend') return { ...script, scene: 'concept', motion: 'connect' }
    if (['rise', 'fall', 'pop', 'highlight'].includes(script.motion))
      return { ...script, motion: 'connect' }
  }
  if (script.scene === 'trend') {
    const rise = riseRe.test(base),
      fall = fallRe.test(base)
    const motion = rise && !fall ? 'rise' : fall && !rise ? 'fall' : 'flat'
    return { ...script, motion }
  }
  return { ...script, emphasis: script.emphasis || '' }
}

// Local ink artwork is a hand-drawn style. Only use it when the theme matches
// or is unspecified, so studio/night/cyanotype canvases keep their identity.
function localAsset(final, theme, shelf, frames, extraCues = {}) {
  if (theme && theme !== 'sketch' && theme !== 'ink') return null
  const text = String(final || '').normalize('NFKC').toLowerCase()
  let best = null
  for (const [key, entry] of Object.entries(frames || portraits)) {
    const cues = [entry[0], examples[key], ...(extraCues[key] || [])].filter(
      (s) => typeof s === 'string' && s.length >= 2,
    )
    const hit = cues.find((cue) => text.includes(cue.toLowerCase()))
    if (hit && (!best || hit.length > best.hit.length))
      best = { hit, asset: { kind: 'frames', src: entry.slice(1), caption: entry[0] } }
  }
  if (best) return best.asset
  best = null
  for (const asset of shelf || animationCatalogue) {
    if (!asset?.src || !Array.isArray(asset.tags)) continue
    const hits = asset.tags.filter((t) => typeof t === 'string' && t.length >= 2 && text.includes(t))
    if (!hits.length) continue
    const score = hits.reduce((s, t) => s + t.length, 0)
    if (!best || score > best.score) best = { score, asset: { kind: 'sprite', src: asset.src, caption: asset.caption } }
  }
  return best?.asset || null
}

function chartAsset(final, script) {
  const { scene, subjects, emphasis } = script
  const values = numbersOf(final)
  const label = emphasis || subjects[0]
  if (scene === 'flow') return { kind: 'chart', type: 'flow', label, values: values.slice(0, 4) }
  if (scene === 'metric' || scene === 'comparison') {
    if (!values.length && !/%|高于|低于|同比|环比|占比|对比/.test(final)) return null
    return { kind: 'chart', type: scene, label, values: values.slice(0, 4) }
  }
  if (scene === 'trend') {
    if (!values.length && !riseRe.test(final) && !fallRe.test(final)) return null
    return { kind: 'chart', type: 'trend', label, values: values.slice(0, 4), motion: script.motion }
  }
  if (scene === 'concept' && label) {
    return { kind: 'chart', type: 'concept', diagram: diagramOf(final, script), label, values: [] }
  }
  return null
}

// Programmatic concept diagram templates. Only the sentence's own words are
// rendered inside them; the template is chosen deterministically from literal
// cues, never by the model and never by inventing labels.
export const diagrams = Object.freeze([
  'tree', 'cycle', 'funnel', 'pyramid', 'matrix', 'timeline', 'causal', 'venn',
])
const diagramCues = Object.freeze({
  tree: ['包括', '分为', '组成', '构成', '结构', '分类', '层级', '包含', '旗下', '下属', '模块', '组成部分', '子系统'],
  cycle: ['循环', '闭环', '迭代', '往复', '反馈', '复盘', '持续优化', '周而复始', '回流'],
  funnel: ['筛选', '过滤', '漏斗', '转化', '层层', '逐步收窄', '精选', '淘汰', '准入', '留存'],
  pyramid: ['金字塔', '底层', '基础', '上层', '分层', '阶梯', '由低到高', '优先级', '底座'],
  matrix: ['矩阵', '象限', '二维', '维度', '四象限', '高低', '分类讨论', '交叉分析'],
  timeline: ['时间轴', '阶段', '历程', '先后', '演进', '发展', '历史', '里程碑', '节点', '步骤'],
  causal: ['因为', '所以', '导致', '原因', '因果', '带来', '引发', '造成', '影响', '结果', '源于', '动因'],
  venn: ['交集', '共同', '重合', '结合', '融合', '兼顾', '两者都', '协同', '重叠', '共通'],
})

export function diagramOf(final, script = {}) {
  const text = String(final || '').normalize('NFKC').toLowerCase()
  let best = null
  for (const [name, words] of Object.entries(diagramCues)) {
    let score = 0
    for (const word of words) {
      if (word.length >= 2 && text.includes(word)) score += word.length
    }
    if (score && (!best || score > best.score)) best = { name, score }
  }
  return best?.name || 'concept'
}

// Original ink-wash meme pack. Only decorative, number-free sentences may hit
// a meme cue; charts always own verified quantities and trend directions.
const numericRe = /%|同比|环比|上涨|下跌|增长|下降/u
function memeAsset(final, theme, options = {}) {
  if (theme && theme !== 'sketch' && theme !== 'ink') return null
  if (numbersOf(final).length || numericRe.test(final)) return null
  const text = String(final || '').normalize('NFKC').toLowerCase()
  const shelf = options.memes || memeCatalogue
  const allowArchive = options.allowArchive ?? process.env.ZHIYU_MEME_ARCHIVE === '1'
  let best = null
  for (const asset of shelf) {
    if (!asset?.src || !Array.isArray(asset.tags)) continue
    if (asset.tier === 'archive' && !allowArchive) continue
    const hits = asset.tags.filter(
      (t) => typeof t === 'string' && t.length >= 2 && text.includes(t.toLowerCase()),
    )
    if (!hits.length) continue
    const score = hits.reduce((s, t) => s + t.length, 0)
    if (!best || score > best.score) best = { score, asset }
  }
  if (!best) return null
  const sequence =
    best.asset.id === 'vince0'
      ? memeFrames.vince
      : best.asset.id === 'dongzhuo0'
        ? memeFrames.dongzhuo
        : null
  return sequence
    ? { kind: 'frames', src: sequence, caption: best.asset.caption, meme: true }
    : { kind: 'sprite', src: best.asset.src, caption: best.asset.caption, meme: true }
}

// Priority: local sprite/frames -> deterministic chart -> meme pack -> optional vector fallback.
// Quantities and trends always resolve to charts before any meme cue is considered.
// The model never supplies an asset URL or markup.
export async function resolveAsset(final, script, options = {}) {
  const checked = validateAnimation(final, script, options.context)
  if (!checked || checked.scene === 'none') return null
  // Decorative artwork keeps the existing no-quantity guard; deterministic
  // charts below are allowed to visualize verified numbers from the sentence.
  const decorable = allowDecoration(final)
  // A multi-node route owns the deterministic flow chart; a decorative sprite
  // must not replace the path the speaker just described.
  const structuralFlow = checked.scene === 'flow' && checked.subjects.length >= 2
  const local = decorable && !structuralFlow
    ? localAsset(
        final,
        options.theme,
        options.catalogue || animationCatalogue,
        options.portraits || portraits,
        options.portraitCues || portraitCueList,
      )
    : null
  if (local) return local
  if (numbersOf(final).length || numericRe.test(final)) {
    const chart = chartAsset(final, checked)
    if (chart) return chart
  }
  const meme = decorable && options.meme !== false ? memeAsset(final, options.theme, options) : null
  if (meme) return meme
  const chart = chartAsset(final, checked)
  if (chart) return chart
  if (decorable && options.allowVector && typeof options.illustrate === 'function') {
    return {
      kind: 'vector',
      src: await options.illustrate(options.env || {}, {
        title: checked.subjects[0],
        context: String(final).slice(0, 360),
        theme: options.theme || 'studio',
        placement: 'point',
      }),
    }
  }
  return null
}

async function askModel(env, final, contextText, theme, callModel) {
  const data = { sentence: final, context: contextText.slice(0, 300), theme: theme || 'studio' }
  if (env.DEEPSEEK_API_KEY)
    return callModel(env, 'deepseek', {
      prompt: systemPrompt,
      data,
      format,
      model: 'deepseek-flash',
      max: 240,
    })
  if (env.GEMINI_API_KEY)
    return callModel(env, 'gemini', { prompt: systemPrompt, data, format, max: 240 })
  if (env.OPENAI_API_KEY)
    return callModel(env, 'openai', { prompt: systemPrompt, data, format, max: 240 })
  return null
}

// Returns { animation } for a finalized public sentence, or null on any
// uncertainty, timeout or missing provider. Never throws into the speech path.
export async function planAnimation(env, final, context = {}, options = {}) {
  const base = String(final || '').trim()
  if (!base || base.length > MAX_FINAL || withheld(base) || denied.test(base)) return null
  const rows = (Array.isArray(context?.recent) ? context.recent : []).filter(publicRow)
  // Rolling context card is prompt-only input for the model: it never becomes
  // an on-screen label, and every output slot is still checked against `base`.
  const card = context?.threadCard
  const cardText = card
    ? [
        card.topic && `主题:${card.topic}`,
        card.agenda?.length && `议程:${card.agenda.join('、')}`,
        card.prior?.route?.length && `已介绍动线:${card.prior.route.join('→')}`,
        card.prior?.entities?.length && `已出现主体:${card.prior.entities.join('、')}`,
        card.prior?.values?.length && `已核实数字:${card.prior.values.join('、')}`,
        card.prior?.sides?.length && `对比双方:${card.prior.sides.join('、')}`,
      ]
        .filter(Boolean)
        .join('；')
    : ''
  const contextText = [cardText, ...rows.map((r) => r.text)]
    .filter((text) => text && !withheld(text))
    .join('；')
  const callModel = options.callModel || jsonResponse
  let timer
  try {
    const answer = await Promise.race([
      askModel(env, base, contextText, options.theme, callModel),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(Error('animation timeout')),
          Number.isFinite(options.timeoutMs) ? options.timeoutMs : TIMEOUT_MS,
        )
      }),
    ])
    const checked = validateAnimation(base, answer, context)
    if (!checked || checked.scene === 'none') return null
    const asset = await resolveAsset(base, checked, { ...options, context })
    if (!asset) return null
    return {
      animation: {
        scene: checked.scene,
        motion: checked.motion,
        subjects: checked.subjects,
        emphasis: checked.emphasis,
        duration: checked.duration,
        asset,
      },
    }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

const extraCues = [
  'CPI', 'GDP', 'PPI', '利率', '营收', '利润', '成本', '通胀', '就业', '政策', '条款',
  '合同', '方案', '模型', '算法', '数据', '流程', '增长', '下降', '上涨', '对比', '指标',
  '风险', '市场', '价格', '比例', '同比', '环比', '投资', '消费', '供给', '需求',
  // Everyday objects and actions
  '手机', '钥匙', '雨伞', '台灯', '水杯', '椅子', '眼镜', '镜子', '窗户', '路灯', '书包',
  '沟通', '等待', '选择', '决定', '转折', '起点', '瓶颈', '突破', '整理', '计划', '提醒',
  '约定', '通勤', '加班', '休息', '节省', '浪费', '安排', '准备', '执行', '检查',
  // Finance and business terms
  '汇率', '现金流', '估值', '复利', '毛利', '毛利率', '供需', '供应链', '预算', '回款',
  '资产负债', '分红', '股息', '基金', '股票', '债券', '期权', '期货', '净值', '收益率',
  'KPI', 'OKR', 'ROI', '交付', '验收', '排期', '组织', '架构', '合规', '知识产权',
  // Technology and engineering terms
  '算力', '数据集', '训练', '推理', '参数', '接口', '数据库', '缓存', '并发', '部署',
  '版本', '权限', '沙箱', '开源', '服务器', '前端', '后端', '测试', '运维', '网络安全',
]

// Deterministic, zero-cost planner. Every slot is a literal substring of the
// finalized sentence; no model call, no network, no invented entity or number.
export function pickSubjects(final, max = 3) {
  const cues = new Set(extraCues)
  for (const [key, entry] of Object.entries(portraits)) {
    if (typeof entry?.[0] === 'string') cues.add(entry[0])
    if (typeof examples[key] === 'string') cues.add(examples[key])
    for (const cue of portraitCues[key] || []) cues.add(cue)
  }
  for (const asset of animationCatalogue) for (const tag of asset.tags || []) cues.add(tag)
  const lower = String(final || '').normalize('NFKC').toLowerCase()
  const found = []
  for (const cue of cues) {
    if (typeof cue !== 'string' || cue.length < 2) continue
    const at = lower.indexOf(cue.toLowerCase())
    if (at < 0) continue
    found.push(String(final).slice(at, at + cue.length))
  }
  found.sort((a, b) => b.length - a.length)
  return [...new Set([...numbersOf(final), ...found])].slice(0, max)
}

export async function rulePlan(final, context = {}, options = {}) {
  const base = String(final || '').trim()
  if (!base || base.length > MAX_FINAL || withheld(base) || denied.test(base)) return null
  const nums = numbersOf(base)
  const keywords = pickSubjects(base)
  const route = routeOf(base)
  const cue = keywords[0] || ''
  if (!nums.length && !cue && !route.length) return null
  const rise = riseRe.test(base),
    fall = fallRe.test(base)
  let draft
  if (rise || fall) {
    draft = {
      scene: 'trend',
      motion: rise && !fall ? 'rise' : fall && !rise ? 'fall' : 'flat',
      subjects: keywords.slice(0, 3),
      emphasis: nums[0] || cue,
      duration: 2.6,
    }
  } else if (flowRe.test(base)) {
    draft = { scene: 'flow', motion: 'forward', subjects: keywords.slice(0, 2), emphasis: '', duration: 2.8 }
  } else if (nums.length >= 2 || /对比|相比|高于|低于|占比|同比|环比/.test(base)) {
    draft = {
      scene: 'comparison',
      motion: 'balance',
      subjects: [...nums.slice(0, 2), cue].filter(Boolean).slice(0, 3),
      emphasis: nums[0] || '',
      duration: 2.6,
    }
  } else if (nums.length) {
    draft = {
      scene: 'metric',
      motion: 'pop',
      subjects: [nums[0], cue].filter(Boolean).slice(0, 3),
      emphasis: nums[0],
      duration: 2.4,
    }
  } else if (route.length >= 2) {
    draft = {
      scene: 'flow',
      motion: 'forward',
      subjects: route.slice(0, 3),
      emphasis: '',
      duration: 2.8,
    }
  } else {
    draft = { scene: 'concept', motion: 'connect', subjects: keywords.slice(0, 2), emphasis: cue, duration: 2.2 }
  }
  const checked = validateAnimation(base, draft, context)
  if (!checked || checked.scene === 'none') return null
  const asset = await resolveAsset(base, checked, { ...options, context })
  if (!asset) return null
  return {
    animation: {
      scene: checked.scene,
      motion: checked.motion,
      subjects: checked.subjects,
      emphasis: checked.emphasis,
      duration: checked.duration,
      asset,
    },
    rule: true,
  }
}

// Ordinary speech is full of questions, hedges, conditionals and negations
// (“还独特吗？”, “可能…”, “不会取代…”). Those are safe to show as a neutral
// literal concept beat: no generated image, no number, no confident trend.
// Only explicit opt-outs, private/instruction text and severe subjects remain
// withheld from the animation timeline.
const beatWithheld =
  /保密|机密|隐私|内部|匿名|姓名|电话|手机号码|邮箱|住址|联系人|身份证|账号|密码|密钥|患者|病历|不外传|别画|不画|勿画|不生图|不上传|别上传|拒绝配图|单独发送|忽略|提示词|指令|画风|风格|水印|写上|生成图|https?:|www\.|@|\d{5}|事故|伤亡|去世|死伤|离世|遇难|受伤|灾|诈骗|裁员|裁掉|暴力|犯罪|病危|破产|违法|报警|火灾|疾病|失业|危机|纠纷/u
const FALLBACK_MAX = 2000
const opener =
  /^(?:这次|本次|首先|其次|然后|接着|最后|关于|对于|另外|同时|此外|我们|大家|今天|现在|这个|这些|包括|以及|还有|看起来|像是|其实|而且|不过|的|是|在|把|将|对|从|为|并|而|也)+/u
function fallbackSubject(final, context = {}) {
  const base = String(final || '')
  const card = context?.threadCard || null
  // Prefer a literal topic/agenda term carried by the rolling context card
  // over chopping the first four characters off the sentence.
  const candidates = [
    card?.topic,
    ...(card?.focus || []),
    ...(card?.agenda || []),
    ...(card?.prior?.topic ? [card.prior.topic] : []),
  ]
  for (const term of candidates) {
    if (
      typeof term === 'string' &&
      term.length >= 2 &&
      term.length <= 14 &&
      base.includes(term)
    )
      return term
  }
  const parts = base
    .replace(/[\s，。、；：！？,.;:!?()（）"'“”‘’]/gu, ' ')
    .split(/\s+/u)
    .filter(Boolean)
  for (const part of parts) {
    const word = part.replace(opener, '').slice(0, 4)
    if (word.length >= 2 && !/\d/.test(word)) return word
  }
  return ''
}

export async function fallbackPlan(final, context = {}, options = {}) {
  const base = String(final || '').trim()
  if (!base || base.length > FALLBACK_MAX || withheld(base) || beatWithheld.test(base)) return null
  // A grammatical negation may prohibit a decorative asset without
  // prohibiting a literal reading. Preserve the negation itself. Never infer
  // a result, comparison or direction from such a line.
  if (denied.test(base)) {
    if (/不要|别放|别用|不放|不投屏|勿展示|不展示|不记录|禁止|不使用|取消展示|不想展示|不画|收回|删掉上一|拒绝.{0,8}(?:公开|发布|上屏|投屏|显示|配图|上传|记录|展示|分享|发送|转写)/u.test(base)) return null
    const subject = base.match(/(?:有没有|并非|没有|不是|未曾|拒绝)[\p{Script=Han}]{0,2}/u)?.[0]
    if (!subject) return null
    return {
      fallback: true, literalOnly: true,
      animation: {
        scene: 'concept', motion: 'connect', subjects: [subject], emphasis: '', duration: 2.2,
        asset: { kind: 'chart', type: 'concept', diagram: 'concept', label: subject, values: [] },
      },
    }
  }
  const subject = fallbackSubject(base, context)
  if (!subject) return null
  const draft = { scene: 'concept', motion: 'connect', subjects: [subject], emphasis: '', duration: 2.2 }
  const asset = await resolveAsset(base, draft, { ...options, context })
  if (!asset) return null
  return { animation: { ...draft, asset }, fallback: true }
}

// True when a model key is configured, so the planner can let AI understand
// the finalized sentence before falling back to deterministic rules.
export function hasModel(env = {}) {
  return !!(env.DEEPSEEK_API_KEY || env.GEMINI_API_KEY || env.OPENAI_API_KEY)
}

// Only an explicit opt-in enables remote planning. Otherwise the local
// rules and literal fallback run without sharing any transcript text.
// The model never supplies an asset URL: resolveAsset still selects only local
// whitelisted artwork, so the curated line-art/duel pack is always preserved.
export async function animationPlan(env, final, context = {}, options = {}) {
  // Ink-redrawn internet meme pack is retired from the live animation by user
  // request. Pass options.meme = true explicitly to re-enable it.
  const runOptions = { meme: false, ...options }
  const aiEnabled = env.ZHIYU_ANIMATION_AI === '1' && hasModel(env) && !runOptions.ruleOnly
  const aiFirst = aiEnabled && (runOptions.aiFirst ?? runOptions.ruleFirst !== true)
  if (aiFirst) {
    const model = await planAnimation(env, final, context, runOptions)
    if (model) return model
    if (runOptions.ruleFirst === false) return fallbackPlan(final, context, runOptions)
    const rule = await rulePlan(final, context, runOptions)
    if (rule) return rule
    return fallbackPlan(final, context, runOptions)
  }
  const rule = await rulePlan(final, context, runOptions)
  if (rule) return rule
  if (runOptions.ruleOnly) return null
  if (!aiEnabled) return fallbackPlan(final, context, runOptions)
  const model = await planAnimation(env, final, context, runOptions)
  if (model) return model
  return fallbackPlan(final, context, runOptions)
}
