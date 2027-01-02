import { materialError, noticeLabel } from './materialHint.js'
import { reattachRetry } from './materialIssues.js'
import { holdDuplicate, inconclusiveScan, scanReview } from './materialPrivacy.js'
import { imageWarning } from './imageReview.js'
import { manualCard, manualTerm } from './presentationGrant.js'
import { maxOutline, safePresentation } from './presentation.js'
import { maxSections, presentationTerms, termKey } from './presentationMaterials.js'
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

// Undo the import, not the withdrawal. The image and identity must both
// belong to the previous document. Never copy a newly imported payload.
export function undoImport(before, after) {
  let changed = false
  const cards = before.cards.map(card => {
    if (card.reviewReason && !inconclusiveScan(card.reviewReason)) return card
    if (!after.cards.some(c => c.reviewReason === 'conflict' &&
        c.id === card.id && c.src === card.src)) return card
    changed = true
    return holdDuplicate(card)
  })
  return changed ? { ...before, cards } : before
}

export function removeSection(doc, section) {
  const sections = doc.sections.filter((s) => s !== section)
  const cards = doc.cards.map((card) => {
    if (card.sectionId !== section.id) return card
    const { sectionId, ...rest } = card
    return manualCard(rest, 'private')
  })
  // The first occurrence owns a repeated name. If that chapter goes
  // away, carry only the refusal to a surviving, independently extracted
  // occurrence. Never copy a deleted chapter's text, reading or aliases.
  let remaining
  const terms = doc.terms.flatMap((term) => {
    if (term.sectionId !== section.id) return [term]
    if (term.custom || term.kind === '手填') return [manualTerm({ ...term, sectionId: '' }, false)]
    if (!term.excluded && !term.private) return []
    remaining ??= new Map(presentationTerms(sections, cards).map(t => [termKey(t), t]))
    const next = remaining.get(termKey(term))
    return next ? [manualTerm(next, false)] : []
  })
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
async function recognizeNew(base, doc, options, tick, warnings, sourceChecks) {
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
    const source = sourceChecks.get(at)
    const fallback = '第 ' + (at + 1) + ' 张图'
    const name = source || old?.manualOnly || card.reviewReason || card.title === old?.title
      ? '' : noticeLabel(card.title, '')
    const explain = reason => {
      // The two stages can report the same card. Keep its existing place
      // and stronger source veto even if the scan is skipped or arrives late.
      const warning = source?.warning ?? warnings.length
      warnings[warning] = imageWarning(at, { source: source?.cause, scan: reason, name, visibility: card.visibility })
      options.onImageCheck?.(warning, at, source?.cause, reason)
    }
    const hold = reason => {
      changed = true
      const reviewReason = card.reviewReason && inconclusiveScan(reason) ? card.reviewReason : reason
      cards[at] = { ...card, visibility: 'private', reviewReason }
      explain(reason)
    }
    if (card.src.startsWith('data:image/gif')) {
      hold('animated')
      continue
    }
    let result
    if (!scanSignal?.aborted) {
      await tick(72 + 26 * i / scans.length, '正在本机检查图片', i + 1, scans.length, true)
      try {
        const captioned = !!old?.text.trim() && old.text.trim() !== card.title.trim() &&
          old.ocrConfidence === undefined && !source && !card.reviewReason
        result = await recognize(card.src, scanSignal, { inspect: true, captioned })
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
    if (!source && old?.ocrConfidence !== undefined) explain('scanned')
    if (card.reviewReason || old?.text.trim() || result.empty) continue
    if (!old && sections.length >= maxSections) {
      warnings.push((name || fallback) + ' · 章节已满，已保留原图，未添加识别文字。')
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
      warnings.push((name || fallback) + ' · 识别文字超过本场字数上限，已保留原图。')
      continue
    }
    sections[pos ?? sections.length] = section
    if (!old) cards[at] = { ...card, sectionId: section.id }
    if (!source) explain('scanned')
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
  // The file picker has two calls into this function. Keep failed entries
  // with the transient preview, never with the saved presentation.
  const deferred = []
  const collect = list => item => list.push(options.receipt ? { ...item, slot: options.receipt.slot } : item)
  try {
    if (!batch) {
      await tick(1, '正在读取资料')
      batch = await indexMaterials(files, pdf, {
        signal, receipt: options.receipt, onIssue: collect(deferred), onProgress: stage(2, 40, '正在读取资料'),
        limited: options.link?.limited && !options.link.sectionId,
      })
    }
    signal?.throwIfAborted()
    if (preview && batch.sections.length) {
      keep = true
      return { preview: deferred.length ? { ...batch, deferred } : batch, warnings: batch.warnings }
    }
    let selected = selection || batch.sections.filter((s) => !s.private)
    options.receipt?.selection(batch.sections, selected)
    // A missing image is indexed before the chapter is de-duplicated.
    // Use only the exact owner kept by appendMaterials. Preserve warning
    // order and never offer a link for a skipped or private chapter.
    const owners = new Map(), appended = []
    function publishIssues() {
      if (!options.onIssue) return
      for (const item of batch.deferred || deferred) {
        const id = item.link?.sectionId
        if (!id) options.onIssue(item)
        else if (!owners.has(id)) options.onIssue({ text: item.text })
        else options.onIssue({ ...item, link: { ...item.link, sectionId: owners.get(id) } })
      }
      for (const item of appended) options.onIssue(item)
    }
    if (options.link?.sectionId) {
      // A bad replacement must leave the original retry (and its chapter)
      // intact instead of replacing it with a new unlinked warning.
      if (!selected.length && batch.warnings.length) throw materialError('未读到可用的配图。请为原章节重新选择一张本地图片。')
      if (selected.length !== 1) throw materialError('请选择单张图片以恢复原章节配图。')
      selected = selected.map(s => reattachRetry(s, options.link, base))
    }
    const warnings = [...batch.warnings]
    const skipped = batch.sections.length - selected.length
    if (!selection && skipped)
      warnings.push('已跳过 ' + skipped + ' 项隐藏页或讲者备注。可在详情中单独选择导入。')
    if (!selected.length) {
      publishIssues()
      if (!warnings.length) warnings.push('未找到可整理的文字或图片。')
      return { doc: base, warnings }
    }
    await tick(42, '正在整理章节与图片')
    const sourceChecks = new Map()
    const result = await appendMaterials(base, selected, readImage, {
      signal,
      receipt: options.receipt,
      onIssue: collect(appended),
      onImageCheck(warning, position, cause) {
        const index = warnings.length + warning
        sourceChecks.set(position, { warning: index, cause })
        options.onImageCheck?.(index, position, cause)
      },
      onOwner: (id, owner) => owners.set(id, owner),
      onProgress: stage(44, 71, '正在整理章节与图片'),
    })
    publishIssues()
    warnings.push(...result.warnings)
    const next = await recognizeNew(base, result.doc, options, tick, warnings, sourceChecks)
    await tick(99, '正在核对整理结果')
    if (!safePresentation(next)) throw materialError('资料格式未通过检查，已保留原有内容。请分批添加。')
    const added = next.sections.length > base.sections.length || next.cards.length > base.cards.length ||
      next.cards.some((c, i) => c.reviewReason === 'conflict' && base.cards[i]?.reviewReason !== 'conflict')
    report(100, '整理完成')
    return { doc: added ? next : base, warnings }
  } finally {
    if (!keep) batch?.dispose()
  }
}
