// Transient UI only. A retry holds a File for the failed entry, never a path,
// successfully imported siblings or a whole archive containing rejected items.
export function issue(warnings, options, label, reason, file, link) {
  const text = label + ' · ' + reason
  warnings.push(text)
  const retry = file && file.size <= 18 * 1024 * 1024 ? file : undefined
  options?.onIssue?.({ text, label, retry, link })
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
    throw Error('请为原章节选择一张图片，或直接添加为新文件。')
  return { ...candidate, id: owner.id, attachmentOnly: true,
    images: [{ ...candidate.images[0], title: link.title }] }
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
