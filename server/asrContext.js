// Build ASR decoding hints from public finalized turns and the current outline.
// The context is a hint, never evidence: ASR output still goes through the
// transcript audit and outline verification before anything reaches the canvas.
import { privateTurn } from './topicEvents.js'
import { reportText } from '../src/reportPolicy.js'
import { explicitRemoval } from '../src/withdrawal.js'
import { glossary, termBudget, privateTerm } from '../src/terms.js'
import { presetTerms, termPresets } from '../src/termPresets.js'

const MAX_FRAME = 2048
const MAX_HINTS = 600
const MAX_TERMS = 24
const MAX_TERM_CHARS = 160
const MAX_RECENT = 3
const MAX_PROMPT = 380
const MAX_FUN = 400
const MAX_HOTWORDS = 100
const TERM_SUFFIX =
  '公司|集团|大学|学院|研究所|实验室|模型|系统|协议|标准|法案|基金|指数|银行|医院|项目|平台|算法|' +
  '学会|协会|中心|部门|机构|产品|服务|方案|理论|方法|会议|论坛|报告|政策|条例|规定|办法|工程|计划|' +
  '技术|芯片|传感器|数据库|框架|引擎|语言|工具'
const suffixRe = new RegExp('[\\p{Script=Han}]{2,8}(?:' + TERM_SUFFIX + ')', 'gu')
const verbRe =
  /(?:发布|上线|推出|表示|认为|提出|召开|举行|增长|下降|保持|实现|完成|进行|通过|批准|决定|讨论|介绍|说明|指出|强调|提到|关注|支持|反对)/u
const latinRe = /[A-Za-z][A-Za-z0-9·._+-]{1,23}|[A-Za-z0-9]{2,8}[\p{Script=Han}]{1,6}|[\p{Script=Han}]{1,6}[A-Za-z0-9]{2,8}/gu
const quotedRe = /[「《『]([^」》』]{2,14})[」》』]/gu
// "外交部发言人郭嘉昆表示" carries a 2-4 character name that suffix rules miss.
const speakerRe = /([\p{Script=Han}]{2,6})发言人([\p{Script=Han}]{2,4})?(?:表示|指出|强调|说|称|介绍|回答|透露|声明|敦促)/gu
const nameVerbRe = /(?:^|[，。；：、\s])([\p{Script=Han}]{2,4})(?:表示|指出|强调|说|称|介绍|回答|透露|声明|敦促)/gu

export const clean = (s) =>
  String(s ?? '')
    .replace(/[<>]/g, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()

export function publicRow(row) {
  return !!(
    row &&
    typeof row.text === 'string' &&
    reportText(row.text) &&
    !privateTurn(row.text) &&
    !privateTerm(row.text) &&
    !explicitRemoval.test(row.text.trim()) &&
    !row.private &&
    !row.withdrawn &&
    !row.partial &&
    !row.provisional &&
    !row.gapReview &&
    !row.captionCheck &&
    !row.draft &&
    !row.review &&
    !row.repair &&
    !row.unverified &&
    !row.checking &&
    row.visibility !== 'private' &&
    !row.hidden &&
    row.speakerReview == null &&
    row.final !== false
  )
}

const publicBranch = (branch) => branch && publicRow({ ...branch, text: branch.label })
const publicPoint = (point) => publicRow(typeof point === 'string' ? { text: point } : point)

// The decoding prompt may contain terms licensed solely for recognition.
// Keep only previously public, whole lines for a separate semantic check.
// A weak lookup adds nothing to the ASR request or its serialized snapshot.
const publicSummaries = new WeakMap()
export function reviewContext(snapshot) {
  const rows = publicSummaries.get(snapshot) || snapshot?.recent
  const recent = []
  let remaining = 300
  for (const row of (Array.isArray(rows) ? rows : []).slice(-MAX_RECENT)) {
    if (!publicRow(row)) continue
    const text = clean(row.text)
    if (!text || text.length > remaining || !publicRow({ text })) continue
    recent.push({ text })
    remaining -= text.length + 1
  }
  return { recent }
}

// Extract likely proper names from public text without a full Chinese segmenter.
// Ordinary clauses are deliberately not added: a long prompt invites hallucination.
export function extractTerms(texts = []) {
  const counts = new Map()
  const add = (value) => {
    const term = clean(value)
    if (term.length < 2 || term.length > 24 || !/[\p{Script=Han}A-Za-z]/u.test(term)) return
    counts.set(term, (counts.get(term) || 0) + 1)
  }
  for (const raw of texts) {
    const text = clean(raw).slice(0, 400)
    if (!text) continue
    for (const m of text.matchAll(latinRe)) add(m[0])
    for (const m of text.matchAll(quotedRe)) add(m[1])
    for (const m of text.matchAll(suffixRe)) {
      const verb = verbRe.exec(m[0])
      // A leading verb introduces the name; an interior verb ends it.
      if (verb?.index === 0) add(m[0].slice(verb[0].length))
      else add(verb?.index >= 2 ? m[0].slice(0, verb.index) : m[0])
    }
    for (const m of text.matchAll(speakerRe)) {
      add(m[1] + '发言人')
      if (m[2]) add(m[2])
    }
    for (const m of text.matchAll(nameVerbRe))
      if (!/^(?:我们|大家|他们|她们|双方|各方|这个|那个|目前|今天|记者|现场|以上|下面|中方|美方)$/.test(m[1]))
        add(m[1])
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .map(([term]) => term)
}

// Parse the incremental context frame sent over the same listen WebSocket.
// Frame format: "context:" + JSON { hints?, recent?: [{text}], outline?: [{label, points}] }
export function parseContextFrame(raw) {
  if (typeof raw !== 'string' || raw.length > MAX_FRAME || !raw.startsWith('context:')) return null
  try {
    const data = JSON.parse(raw.slice(8))
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null
    const hints = typeof data.hints === 'string' ? data.hints.slice(0, MAX_HINTS) : ''
    const custom = typeof data.custom === 'string' ? data.custom.slice(0, MAX_HINTS) : ''
    const recent = Array.isArray(data.recent)
      ? data.recent
          .filter(publicRow)
          .slice(-5)
          .map((r) => ({ text: clean(r.text).slice(0, 300) }))
      : []
    const outline = Array.isArray(data.outline)
      ? data.outline
          .filter(publicBranch)
          .slice(0, 12)
          .map((b) => ({
            label: clean(b.label).slice(0, 40),
            points: Array.isArray(b.points)
              ? b.points
                  .filter(publicPoint)
                  .slice(0, 4)
                  .map((p) => clean(typeof p === 'string' ? p : p?.text).slice(0, 60))
              : [],
          }))
      : []
    const preset = typeof data.preset === 'string' && termPresets[data.preset] ? data.preset : ''
    const theme = typeof data.theme === 'string' && /^[a-z]{2,16}$/.test(data.theme) ? data.theme : ''
    return { hints, custom, recent, outline, preset, theme }
  } catch {
    return null
  }
}

export function buildAsrContext(
  { hints = '', custom = '', recent = [], outline = [], preset = '' } = {},
  { local = false } = {},
) {
  const raw = [hints, custom].filter(Boolean).join(',')
  const explicit = glossary(raw.slice(0, MAX_HINTS))
  const domain = presetTerms(preset)
  const rows = (Array.isArray(recent) ? recent : []).filter(publicRow).slice(-MAX_RECENT)
  const recentText = rows.map((r) => clean(r.text).slice(0, 120))
  const branches = (Array.isArray(outline) ? outline : []).filter(
    publicBranch,
  )
  const labels = branches.map((b) => clean(b.label).slice(0, 14))
  const points = branches.flatMap((b) =>
    Array.isArray(b.points)
      ? b.points.filter(publicPoint).map((p) => clean(typeof p === 'string' ? p : p?.text).slice(0, 80))
      : [],
  )
  const auto = extractTerms([...recentText, ...labels, ...points])
  const terms = []
  let used = 0
  // Explicit user terms and names extracted from live context outrank generic
  // domain lists: a preset must never crowd out the speaker's actual names.
  for (const candidate of [...termBudget(raw).terms, ...auto, ...labels, ...domain]) {
    const term = clean(candidate)
    if (!term || term.length > 24 || terms.includes(term) || privateTerm(term)) continue
    if (terms.length >= MAX_TERMS || used + term.length > MAX_TERM_CHARS) continue
    terms.push(term)
    used += term.length
  }
  const recentSummary = recentText
    .filter(Boolean)
    .map((t) => t.slice(0, 35))
    .join('；')
    .slice(0, 70)
  const prompt = [
    '以下是普通话访谈，使用简体中文。',
    terms.length ? '涉及：' + terms.join('、') + '。' : '',
    // Whisper treats the prompt as the preceding transcription. Repeatedly
    // seeding it with its own prose can amplify mistakes across turns. Keep
    // contextual proper names here, and public prose for semantic checks.
    recentSummary && !local ? '最近讨论：' + recentSummary : '',
  ]
    .filter(Boolean)
    .join('')
    .slice(0, MAX_PROMPT)
  // Fun-ASR instant hotwords: <=15 chars per term, weight 1-5 (manual = 5).
  const hotwords = {}
  for (const term of terms.slice(0, MAX_HOTWORDS)) {
    if (term.length > 15) continue
    hotwords[term] = explicit.names.has(term) ? 5 : 4
  }
  const snapshot = {
    terms,
    prompt,
    ...(local ? { recent: recentText.map((text) => ({ text })) } : {}),
    keywords: terms.slice(0, 20),
    funContext: prompt.slice(0, MAX_FUN),
    hotwords,
    aliases: explicit.aliases,
    correct: explicit.correct,
  }
  // Never enlarge the earlier excerpt budget or promote a clipped sentence.
  const included = []
  let offset = 0
  for (const row of rows) {
    const text = clean(row.text)
    if (!text) continue
    if (local ? text.length <= 120 : text.length <= 35 && recentSummary.startsWith(text, offset))
      included.push({ text })
    offset += Math.min(text.length, 35) + 1
  }
  publicSummaries.set(snapshot, included)
  return snapshot
}
