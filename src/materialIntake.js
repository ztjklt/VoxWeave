import { reattachRetry } from './materialIssues.js'
import { scanReview, reviewLabels } from './materialPrivacy.js'
import { manualCard, manualTerm } from './presentationGrant.js'
import { maxOutline, safePresentation } from './presentation.js'
import { maxSections } from './presentationMaterials.js'
import { appendMaterials, indexMaterials, rebuildMaterials } from './presentationImport.js'

// Clipboard file transfers often also supply a filename or path as text.
// Use the files in preference to that fallback. Never fetch pasted HTML or URLs.
export function receivedFiles(transfer) {
  const files = Array.from(transfer.files || [])
  if (files.length) return files
  return Array.from(transfer.items || [])
    .filter((item) => item.kind === 'file')
    .map((item) => item.getAsFile())
    .filter(Boolean)
}

export function textMaterial(text) {
  return new File([text.trim()], '粘贴的文字.txt', { type: 'text/plain' })
}

export function removeSection(doc, section) {
  const sections = doc.sections.filter((s) => s !== section)
  const cards = doc.cards.map((card) => {
    if (card.sectionId !== section.id) return card
    const { sectionId, ...rest } = card
    return manualCard(rest, 'private')
  })
  const terms = doc.terms
    .filter((term) => term.sectionId !== section.id || term.custom || term.kind === '手填')
    .map((term) => (term.sectionId === section.id ? manualTerm({ ...term, sectionId: '' }, false) : term))
  const outline = sections
    .map((s) => s.text)
    .filter(Boolean)
    .join('\n\n')
  return rebuildMaterials({ ...doc, terms }, sections, cards, outline)
}

const join = (sections) =>
  sections
    .map((s) => s.text)
    .filter(Boolean)
    .join('\n\n')

// Scan every NEW picture locally, including pictures on pages with text.
// Never turn the privacy scan of an illustration into another transcript.
async function recognizeNew(base, doc, options, tick, warnings) {
  const { recognize, signal, scanSignal } = options
  if (!recognize) return doc
  const sections = [...doc.sections]
  const cards = [...doc.cards]
  const byId = new Map(sections.map((s, i) => [s.id, i]))
  const scans = cards.slice(base.cards.length)
  let changed = false
  for (const [i, card] of scans.entries()) {
    signal?.throwIfAborted()
    const pos = byId.get(card.sectionId)
    const old = sections[pos]
    if (old?.private) continue
    const at = base.cards.length + i
    const hold = (reason) => {
      changed = true
      cards[at] = { ...card, visibility: 'private', reviewReason: reason }
      warnings.push((card.title || '图片 ' + (at + 1)) + ' · ' + reviewLabels[reason] + '，请在原图中核对。')
    }
    if (card.src.startsWith('data:image/gif')) {
      hold('animated')
      continue
    }
    let result
    if (!scanSignal?.aborted) {
      await tick(72 + 26 * i / scans.length, '正在本机检查图片', i + 1, scans.length, true)
      try {
        result = await recognize(card.src, scanSignal, { inspect: true })
      } catch {
        signal?.throwIfAborted()
      }
    }
    signal?.throwIfAborted()
    const reason = scanSignal?.aborted ? 'skipped' : scanReview(result)
    if (reason) {
      hold(reason)
      continue
    }
    if (old?.text.trim() || result.empty) continue
    if (!old && sections.length >= maxSections) {
      warnings.push(card.title + ' · 章节已满，已保留原图，未添加识别文字。')
      continue
    }
    const text = result?.text?.trim()
    if (!text || !/[\p{L}\p{N}]{2}/u.test(text)) continue
    const section = {
      ...(old || { id: crypto.randomUUID(), title: card.title }),
      text,
      share: false,
      ocrConfidence: result.confidence,
    }
    const next = [...sections]
    next[pos ?? next.length] = section
    if (join(next).length > maxOutline) {
      warnings.push(card.title + ' · 识别文字超过本场字数上限，已保留原图。')
      continue
    }
    sections[pos ?? sections.length] = section
    if (!old) cards[at] = { ...card, sectionId: section.id }
    changed = true
  }
  return changed ? rebuildMaterials(doc, sections, cards, join(sections)) : doc
}

// Each batch is a transaction. The caller only publishes a validated result.
// A manual preview owns its PDF renderers until the selection is resolved.
export async function organizeMaterials(base, files, options) {
  const { pdf, readImage, progress, signal, selection, preview, yieldFrame } = options
  let last = 0
  function report(percent, label, done, total, scanning = false) {
    signal?.throwIfAborted()
    last = Math.max(last, Math.round(percent))
    progress?.({ percent: last, label, done, total, scanning })
  }
  async function tick(...args) {
    report(...args)
    await yieldFrame?.()
    signal?.throwIfAborted()
  }
  const stage = (start, end, name) => (done, total) => {
    report(start + (end - start) * Math.min(1, done / (total || 1)), name, done, total)
  }
  let batch = options.batch
  let keep = false
  try {
    if (!batch) {
      await tick(1, '正在读取资料')
      batch = await indexMaterials(files, pdf, { signal, onIssue: options.onIssue, onProgress: stage(2, 40, '正在读取资料') })
    }
    signal?.throwIfAborted()
    if (preview && batch.sections.length) {
      keep = true
      return { preview: batch, warnings: batch.warnings }
    }
    let selected = selection || batch.sections.filter((s) => !s.private)
    if (options.link && selected.length) {
      if (selected.length !== 1) throw Error('请选择单张图片以恢复原章节配图。')
      selected = selected.map(s => reattachRetry(s, options.link, base))
    }
    const warnings = [...batch.warnings]
    const skipped = batch.sections.length - selected.length
    if (!selection && skipped)
      warnings.push('已跳过 ' + skipped + ' 项隐藏页或讲者备注。可在详情中单独选择导入。')
    if (!selected.length) {
      if (!warnings.length) warnings.push('未找到可整理的文字或图片。')
      return { doc: base, warnings }
    }
    await tick(42, '正在整理章节与图片')
    const result = await appendMaterials(base, selected, readImage, {
      signal,
      onIssue: options.onIssue,
      onProgress: stage(44, 71, '正在整理章节与图片'),
    })
    warnings.push(...result.warnings)
    const next = await recognizeNew(base, result.doc, options, tick, warnings)
    await tick(99, '正在核对整理结果')
    if (!safePresentation(next)) throw Error('资料格式未通过检查，已保留原有内容。请分批添加。')
    const added = next.sections.length > base.sections.length || next.cards.length > base.cards.length
    report(100, '整理完成')
    return { doc: added ? next : base, warnings }
  } finally {
    if (!keep) batch?.dispose()
  }
}
