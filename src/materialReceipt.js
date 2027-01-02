import { materialError, materialHint, noticeFile } from './materialHint.js'
import { organizeMaterials, undoImport } from './materialIntake.js'
import { currentNotices, importNotices } from './materialIssues.js'
import { rememberImageReason } from './imageReview.js'

// A receipt belongs to the open inbox, never to the saved presentation.
// Use the actual input position and attachment object, not a basename or a
// caption. A ZIP is one input. A separate linked image belongs to its file.
function fileReceipt(inputs) {
  const files = inputs.map(file => ({
    slot: Symbol(), name: noticeFile(file.name),
    sections: 0, images: 0, duplicates: 0, skipped: 0,
  }))
  const origins = new WeakMap(), chapters = new Map(), imageSlots = new Map()
  let current
  function owner(id, file) {
    const chapter = chapters.get(id)
    return (chapter?.standalone ? chapter.row : origins.get(file)) || chapter?.row
  }
  return {
    files,
    // Each reader is sequential and has its own receipt. Capture the slot
    // when an issue occurs, before deferred notices are matched to owners.
    get slot() { return current?.slot },
    open(i) { current = files[i] },
    source(item) {
      origins.set(item, current)
      origins.set(item.file, current)
    },
    read(item) { current = origins.get(item) },
    index(sections) {
      for (const { id, standalone } of sections) chapters.set(id, { row: current, standalone })
    },
    append(id, file) { current = owner(id, file) },
    count(key, index) {
      if (!current) return
      current[key]++
      if (key === 'images') imageSlots.set(index, current.slot)
    },
    imageSlot(index) { return imageSlots.get(index) },
    selection(sections, chosen) {
      const keep = new Set(chosen)
      for (const s of sections) if (!keep.has(s)) {
        if (!s.standalone) owner(s.id).skipped++
        for (const image of s.images) owner(s.id, image.file).skipped++
      }
    },
  }
}

export function fileOutcome(row) {
  const labels = [
    row.sections && row.sections + ' 节',
    row.images && row.images + ' 张图',
    row.duplicates && row.duplicates + ' 项已存在',
    row.skipped && row.skipped + ' 项未选',
    row.repaired && '已补入',
  ].filter(Boolean)
  return labels.join(' · ') || '未导入'
}

// Only an open inbox can jump to a card. Keep neither pixels nor titles
// in the link. A moved or replaced card cannot inherit the old target.
const images = new WeakMap()
function attachImage(notice, card, { index, cause, scan, slot }) {
  if (!card || !notice || notice.label) return
  if (!images.has(card)) images.set(card, Symbol())
  rememberImageReason(card, cause, scan)
  if (cause === 'conflict') notice.conflict = true
  if (slot) notice.slot = slot
  notice.imageKey = images.get(card)
  notice.imageIndex = index
}
export function warningImage(notice, doc, checks) {
  if (typeof notice.imageKey !== 'symbol' || !Number.isSafeInteger(notice.imageIndex) || notice.imageIndex < 0)
    return
  const card = doc.cards[notice.imageIndex]
  if (images.get(card) === notice.imageKey && checks.has(card))
    return notice.imageIndex
}

// A receipt may outlive the document it described. When the card no
// longer matches, even the original number could now point to another image.
export function imageNoticeText(notice, image) {
  if (image === undefined && notice.imageIndex !== undefined)
    return '导入时有图片需要核对。资料已变化，请以当前图片列表为准。'
  return notice.text
}

// Keep warnings paired with their own attempt. A queued paste must never
// count as a successful replacement for a different file.
export async function readMaterials(doc, files, options) {
  const receipt = options.batch?.receipt || fileReceipt(files)
  const issues = []
  const imageChecks = new Map()
  let result
  try {
    result = await organizeMaterials(doc, files, { ...options, receipt, onIssue: item => issues.push(item),
      onImageCheck(warning, index, cause, scan) {
        const slot = imageChecks.get(warning)?.slot ?? (cause === 'conflict' ? receipt.slot : receipt.imageSlot(index))
        imageChecks.set(warning, { index, cause, scan, slot })
      } })
  } catch (error) {
    // Reject an unsuitable replacement without discarding a separate paste
    // already queued behind it. The original attachment stays actionable.
    if (options.signal?.aborted) throw error
    const text = materialHint(error)
    if (!options.link?.sectionId) throw materialError(text)
    return { doc, files: receipt.files, notices: [{ text }], added: false }
  }
  if (result.preview) return { preview: { ...result.preview, receipt } }
  const notices = importNotices(result.warnings, issues)
  for (const [warning, check] of imageChecks)
    attachImage(notices[warning], result.doc.cards[check.index], check)
  return {
    doc: result.doc,
    files: receipt.files,
    notices,
    added: receipt.files.some(row => row.sections || row.images),
  }
}

// No-op attempts never consume an import undo. The only data carried
// across unrelated document edits is the revalidated list of diagnostics.
export function finishImport(report, doc, results, retry, draft) {
  // Commit the queue once in the UI, but let undo follow each gesture.
  let next = finishOne(report, doc, results[0], retry, draft)
  for (const result of results.slice(1)) {
    const more = finishOne(next, next.after, result)
    next = { ...more, files: [...next.files, ...more.files] }
  }
  return next
}

function finishOne(report, doc, first, retry, draft) {
  const recent = report?.after === doc ? report : null
  const notices = [...currentNotices(report, doc)]
  const at = retry ? notices.indexOf(retry) : -1
  // A repair within the displayed batch updates one row in place. Reusing
  // a filename, or replacing a warning from an earlier batch, cannot match.
  const row = at >= 0 && recent?.files?.find(f => f.slot === retry.slot)
  let serial = report?.serial || 0
  const created = new Set()
  function fresh(item) {
    created.add(++serial)
    return { ...item, serial, slot: row ? row.slot : item.slot }
  }
  if (at >= 0) {
    if (first.added) notices.splice(at, 1, ...first.notices.map(fresh))
    else {
      // A duplicate or a bad replacement has not filled this slot. Keep
      // its owner, including restrictions, and its exact place in the list.
      const failed = first.notices.filter(n => n.label)
      if (failed.length > 1) {
        // A replacement archive can itself contain several failed entries.
        notices.splice(at + 1, 0, ...first.notices.map(fresh))
      } else {
        // Follow the last readable choice, even when both files have the
        // same basename. Never exchange the chapter, caption or its limits.
        const attempt = failed[0]
        const link = attempt?.link?.limited ? { ...retry.link, limited: true } : retry.link
        const useChoice = attempt?.retry && attempt.link?.sectionId === retry.link?.sectionId
        const current = useChoice ? attempt : retry
        notices[at] = {
          ...retry, link, retry: current.retry, text: current.text, label: current.label,
          detail: first.notices.map(n => n.text).filter(t => t !== current.text).join('。'),
        }
      }
    }
  } else notices.push(...first.notices.map(fresh))
  const files = row ? recent.files.map(file => {
    if (file !== row || !first.added) return file
    const [part] = first.files
    return { ...file, sections: file.sections + part.sections, images: file.images + part.images, repaired: true }
  }) : first.files
  let history = recent?.history || []
  if (first.added) {
    const step = {
      before: doc, files: recent?.files, created,
      replaced: at >= 0 ? { at, retry } : undefined, draft,
    }
    history = [step, ...history.slice(0, 1)]
  }
  return { after: first.doc, files, notices, serial, history }
}

export function undoReceipt(report, doc) {
  if (report?.after !== doc || !report.history.length) return
  const [step, ...history] = report.history
  const after = undoImport(step.before, doc)
  const notices = report.notices.filter(n => !step.created.has(n.serial))
  if (step.replaced) notices.splice(step.replaced.at, 0, step.replaced.retry)
  // Recheck any later failed attachment against the surviving chapters.
  return {
    after, serial: report.serial, files: step.files,
    notices: currentNotices({ after: doc, notices }, after),
    // Every undo goes through undoImport. Carry any newly discovered
    // conflict back to the next snapshot without losing the prior draft.
    history: after === step.before ? history : history.map(entry => ({
      ...entry, before: undoImport(entry.before, after),
    })),
  }
}
