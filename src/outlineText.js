// Shared by the renderer and the local service. No dependency on the
// canvas, exports, or credentials belongs in the text and chart parser.
import { seriesFor } from './series.js'

// Persistent slot IDs let a speaker keep a branch in focus during a rewrite.
export const slideTextLimits = Object.freeze({ heading: 6, point: 20 })
export const fieldTextLimits = Object.freeze({ heading: 12, point: 40 })
export function normalizeOutline(raw, limit = 4, maxPoints = 2, headings = false, limits = slideTextLimits) {
  const short = (text, n) =>
    typeof text === 'string' ? Array.from(text.replace(/\s+/g, ' ').trim()).slice(0, n).join('') : ''
  if (!Array.isArray(raw)) return []
  return raw
    .map((b) => ({
      label: short(b?.label, limits.heading),
      points: Array.isArray(b?.points)
        ? [...new Set(b.points.map((p) => short(p, limits.point)).filter(Boolean))].slice(0, maxPoints)
        : [],
    }))
    .filter((b) => b.label && (headings || b.points.length))
    .slice(0, limit)
}

export function parseNotes(text, previous = [], headings = false, limits = slideTextLimits) {
  return readNotes(text, previous, headings, limits, 80)
}

// Editing a long recording is not a fresh slide import. Its existing topics
// can all round-trip, but typing extra lines cannot raise the import limit.
export function editNotes(text, existing, headings = false, limits = slideTextLimits) {
  return readNotes(text, [], headings, limits, Math.max(80, existing.length))
}

function readNotes(text, previous, headings, limits, capacity) {
  const entries = previous.map((b) => ({ ...b, points: [...b.points] }))
  const byLabel = new Map(entries.map((entry) => [entry.label, entry]))
  for (const row of text
    .split(/\n/)
    .map((x) => x.trim())
    .filter(Boolean)) {
    const parts = row.match(/^([^：:]+)[：:](.*)$/u)
    if (!parts || Array.from(parts[1].trim()).length > limits.heading)
      throw Error(
        '每行写一个话题，标题最多 ' + limits.heading + ' 字，例如「现场体验：先看全景；再聚焦分支」',
      )
    const label = parts[1].trim()
    const value = parts[2]
      .split(/[；;]/)
      .map((t) => t.trim())
      .filter(Boolean)
    const same = byLabel.get(label)
    const points = [...new Set([...(same?.points || []), ...value])]
    if (
      !label ||
      (!headings && !points.length) ||
      points.length > 6 ||
      points.some((p) => Array.from(p).length > limits.point)
    )
      throw Error('每个话题放 1–6 个要点，每个要点最多 ' + limits.point + ' 字')
    if (same) same.points = points
    else {
      const entry = { label, points }
      entries.push(entry)
      byLabel.set(label, entry)
    }
  }
  if (entries.length > capacity)
    throw Error(capacity === 80 ? '本场最多 80 个话题，请另存后继续' :
      '可编辑已有的 ' + capacity + ' 个话题。请先保存修改，新增内容可继续收音。')
  return normalizeOutline(entries, capacity, 6, headings, limits)
}
export const asNotes = (outline) => outline.map((b) => b.label + '：' + b.points.join('；')).join('\n')

// A duration can be drawn in a common scale while keeping the original words on screen.
const durations = { 小时: 3600, 分钟: 60, 秒: 1 }
function numeral(raw) {
  if (/^\d+(?:\.\d+)?$/.test(raw)) return Number(raw)
  const digit = (s) => '零一二三四五六七八九'.indexOf(s.replace('两', '二'))
  const m = raw.match(/^([一二两三四五六七八九]?)十([一二三四五六七八九]?)$/)
  if (m) return 10 * (m[1] ? digit(m[1]) : 1) + (m[2] ? digit(m[2]) : 0)
  return raw.length === 1 ? digit(raw) : -1
}

// Convert only explicit durations, using the smaller of the two original
// units as the common bar scale. Keep the spoken amounts for the caption.
export function durationPair(first, second) {
  const factorA = durations[first.unit],
    factorB = durations[second.unit]
  if (!factorA || !factorB) return null
  const unit = factorA < factorB ? first.unit : second.unit
  const a = (numeral(String(first.count)) * factorA) / durations[unit]
  const b = (numeral(String(second.count)) * factorB) / durations[unit]
  if (!Number.isFinite(a + b) || Math.min(a, b) < 0) return null
  return { a: Math.round(a * 100) / 100, b: Math.round(b * 100) / 100, unit }
}

export function timeComparison(text) {
  const paired = text.replace(/(小时|分钟|秒)[。；;]\s*(?=这次|现在|如今|后来|目前)/gu, '$1，')
  for (const line of paired.split(/[。！？!?；;\n]/u)) {
    // Keep only explicit before/after pairs. Ranges, estimates and corrections need human review.
    if (
      /不|没|大约|可能|差不多|至少|左右|超过|假如|如果|预计|大概|将近|不到|约|将来|多于|少于|最多|至多|并非|无法|得要|[~～—-]|[到至]\d/.test(
        line,
      )
    )
      continue
    const amounts = [...line.matchAll(/([\d.零一二两三四五六七八九十百千万几多半]+)\s*(小时|分钟|秒)/gu)]
    if (amounts.length !== 2 || amounts.some((m) => numeral(m[1]) <= 0 || m[1].length > 6)) continue
    const [a, b] = amounts
    const first = line.slice(0, a.index).match(/(以前|原来|过去|之前|上次|原先|最初)[^\n]{0,18}$/)
    const last = line.slice(a.index + a[0].length, b.index).match(/(现在|这次|如今|后来|目前)[^\n]{0,12}$/)
    if (!first || !last || /半|多|几|[到至][零一二两三四五六七八九十]/.test(line)) continue
    return [first[1] + ' ' + a[1] + a[2], last[1] + ' ' + b[1] + b[2]]
  }
  return null
}

// For imported audio keep the question and its answer together when a new turn begins.
export function startsTurn(records, incoming) {
  const n = records.reduce((sum, r) => sum + r.text.length, 0)
  const lead = records[0]?.speaker
  return (
    n >= 145 ||
    records.length >= 9 ||
    (n >= 68 && !!lead && incoming.speaker === lead && records.at(-1).speaker !== lead)
  )
}

export function metricsFor(points) {
  if (points.length !== 2) return null
  if (
    points.some((t) =>
      /约|可能|至少|至多|最多|估计|大概|预计|将近|超过|不足|多于|少于|高于|低于|不|没|更正|左右|[~～]/.test(
        t,
      ),
    )
  )
    return null
  const metrics = points.map((t) =>
    t.match(
      /^([^0-9+-]{1,6}?)\s*(\d{1,6}(?:\.\d{1,2})?|[零一二两三四五六七八九十]{1,3})\s*(分钟|小时|秒|天|%|％|元|万元|美元|人|公里|千米|米|次|个|件)$/u,
    ),
  )
  if (metrics.some((m) => !m || !m[1].trim() || m[1].trim().length > 5 || numeral(m[2]) < 0)) return null
  if (
    metrics[0][1].trim() === metrics[1][1].trim() ||
    (metrics[0][3] !== metrics[1][3] && !metrics.every((m) => durations[m[3]]))
  )
    return null
  const values = metrics.map((m) => numeral(m[2]) * (durations[m[3]] || 1))
  const max = Math.max(...values)
  if (!max || metrics.some((m, i) => /[%％]/.test(m[3]) && values[i] > 100)) return null
  return metrics.map((m, i) => ({
    label: m[1].trim(),
    count: m[2],
    unit: m[3],
    width: (100 * values[i]) / max,
  }))
}

// A single chart decision for the map, artwork picker and speaker's desk.
// A pair may have a trailing note on a map, but the note must remain visible.
export function chartFor(points, label = '') {
  if (
    !points?.length ||
    /[?？]|暂定|假设|计划|目标|更正|纠正|说错|改口|并未|错误|未定|待定|保密|不要上屏|不公开|别上屏|不对|口误|如果|可能|将来|预计|约|至少|至多|估计|待核|有误|其实|并非|没到|取消|下降了|上升了/.test(
      [label, ...points].join('\n'),
    )
  )
    return null
  const series = seriesFor(points, label)
  if (series) return { series, metrics: null }
  if (
    points
      .slice(2)
      .some((p) => /\d|[%％]|[零一二两三四五六七八九十百千万](?:人|元|次|分钟|秒|小时|天|件|个)/u.test(p))
  )
    return null
  const pair =
    points.length === 1
      ? points[0]
          .replace(/[。；;]$/u, '')
          .split(/[，,、；;。\n]/u)
          .map((p) => p.trim())
      : points.slice(0, 2)
  const metrics = metricsFor(pair)
  return metrics ? { series: null, metrics } : null
}

// A complete, explicitly titled list of observations can go straight to a chart.
// Never extract a subset of a turn containing corrections, conditions or other comments.
export function chartTurn(text) {
  const parts = text.trim().match(/^([\p{Script=Han}]{2,6})[，,:：]\s*(.+)$/su)
  if (!parts) return null
  const [, label, list] = parts
  const points = list
    .replace(/[。；;]$/u, '')
    .split(/[，,、；;。\n]+/u)
    .map((s) => s.trim())
  if (points.length < 3 || points.some((p) => p.length > 20) || !seriesFor(points, label)) return null
  return { label, points }
}
