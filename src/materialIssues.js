import { materialError, noticeLabel } from './materialHint.js'

// Transient UI only. A retry holds a File for the failed entry, never a path,
// successfully imported siblings or a whole archive containing rejected items.
export function issue(warnings, options, label, reason, file, link) {
  const text = noticeLabel(label) + ' · ' + reason
  warnings.push(text)
  const retry = file && file.size <= 18 * 1024 * 1024 ? file : undefined
  options?.onIssue?.({ text, label, retry, link })
}

// A choice is identified by its original slot and issue, even if both
// filenames (or both redacted captions) are identical.
export function noticeTarget(item, position, sections) {
  const name = noticeLabel(item.label)
  // A page's first line can serve as its internal image title. Do not
  // read back that paragraph as a caption in an error or button name.
  const owner = item.link?.sectionId && sections.find(s => s.id === item.link.sectionId)
  const caption = owner && !owner.private && !owner.manualOnly && !item.link.limited &&
    item.link.title !== owner.title && noticeLabel(item.link.title, '')
  const target = (position ? '文件 ' + position + ' · ' : '') + '问题 ' + item.serial +
    (caption && !item.text.includes(caption) ? ' · ' + caption : '')
  return { name, target, label: name + '，' + target }
}

// Resolve display positions at render time, after selection, merging and
// undo. A conflicting file is not necessarily the original card's owner.
export function imageContext(notice, position, card, sections) {
  if (!card) return ''
  if (notice.conflict) return position ? '冲突来自文件 ' + position : ''
  const owner = card.sectionId ? sections.findIndex(s => s.id === card.sectionId) : -1
  const page = sections[owner]?.page
  return [
    position && '原图来自文件 ' + position,
    page ? '关联第 ' + page + ' 页' : owner >= 0 && '关联第 ' + (owner + 1) + ' 节',
  ].filter(Boolean).join(' · ')
}

export function importNotices(warnings, pending) {
  const byText = new Map()
  for (const item of pending) {
    if (!byText.has(item.text)) byText.set(item.text, [])
    byText.get(item.text).push(item)
  }
  return warnings.map(text => byText.get(text)?.shift() || { text })
}

export function reattachRetry(candidate, link, base) {
  if (!link?.sectionId) return candidate
  const owner = base.sections.find(s => s.id === link.sectionId)
  if (!owner || owner.private || !candidate.standalone || candidate.images?.length !== 1)
    throw materialError('请为原章节选择一张图片，或直接添加为新文件。')
  return { ...candidate, id: owner.id, attachmentOnly: true,
    images: [{ ...candidate.images[0], title: link.title,
      ...(link.limited && { limited: true, limitedBy: link.limitedBy || 'retry' }) }] }
}

// Ordinary edits invalidate the one-step undo. Keep the diagnostics visible,
// but never attach a retry to a different section after editing or reordering.
export function currentNotices(report, doc) {
  if (!report) return []
  if (report.after === doc) return report.notices
  return report.notices.map(item => {
    if (!item.link?.sectionId) return item
    const before = report.after.sections.find(s => s.id === item.link.sectionId)
    const now = doc.sections.find(s => s.id === item.link.sectionId)
    if (before && now && !now.private && before.text === now.text && before.title === now.title) return item
    return { text: item.text + ' · 原章节已修改，如需补入请单独添加。' }
  })
}
