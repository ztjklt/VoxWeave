import { startsExchange } from './pen/actionScope.js'
import { unavailable } from './motion/utterance.js'
import { reportPending, reportText } from './reportPolicy.js'
import { reportSource, reportMarkdown } from './ai.js'
import { publicReport } from './publicReport.js'
import { branches, createMap, coverFor } from './model.js'
import { chartFor, fieldTextLimits, slideTextLimits } from './outlineText.js'
export * from './outlineText.js'
import { symbolFor } from './visuals.js'
import { overviewNodes } from './overview.js'
import { spokenExcerpt } from './spokenExcerpt.js'
import { directFinal, recordedSubject } from './spokenSubject.js'
import { isImageProvider } from './artProvider.js'

export function liveMap(session, positions = {}, layout = 'landscape') {
  const base = createMap()
  const nodes = [
    {
      ...base[0],
      label: session.title,
      desc:
        session.subtitle ||
        (session.title === '现场记录'
          ? session.outline.length
            ? '讨论全景'
            : '等待第一段发言'
          : '现场记录'),
      image: coverFor(session),
      abstract: !coverFor(session),
    },
  ]
  if (session.overview && session.outline.length)
    return overviewNodes(session, nodes[0], positions, layout === 'portrait')
  const start = (session.page || 0) * 4
  session.outline.slice(start, start + 4).forEach(({ label, points }, i) => {
    const group = branches[i],
      slot = base.find((n) => n.id === group)
    const side = Math.sign(slot.x)
    const symbol = symbolFor(label, group)
    const emphasis = Object.hasOwn(session.emphasis || {}, label) ? session.emphasis[label] : undefined
    // An excerpt placeholder can use the recurring term for display. The
    // original title stays intact as the key for edits, pictures and sources.
    const placeholder = /^(片段|原文片段|记录)\s*\d+$/.test(label) || /·\d+$/.test(label)
    const decision = (session.structure?.decisions || session.decisions)?.includes(start + i)
    const tier = decision ? 2 : emphasis?.level
    const w = tier === 2 ? 206 : tier === 1 ? 190 : Math.max(151, 62 + label.length * 19)
    nodes.push({
      ...slot,
      label,
      headline: emphasis && placeholder ? emphasis.term : label,
      ...(decision ? { note: '有会议决定', decision: true } : {}),
      symbol,
      w,
      h: tier === 2 ? 101 : tier === 1 ? 79 : slot.h,
      emphasis,
      x: side * 276,
    })
    const photo = session.photos?.[label]
    const { series, metrics } = chartFor(points, label) || {}
    const anchor = photo?.anchor && !series && !metrics ? points.indexOf(photo.anchor) : -1
    const addPicture = () =>
      nodes.push({
        id: group + '-photo',
        group,
        kind: 'photo',
        label: photo.caption || label,
        image: photo.src,
        ...(isImageProvider(photo.generatedBy) && { generatedBy: photo.generatedBy }),
        w: 214,
        h: 136,
        x: side * 515,
        y: slot.y,
      })
    if (photo && anchor < 0) addPicture()
    if (series || metrics) {
      nodes.push({
        id: group + '-0',
        group,
        kind: 'chart',
        series,
        metrics,
        label: series || label.endsWith('对比') ? label : label + '对比',
        w: series ? 236 : 226,
        h: series ? 158 : 150,
        x: side * 515,
        y: slot.y,
      })
    }
    const cite = session.citations?.[label]
    points.forEach((p, k) => {
      if (series || (metrics && k < 2)) return
      const quote = cite?.point === k
      const reaction = session.reactions?.[label]
      const mood = reaction?.point === k ? reaction.mood : null
      nodes.push({
        id: group + '-' + k,
        group,
        kind: quote ? 'quote' : 'text',
        label: p,
        citation: quote ? cite : null,
        mood,
        w: quote || mood ? 236 : 214,
        h: quote ? 136 : mood ? (p.length > 16 ? 98 : 82) : p.length > 10 ? 72 : 54,
        x: side * 515,
        y: slot.y + (k ? 54 : -54),
      })
      if (k === anchor) addPicture()
    })
  })
  const hubs = nodes.filter((n) => n.kind === 'branch')
  for (const b of hubs) {
    const children = nodes.filter((n) => n.group === b.id && n.id !== b.id)
    const h = children.reduce((h, n) => h + n.h + 22, 0) - 22
    const dir = Math.sign(b.y)
    // Center an unpaired column so two opposing arguments sit at eye level.
    const paired = hubs.some((other) => other !== b && Math.sign(other.x) === Math.sign(b.x))
    b.y = paired ? dir * Math.max(Math.abs(b.y), h / 2 + 20) : 0
    let y = b.y - h / 2
    for (const n of children) {
      n.y = y + n.h / 2
      y += n.h + 22
    }
  }
  for (const n of nodes) if (n.group !== 'root') n.symbol = nodes.find((m) => m.id === n.group).symbol
  return nodes.map((n) => ({ ...n, ...positions[n.id] }))
}
export function liveMarkdown(session) {
  const safe = publicReport(session)
  const lines = ['# ' + safe.title, '']
  if (safe.subtitle) lines.push(safe.subtitle, '')
  if (session.aiReport) {
    const { stamp, rows } = reportSource(session)
    if (stamp === session.aiReport.stamp)
      lines.push(
        reportMarkdown(session.aiReport, rows, safe.title)
          .replace(/^# [^\n]+/, '## AI 纪要')
          .replace(/^## (?!AI 纪要)/gm, '### '),
        '',
      )
  }
  const links = safe.structure.links || []
  if (links.length) {
    lines.push('## 议题关联', '')
    for (const link of links)
      lines.push(
        '- ' +
          link.concept +
          ' · ' +
          link.relation +
          ' · ' +
          link.children.map((i) => safe.outline[i].label).join('、') +
          '（第 ' +
          (link.ref + 1) +
          ' 段）',
      )
    lines.push('')
  }
  const groups = safe.structure.groups || []
  if (groups.length) {
    lines.push('## 议题分组', '')
    for (const g of groups)
      lines.push('- ' + g.label + ' · ' + g.children.map((i) => safe.outline[i].label).join('、'))
    lines.push('')
  }
  for (const b of safe.outline) lines.push('## ' + b.label, '', ...b.points.map((p) => '- ' + p), '')
  if (safe.recorded && safe.rows.length)
    lines.push(
      '## 输入记录',
      '',
      ...safe.rows.map((r) => [r.at, r.speaker, r.text].filter(Boolean).join('　') + '\n'),
    )
  const sources = safe.sources
  if (sources.length)
    lines.push(
      '## 配图来源',
      '',
      ...sources.map(m => '- ' + [m.title, m.author, m.license, m.source].filter(Boolean).join(' · ')),
    )
  return lines.join('\n')
}

// Pasted slide text still has the original 20-character limit.
function slideExcerpt(text) {
  const part = text
    .split(/[。！!；;\n]|(?<!\d)[，,]|[，,](?!\d{3}(?!\d))|(?<=[？?])/u)
    .map((x) => x.trim())
    .filter(Boolean)
    .sort((a, b) => Math.min(20, b.length) - Math.min(20, a.length))[0]
  if (!part) return
  // A spoken lead-in can push the last digits or unit past the title limit.
  // Keep the entire claim when removing just that lead-in makes it fit.
  let excerpt = part
  if (Array.from(part).length > slideTextLimits.point) {
    const direct = part.replace(/^(?:再说说|再来看看|我们来看一下|我们再看看|接下来讲讲)/u, '')
    if (Array.from(direct).length <= slideTextLimits.point) excerpt = direct
    else {
      const head = Array.from(part)
        .slice(0, slideTextLimits.point - 1)
        .join('')
      const rest = part.slice(head.length)
      const cut = /^\s*[\d０-９,，.．%％万亿千百元人个座席年月日天时分秒米公斤吨件台张]/u.test(rest)
        ? head.replace(/[+＋−-]?[\d０-９][\d０-９,，.．]*\s*$/u, '').trimEnd()
        : head
      if (!cut) return
      excerpt = cut + '…'
    }
  }
  return { point: excerpt }
}

// Local capture uses excerpts only. The complete original stays in the record.
export function collect(outline, record, records, ref) {
  const chosen = record.recorded
    ? spokenExcerpt(record, fieldTextLimits.point, records, ref)
    : slideExcerpt(record.text)
  if (!chosen) return outline
  // The 80-topic limit belongs to typed slides, not the recording journal.
  // Keep every old topic immutable. Only the last paragraph can be extended.
  const next = outline.slice()
  const room = record.recorded || next.length < 80
  const { point: excerpt, label: subject, boundary } = chosen
  // A quoted name or a pending spelling is still in the journal, but a
  // detached naming phrase cannot establish the speaker's own heading.
  if (subject && !directFinal(record, records, ref)) return outline
  const name = (typeof record.speaker === 'string' && record.speaker) || '记录'
  const last = next.at(-1)?.excerptClosed ? null : next.at(-1)
  // A spoken name is only a heading when the words occur literally in this
  // final. The private byline remains on the original transcript row.
  if (subject && !next.some((b) => b.label === subject)) {
    if (room) next.push({ label: subject, spokenTopic: true, points: [excerpt] })
    return next
  }
  if (record.recorded && last?.spokenTopic && last.points.length < 6 && excerpt.includes(last.label) &&
      (subject || recordedSubject(outline, record, records, ref)) === last.label) {
    if (!last.points.includes(excerpt)) next[next.length - 1] = { ...last, points: [...last.points, excerpt] }
    return next
  }
  // A full paragraph should not turn an adjacent verbatim repeat into a
  // second owner. Retain both transcript rows; never merge across a turn,
  // review, heading, explicit break, or merely similar shortened excerpt.
  if (record.recorded && !boundary && !subject && last?.from === name &&
      last.points.length >= 3 && last.points.at(-1) === excerpt &&
      Number.isSafeInteger(ref) && ref >= 1 && Array.isArray(last.pointSources) && Array.isArray(records)) {
    const source = last.pointSources.at(-1)
    const clean = r => r?.recorded && !r.imported && !r.replayed && !reportPending(r) &&
      reportText(r.text) && r.text.trim().replace(/。$/u, '') === excerpt
    const aligned = last.pointSources.length === last.points.length &&
      last.points.every((_, i) => {
        const n = last.pointSources[i]
        return Number.isSafeInteger(n) && n >= 0 && n < ref && !!records[n] &&
          (!i || last.pointSources[i - 1] < n)
      })
    if (aligned && ref <= records.length && clean(record) &&
        (ref === records.length || (clean(records[ref]) && records[ref].speaker === record.speaker))) {
      let i = ref
      while (i > source && clean(records[i - 1]) && records[i - 1].speaker === record.speaker) i--
      if (i === source) return outline
    }
  }
  // Do not wait for the fourth line and then move a published point.
  // A literal transfer can use the next paragraph's first slot. Keep
  // repeated text, imported slides and incomplete utterances unchanged.
  const exchange = last?.points.length === 2 && last.from === name && record.recorded === true &&
    !boundary && !subject && !last.points.includes(excerpt) && !record.imported && !record.replayed &&
    !record.typed && !unavailable(record) && record.text.trim().replace(/[。！.!]$/u, '') === excerpt &&
    startsExchange(excerpt) && directFinal(record, records, ref)
  if (!last || boundary || exchange || last.from !== name || last.points.length >= 3) {
    if (!room) return next
    let serial = next.length + 1,
      label
    do {
      const suffix = '·' + serial
      label =
        name === '记录'
          ? '片段 ' + serial
          : Array.from(name)
              .slice(0, Math.max(1, 6 - suffix.length))
              .join('') + suffix
      serial++
    } while (next.some((b) => b.label === label))
    next.push({ label, from: name, points: [excerpt] })
  } else if (!last.points.includes(excerpt)) next[next.length - 1] = { ...last, points: [...last.points, excerpt] }
  return next
}
