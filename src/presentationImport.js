import { imageFileTitle, materialError, materialHint, noticeFile, noticeLabel } from './materialHint.js'
import { imageWarning } from './imageReview.js'
import { replaceMaterialImages } from './materialMarkdown.js'
import { introduction } from './recommendedCards.js'
import { rememberPage } from './pagePhrases.js'
import { issue } from './materialIssues.js'
import { holdDuplicate, printNotice, printRestriction, restrictedSource, sensitivePrint } from './materialPrivacy.js'
import { hiddenSpeech } from './speechRelations.js'
import { unzipSync } from 'fflate'
import { DOMParser, onErrorStopParsing } from '@xmldom/xmldom'
import { maxCards, maxImageData, maxOutline } from './presentation.js'
import { recheckGrants, releaseRecommendations } from './presentationGrant.js'
import {
  isTextMaterial,
  materialText,
  materialBatch,
  photoMatches,
  sourceLimited,
  raster as mime,
} from './materialArchive.js'
import {
  maxSections,
  maxTerms,
  preparePresentation,
  presentationTerms,
  termKey,
  textSections,
} from './presentationMaterials.js'

const MB = 1024 * 1024
const key = () => crypto.randomUUID()
const ext = (name) => name.split('.').at(-1).toLowerCase()
const decode = (bytes) => new TextDecoder('utf-8', { fatal: true }).decode(bytes)
const unit = (title, text = '', fields = {}) => ({
  id: key(),
  title: title.slice(0, 80),
  text,
  images: [],
  share: false,
  ...fields,
})
const nodes = (root, local) => (root ? Array.from(root.getElementsByTagNameNS('*', local)) : [])
const first = (root, local) => nodes(root, local)[0]
const textOf = (p) =>
  nodes(p, 't')
    .map((t) => t.textContent)
    .join('')
    .trim()
const relId = (elem, key) => Array.from(elem.attributes).find((a) => a.localName === key && a.prefix)?.value

// Read cached cell text only. Never open workbook connections or execute
// formulas. Omit hidden sheets, rows and columns even from local term guesses.
function spreadsheet(xml, links) {
  const path = 'xl/workbook.xml'
  const map = links(path)
  const sheets = nodes(xml(path), 'sheet')
  if (sheets.length > maxSections) throw materialError('工作表太多，请按需拆分后添加。')
  const strings = nodes(xml('xl/sharedStrings.xml'), 'si').map(textOf)
  const sections = [],
    warnings = []
  let budget = 1024 * 1024
  const seen = new Set()
  for (const sheet of sheets) {
    if ((sheet.getAttribute('state') || 'visible') !== 'visible') continue
    const name = sheet.getAttribute('name') || '工作表'
    const file = map.get(relId(sheet, 'id'))
    if (seen.has(file)) continue
    seen.add(file)
    const root = file && /^xl\/worksheets\//u.test(file) && xml(file)
    if (!root) {
      warnings.push(noticeLabel(name, '工作表') + ' · 工作表缺失或为外部引用。请检查原工作簿。')
      continue
    }
    const hidden = (node) => /^(?:1|true|on)$/iu.test(node.getAttribute('hidden'))
    // Difference array keeps overlapping ranges linear in the number of
    // declarations rather than declarations times 16,384 columns.
    const blocked = new Int32Array(16386)
    for (const col of nodes(root, 'col').filter(hidden)) {
      const lo = Number(col.getAttribute('min')),
        hi = Number(col.getAttribute('max'))
      if (!Number.isInteger(lo) || !Number.isInteger(hi) || lo < 1 || hi < lo || hi > 16384)
        throw materialError('无法确认隐藏列范围，请用可见数据另存为 CSV。')
      blocked[lo]++
      blocked[hi + 1]--
    }
    const restricted = blocked.some((n) => n !== 0)
    if (restricted) for (let i = 1; i < blocked.length; i++) blocked[i] += blocked[i - 1]
    const rows = []
    for (const row of nodes(root, 'row')) {
      if (hidden(row)) continue
      const values = []
      for (const cell of nodes(row, 'c')) {
        const col = cell.getAttribute('r')?.match(/^[A-Z]+/u)?.[0]
        const index = col && [...col].reduce((v, c) => v * 26 + c.charCodeAt(0) - 64, 0)
        if (restricted && (!index || index > 16384 || blocked[index])) continue
        const type = cell.getAttribute('t')
        const raw = first(cell, 'v')?.textContent || ''
        const value =
          type === 's'
            ? /^\d+$/u.test(raw) && strings[Number(raw)]
            : type === 'inlineStr'
              ? textOf(cell)
              : raw
        if (value) {
          if ((budget -= value.length + 1) < 0) throw materialError('表格内容过长，请选取需要的行另存。')
          values.push(value)
        }
      }
      if (values.length) rows.push(values.join(' · '))
    }
    if (rows.length) {
      const parts = textSections(rows.join('\n'), key())
      for (const [i, s] of parts.entries()) {
        if (sections.length >= maxSections) throw materialError('表格过长，请分批添加。')
        sections.push({ ...s, images: [], title: (name + (i ? ' · ' + (i + 1) : '')).slice(0, 80) })
      }
    }
  }
  if (!sections.length) throw materialError('没有可读取的公开单元格，请检查工作表或改用 CSV。')
  return { sections, warnings }
}

function resolvePart(from, path) {
  if (!path || /[:?#\\]/u.test(path) || path.startsWith('//')) return
  const stack = path.startsWith('/') ? [] : from.split('/').slice(0, -1)
  for (const part of path.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') {
      if (!stack.length) return
      stack.pop()
    } else stack.push(part)
  }
  return stack.join('/')
}

// Only inspect the XML parts and local raster assets we can actually use.
// Never open OLE objects, run macros, expand entities or dereference a URL.
export function indexOffice(data, kind, budget = { remaining: 64 * MB }, missing) {
  try {
    return readOffice(data, kind, budget, missing)
  } catch (error) {
    throw materialError(materialHint(error, kind))
  }
}

function readOffice(data, kind, budget, missing) {
  let count = 0
  const files = unzipSync(data, {
    filter({ name, originalSize, size }) {
      if (++count > 4096) throw materialError('压缩包条目太多，请拆分导入。')
      if (
        kind === 'xlsx'
          ? !/^xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/iu.test(
              name,
            )
          : !/^(?:ppt\/(?:presentation\.xml|_rels\/presentation\.xml\.rels|(?:slides|notesSlides)\/(?:_rels\/)?(?:slide|notesSlide)\d+\.xml(?:\.rels)?)|word\/(?:document\.xml|_rels\/document\.xml\.rels)|(?:word|ppt)\/media\/[^/]+\.(?:jpe?g|png|webp|gif))$/iu.test(
              name,
            )
      )
        return false
      const len = Math.max(size, originalSize)
      if (
        !Number.isSafeInteger(len) ||
        len > (name.includes('/media/') ? 18 : 6) * MB ||
        len > budget.remaining
      )
        throw materialError('文档解压后过大，请压缩图片或分批导入。')
      budget.remaining -= len
      return true
    },
  })
  function xml(name) {
    if (!files[name]) return null
    const text = decode(files[name])
    if (/<!\s*(?:DOCTYPE|ENTITY)/iu.test(text)) throw materialError('文档包含外部声明，已停止读取。请重新选择不含外部声明的副本。')
    return new DOMParser({ onError: onErrorStopParsing }).parseFromString(text, 'application/xml')
  }
  const omittedLimits = new WeakMap()
  function links(name) {
    const relations = xml(name.replace(/([^/]+)$/u, '_rels/$1.rels'))
    const map = new Map(), held = new Set()
    for (const rel of nodes(relations, 'Relationship')) {
      const id = rel.getAttribute('Id'), path = rel.getAttribute('Target')
      const target = rel.getAttribute('TargetMode') !== 'External' && resolvePart(name, path)
      if (target && files[target]) map.set(id, target)
      else if (missing && path?.split(/[\\/]/u).some(restrictedSource)) held.add(id)
    }
    if (held.size) omittedLimits.set(map, held)
    return map
  }
  if (kind === 'xlsx') return spreadsheet(xml, links)
  const sections = [],
    warnings = []
  const media = new Map()
  function imageCaption(image, root) {
    const captions = []
    let limited = false
    const remember = (node, own = true) => {
      if (restrictedSource(node?.getAttribute('name'))) limited = true
      for (const key of ['descr', 'title']) {
        const value = node?.getAttribute(key)?.trim()
        if (value && own) captions.push(value)
        if (value && (own ? restricted(value) : restrictedSource(value))) limited = true
      }
    }
    for (let node = image.parentNode; node && node !== root; node = node.parentNode) {
      if (node.localName === 'pic') remember(first(node, 'cNvPr'))
      // A group may restrict its children but never name them. Only read
      // that group's own properties, not the first picture in the group.
      if (node.localName === 'grpSp') {
        const props = Array.from(node.childNodes).find(child => child.localName === 'nvGrpSpPr')
        if (props) remember(first(props, 'cNvPr'), false)
      }
      // Word often stores the description on the enclosing drawing. Never
      // take a neighbouring picture's caption or apply a group's to one part.
      if (kind === 'docx' && (node.localName === 'inline' || node.localName === 'anchor')) {
        remember(first(node, 'docPr'), nodes(node, 'blip').length === 1)
        break
      }
    }
    return { captions, limited }
  }
  function images(root, map, section) {
    for (const image of nodes(root, 'blip')) {
      const embed = relId(image, 'embed')
      const path = map.get(embed)
      const type = path && mime[ext(path)]
      const { captions, limited } = imageCaption(image, root)
      const title = (captions[0] || section.title).slice(0, 80)
      if (!type || !/^(.+?)\/media\//u.test(path)) {
        // Preserve only the owner of this missing slot, never a target URL.
        const held = limited || omittedLimits.get(map)?.has(embed || relId(image, 'link'))
        missing?.set(warnings.length, { sectionId: section.id, title,
          ...(held && { limited: true, limitedBy: limited ? 'object' : 'source' }) })
        const place = section.page ? '第 ' + section.page + ' 页' : '第 ' + sections.length + ' 节'
        warnings.push(place + ' · 图片缺失、外链或格式不支持，请重新选择本地原图。')
        continue
      }
      // Retrying an embedded image re-enters the file picker pipeline.
      // A bare Blob has no name. Do not use the archive's internal path.
      if (!media.has(path)) media.set(path, new File([files[path]], '配图.' + ext(path), { type }))
      section.images.push({ title, file: media.get(path),
        ...((limited || path.split('/').some(restrictedSource)) && {
          limited: true, limitedBy: limited ? 'object' : 'source',
        }) })
    }
  }
  if (kind === 'pptx') {
    const index = 'ppt/presentation.xml'
    const order = nodes(xml(index), 'sldId')
    const list = links(index)
    const slides = order.length
      ? order.map((s) => list.get(relId(s, 'id')))
      : Object.keys(files)
          .filter((path) => /^ppt\/slides\/slide\d+\.xml$/u.test(path))
          .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    if (slides.length > maxSections)
      throw materialError('共 ' + slides.length + ' 页，请拆成每批不超过 ' + maxSections + ' 页。')
    for (const [i, name] of slides.entries()) {
      const page = i + 1
      const slide = xml(name)
      if (!slide) {
        warnings.push('第 ' + page + ' 页未读出。')
        continue
      }
      const map = links(name)
      const hidden = /^(?:0|false|off)$/iu.test(slide.documentElement.getAttribute('show'))
      const lines = nodes(slide, 'p').map(textOf).filter(Boolean)
      const section = unit(lines[0] || '幻灯片 ' + page, lines.join('\n'), {
        page,
        ...(hidden && { private: true }),
      })
      images(slide, map, section)
      sections.push(section)
      const notes = xml([...map.values()].find((x) => x.startsWith('ppt/notesSlides/')))
      const text = nodes(notes, 'sp')
        .filter(
          (sp) => !['sldImg', 'sldNum', 'dt', 'hdr', 'ftr'].includes(first(sp, 'ph')?.getAttribute('type')),
        )
        .flatMap((sp) => nodes(sp, 'p').map(textOf))
        .filter(Boolean)
        .join('\n')
      if (text) sections.push(unit('讲者备注 · ' + page, text, { page, private: true }))
    }
  } else {
    const name = 'word/document.xml',
      map = links(name)
    let current, holdDepth = Infinity
    for (const p of nodes(xml(name), 'p')) {
      const text = textOf(p)
      const style = first(p, 'pStyle')?.getAttribute('w:val') || ''
      if (!text && !first(p, 'blip')) continue
      const heading = /^(?:heading|title|标题|[1-6]$)/iu.test(style)
      if (heading) {
        const level = /^(?:(?:heading|标题)\s*)?([1-9])$/iu.exec(style)
        const depth = level ? Number(level[1]) : /^title$/iu.test(style) ? 0 : 1
        if (depth <= holdDepth) holdDepth = restrictedSource(text) ? depth : Infinity
      }
      if (!current || heading || current.text.length > 900) {
        current = unit(text.split(/[。？！]/u)[0] || '段落 ' + (sections.length + 1))
        if (holdDepth < Infinity) current.manualOnly = true
        sections.push(current)
      }
      if (text) current.text += (current.text ? '\n' : '') + text
      images(p, map, current)
    }
  }
  // Preserve dividers in a real deck and owners for unresolved pictures.
  // A completely empty file would otherwise add an invisible chapter.
  if (!sections.length || (!warnings.length && sections.every(s => !s.text && !s.images.length)))
    throw materialError('未找到能读取的文字或图片。请检查文件内容后重新选择。')
  return { sections, warnings }
}

const hasHeading = text => /^[ \t]*#{1,6}[ \t]+\S/mu.test(text)

// Pasting into the full editor and the inbox must agree on heading
// boundaries. Plain text never resolves image paths. Reject overflow here
// so that updating the editor cannot replace a valid draft with a prefix.
export function outlineSections(text) {
  if (!hasHeading(text)) {
    const parts = textSections(text)
    return text.split(/\n/u).some(line => printNotice(line) === 'file')
      ? parts.map(s => ({ ...s, manualOnly: true })) : parts
  }
  const warnings = []
  const parts = textIndex({ kind: 'txt', file: { name: '大纲' } }, text, [], new Set(), warnings)
  if (warnings.length) return
  return parts.map(({ images, ...s }, i) => ({ ...s, id: 's' + (i + 1) }))
}

function textIndex(item, text, photos, linked, warnings, options) {
  const { file, kind } = item
  const attachments = []
  // A user's literal private-use characters must not become image references.
  const prefix = text.includes('\uE000') ? '\uE000' + key() : '\uE000'
  const marker = new RegExp(prefix + '(\\d+)\uE001', 'gu')
  // Evaluate the complete caption before shortening it for the card. Keep
  // the decision here, never the omitted content in the imported material.
  const limitedCaptions = new Set()
  const restrictedCaptions = new Set()
  const attach = ({ hiddenName, ...ref }, tooltip) => {
    const restrictedCaption = restricted(ref.title) || hiddenName
    const limitedBy = ref.limited || sourceLimited(ref.file) ? 'source' : hiddenName ? 'hiddenName' :
      restrictedCaption || (tooltip && restricted(tooltip)) ? 'caption' : undefined
    const index = attachments.push({ ...ref, title: ref.title.slice(0, 80),
      ...(limitedBy && { limited: true, limitedBy }) })
    if (restrictedCaption) restrictedCaptions.add(index)
    if (limitedBy) limitedCaptions.add(index)
    return prefix + index + '\uE001'
  }
  const limitedCaption = text => limitedCaptions.size &&
    Array.from(text.matchAll(marker)).some(([, n]) => limitedCaptions.has(Number(n)))
  const markdown = kind === 'md' || kind === 'markdown'
  const headed = markdown || ((kind === 'txt' || kind === 'text') && hasHeading(text))
  if (markdown) {
    // Soft line breaks are legal in a description. A Markdown title can
    // supply a separate restriction even if the visible caption is benign.
    text = replaceMaterialImages(text, (alt, local, tooltip) => {
      try {
        local = decodeURIComponent(local).replaceAll('\\', '/')
      } catch {
        local = ''
      }
      if (
        !local ||
        /^(?:[a-z]+:|[\\/])/iu.test(local) ||
        (!item.group && /(?:^|\/)\.\.(?:\/|$)/u.test(local))
      ) {
        return attach({ title: alt, reason: '未读取外部图片或越界路径。' }, tooltip)
      }
      const matches = photoMatches(item, photos, local)
      // A loose drop resolves by basename. Even when the OS has stripped
      // folders from the File, the author's reference still has its scope.
      const limited = local.split('/').some(restrictedSource)
      if (matches.length !== 1) {
        const name = alt || noticeFile(local, '') || imageFileTitle(local)
        return attach({ title: alt, label: (name || '未附图片').slice(0, 80), limited: limited || !name,
          reason: '找不到唯一配图，请重新选择本地原图。' }, tooltip)
      }
      const photo = matches[0]
      linked.add(photo)
      // A supplied caption does not depend on a camera's numeric filename.
      // Always check sourceLimited on the original File, even with an alt.
      const title = alt || imageFileTitle(photo.file.name)
      return attach({ file: photo.file, title: title || '图片',
        ...(!title && { hiddenName: true }), ...(!item.group && limited && { limited }) }, tooltip)
    })
  }
  const parts = textSections(text, key(), attachments.length ? marker : undefined, headed)
  // A semantic split such as "下面是…" is not an authorization boundary.
  // Bind a next-image notice before selection, even when the attachment is
  // missing. Never carry it past a real heading or out of this file.
  let fileNotice = sourceLimited(file) ? 'documentSource' : undefined
  const marked = new Set()
  if (headed || /[本整全]/u.test(text)) {
    let pending = false
    for (const line of text.split(/\n+/u)) {
      if (/^\s*#{1,6}\s/u.test(line)) pending = false
      const hit = pending && line.match(marker)?.[0]
      if (hit) {
        marked.add(hit)
        pending = false
      }
      const scope = printNotice(line)
      if (scope === 'file') fileNotice = 'document'
      if (scope === 'next') pending = true
    }
  }
  if (parts.length > maxSections) {
    parts.length = maxSections
    issue(warnings, options, noticeFile(file.name), '超出 ' + maxSections + ' 节，后续章节及配图未导入，请分批添加。',
      undefined, fileNotice ? { limited: true } : undefined)
  }
  let chapter = '', holdDepth = Infinity
  return parts.map(({ markdownHeading, ...s }) => {
    const images = [], protectedTitles = []
    let restrictedCaption = false
    const body = s.text.replace(marker, (raw, n) => {
      const a = attachments[Number(n) - 1]
      if (!a) return raw
      if (restrictedCaptions.has(Number(n))) restrictedCaption = true
      if (a.limited || marked.has(raw)) protectedTitles.push(a.title)
      const limitedBy = fileNotice || (marked.has(raw) ? 'next' : a.limitedBy)
      const hold = limitedBy && { limited: true, limitedBy }
      if (a.reason) {
        const name = a.label || a.title || '未附图片'
        issue(warnings, options, name, a.reason, null, { sectionId: s.id, title: name, ...hold })
      } else images.push(hold ? { ...a, ...hold } : a)
      return a?.title || ''
    })
    const title = body.split(/[。！？\n]/u)[0].replace(/^#+\s*/u, '').slice(0, 80) || imageFileTitle(file.name) || '此章节'
    // Read a whole heading before shortening it. Its refusal follows
    // descendants and length splits, even when only one child is selected.
    // Never copy a private parent title into the imported child.
    if (markdownHeading) {
      chapter = title
      const depth = /^#+/u.exec(markdownHeading)[0].length
      const heading = markdownHeading.replace(marker, (_, n) => attachments[Number(n) - 1]?.title || '')
      if (depth <= holdDepth) holdDepth = limitedCaption(markdownHeading) || restricted(heading) ? depth : Infinity
    }
    // A tooltip or photo folder limits its own attachment. A visible
    // restriction in the chapter still limits the entire passage. Read a
    // full caption before truncation so a hidden suffix cannot undo that.
    // A name extracted from a restricted caption would otherwise become
    // a one-click term or cue for the neighbouring picture. Keep the
    // speaker's original text and manual controls in that ambiguous case.
    const captionNames = () => {
      if (!protectedTitles.length) return false
      const labels = protectedTitles.map(name => termKey({ name })).filter(Boolean)
      const contains = name => {
        if (!name) return false
        const needle = termKey({ name })
        return labels.some(label => label.includes(needle))
      }
      if (body.split('\n').some(line => contains(introduction(line.normalize('NFKC').trim())))) return true
      return presentationTerms([{ ...s, title: chapter || title, text: body }], []).some(t => {
        // A two-character common word already in the independent heading
        // cannot introduce a picture. Keep named and quoted terms protected.
        if (t.kind === '常用词' && /^\p{Script=Han}{2}$/u.test(t.name) && chapter.includes(t.name)) return false
        return contains(t.name)
      })
    }
    const manualOnly = !!fileNotice || (headed && (holdDepth < Infinity ||
      restrictedCaption || restricted(body) || captionNames()))
    return { ...s, images, text: body, title: chapter || title, ...(manualOnly && { manualOnly }) }
  })
}

const restricted = text => sensitivePrint(text) || hiddenSpeech(text) ||
  /仅限(?:本人|讲者|内部)|未授权|(?:不(?:可|得|能|要)?|禁止?|勿)(?:分享|外发|外传|公开|展示|投屏|投影|上传)/u.test(text)

// Yield between groups of files so progress, cancel and paint can run even
// when the browser resolves local reads immediately.
function progress({ onProgress, signal }, total) {
  let last = Date.now()
  return async (done, label) => {
    signal?.throwIfAborted()
    onProgress?.(done, total, label)
    if (Date.now() - last >= 24) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      last = Date.now()
    }
    signal?.throwIfAborted()
  }
}

async function readBytes(file) {
  try {
    return new Uint8Array(await file.arrayBuffer())
  } catch {
    throw materialError('本机未能读取文件。请确认文件仍在原处且有权读取，然后重新选择。')
  }
}

// Page warnings come from a separate reader. Accept only the two local
// text-layer notices, never a diagnostic returned by the PDF library.
function pageNotice(message) {
  if (typeof message === 'string' &&
      /^第 [1-9]\d{0,2} 页(?:文字层读取失败。|无文字层，将作为图片，请核对或补充文字。)$/u.test(message))
    return message
  return '部分页面未能完整读取，请核对后再导入。'
}

export async function indexMaterials(files, pdf, options = {}) {
  const linked = new Set(),
    warnings = [],
    sections = [],
    cleanup = []
  const signal = options.signal
  signal?.throwIfAborted()
  const batch = await materialBatch(Array.from(files), warnings, options)
  const photos = batch.filter((item) => item.image)
  const report = progress(options, Math.max(1, batch.length))
  const dispose = () => {
    for (const clear of cleanup.splice(0)) clear()
  }
  try {
    let done = 0,
      textBudget = 4 * MB,
      openPdfs = 0
    const officeBudget = { remaining: 64 * MB }
    const ordered = [...batch.filter((item) => !item.image), ...photos]
    for (const item of ordered) {
      const { file, kind, image } = item
      const name = noticeFile(file.name)
      await report(done, name)
      options.receipt?.read(item)
      const first = sections.length
      try {
        if (image) {
          if (!linked.has(item)) {
            const title = imageFileTitle(file.name)
            sections.push(unit(title || '图片', '', { standalone: true,
              images: [{ file, title: title || '图片', ...(!title && { limited: true, limitedBy: 'hiddenName' }) }] }))
          }
        } else if (isTextMaterial(kind)) {
          const text = materialText(await readBytes(file), kind)
          if (text.length > textBudget) throw materialError('同批文字过多，请分批添加。')
          textBudget -= text.length
          sections.push(...textIndex(item, text, photos, linked, warnings, options))
        } else {
          if (kind === 'pdf' && openPdfs >= 12) throw materialError('单批最多同时打开 12 份 PDF，其余请分批添加。')
          const data = await readBytes(file)
          signal?.throwIfAborted()
          const missing = new Map()
          const result = kind === 'pdf' ? await pdf(data) : indexOffice(data, kind, officeBudget, missing)
          if (result.dispose) cleanup.push(result.dispose)
          if (kind === 'pdf') openPdfs++
          // Apply a whole-file notice before selecting a subset of pages.
          // Notes, hidden slides and unrelated files are not instructions
          // for the visible document. Never copy a notice into its pages.
          const held = sourceLimited(file) ? 'documentSource' : result.sections.some(s => !s.private &&
            s.text?.split(/\n/u).some(line => printNotice(line) === 'file')) ? 'document' : undefined
          for (const s of result.sections)
            sections.push(held && !s.private ? { ...s, manualOnly: true,
              images: s.images.map(image => ({ ...image, limitedBy: image.limitedBy || held })) } : s)
          for (const [i, message] of result.warnings.entries()) {
            // PDF text-layer notices describe pages that may still render.
            if (kind === 'pdf') warnings.push(name + ' · ' + pageNotice(message))
            else {
              const owner = missing.get(i)
              issue(warnings, options, name, message, undefined, held ? { ...owner, limited: true, limitedBy: held } : owner)
            }
          }
        }
      } catch (err) {
        signal?.throwIfAborted()
        const reason = materialHint(err, isTextMaterial(kind) ? 'text' : kind)
        issue(warnings, options, name, reason, file, sourceLimited(file) ? { limited: true } : undefined)
      }
      options.receipt?.index(sections.slice(first))
      done++
    }
    await report(Math.max(1, done), '已读取')
    return { sections, warnings, dispose }
  } catch (err) {
    dispose()
    throw err
  }
}

// Preserve explicit edits and selections while refreshing inferred candidates.
export function rebuildMaterials(base, sections, cards, outline) {
  // An edited or replaced chapter can invalidate inferred names and cues.
  // Recompute its suggestions, preserving grants on untouched chapters.
  if (sections !== base.sections && base.sections?.length) {
    const byId = new Map(sections.map((s) => [s.id, s]))
    const changed = new Set(
      base.sections
        .filter((s) => {
          const next = byId.get(s.id)
          return !next || next.text !== s.text || next.title !== s.title || next.private !== s.private
        })
        .map((s) => s.id),
    )
    if (changed.size) {
      base = releaseRecommendations({ ...base, cards }, (item) => changed.has(item.sectionId))
      cards = base.cards
    }
  }
  const custom = (base.terms || []).filter(
    (t) => t.selected || t.excluded || t.private || t.custom || t.aliases || t.reading || t.kind === '手填',
  )
  const seen = new Set(custom.map(termKey))
  const terms = [...custom, ...presentationTerms(sections, cards).filter((t) => !seen.has(termKey(t)))].slice(
    0,
    maxTerms,
  )
  return recheckGrants(preparePresentation({ outline, sections, cards, terms }))
}

export async function appendMaterials(value, selected, readImage, options = {}) {
  const signal = options.signal
  signal?.throwIfAborted()
  const units = selected.reduce((total, s) => total + 1 + s.images.length, 0)
  const report = progress(options, Math.max(1, units))
  let done = 0
  const base = value.version === 2 ? value : preparePresentation(value)
  let outline = base.outline
  let size = base.cards.reduce((total, c) => total + c.src.length, 0)
  const sections = [...base.sections],
    cards = [...base.cards],
    warnings = []
  const limitedSection = s => s.private || s.manualOnly || printRestriction(s.title) || printRestriction(s.text)
  const limited = id => id && sections.some(s => s.id === id && limitedSection(s))
  for (const { images, standalone, attachmentOnly, render, ...item } of selected) {
    const label = item.page ? '第 ' + item.page + ' 页'
      : item.private || item.manualOnly || item.text?.startsWith(item.title) ? '此章节' : noticeLabel(item.title, '此章节')
    await report(done++, label)
    options.receipt?.append(item.id)
    let owner = attachmentOnly ? item.id : undefined
    // Only an exact match can stand in for a previous section. In particular,
    // two same-named chapters with different text must remain independent.
    if (!standalone && item.text) {
      const same = sections.find(s => s.title === item.title && s.text === item.text &&
        s.page === item.page && !!s.private === !!item.private && !!s.manualOnly === !!item.manualOnly)
      if (same) {
        owner = same.id
        options.receipt?.count('duplicates')
        warnings.push(label + ' · 本节内容重复，保留已有文字并核对附图。')
      }
    }
    if (!standalone && !owner) {
      const next = item.text ? [outline, item.text].filter(Boolean).join('\n\n') : outline
      if (next.length > maxOutline || sections.length >= maxSections) {
        const hold = limitedSection(item) || images.some(a => a.limited || sourceLimited(a.file))
        issue(warnings, options, label, '超出 20,000 字或 ' + maxSections + ' 节限制，未导入本节及附图。',
          undefined, hold ? { limited: true } : undefined)
        done += images.length
        continue
      }
      outline = next
      sections.push(item)
      if (item.text) options.receipt?.count('sections')
      owner = item.id
    }
    if (owner && !item.private) options.onOwner?.(item.id, owner)
    const restrictedOwner = limited(owner)
    const section = owner && sections.find(s => s.id === owner)
    for (const { file, title, render, limited: caption, limitedBy } of images) {
      options.receipt?.append(item.id, file)
      const origin = sourceLimited(file)
      const marked = caption || origin || printRestriction(title)
      // A page veto already lives on its owner. Do not make it a new
      // card-level veto, or let a later successful scan clear its notice.
      const source = section?.private ? 'hidden' : origin ? 'source' : limitedBy ||
        (marked ? 'caption' : restrictedOwner ? 'section' : undefined)
      const retryLink = owner || marked ? {
        ...(owner && { sectionId: owner, title }),
        ...(marked && { limited: true, limitedBy: source }),
      } : undefined
      // The source title stays on the retry link for reattachment. A
      // reader-generated fallback may contain the first sentence of a page.
      const imageLabel = section && (restrictedOwner || marked || render || title === section.title)
        ? (section.page ? '第 ' + section.page + ' 页' : '第 ' + (sections.indexOf(section) + 1) + ' 节') + '配图'
        : title || label || '未命名图片'
      await report(done++, noticeLabel(imageLabel, '图片'))
      try {
        // At capacity a restricted duplicate can still change a grant.
        if (cards.length >= maxCards && !restrictedOwner && !marked) throw materialError('已达 24 张图片上限。')
        if (file && (!Object.values(mime).includes(file.type) || file.size > 18 * MB))
          throw materialError('请选择 18 MB 以内的 PNG、JPG、WebP 或 GIF。')
        const src = render ? await render() : await readImage(file, 18)
        signal?.throwIfAborted()
        const prior = cards.find((c) => c.src === src)
        if (prior) {
          options.receipt?.count('duplicates')
          const conflict = marked || restrictedOwner || cards.some(c => c.src === src && limited(c.sectionId))
          if (conflict) {
            for (const [i, c] of cards.entries()) if (c.src === src) cards[i] = holdDuplicate(c)
          }
          const reason = conflict ? '同图涉及限用章节，已排除一键授权。请核对手选范围。' :
            '重复图片，已保留首张，可补充触发语。'
          if (attachmentOnly && (prior.sectionId !== owner || prior.title !== title))
            issue(warnings, options, imageLabel, reason, undefined, retryLink)
          else if (conflict && cards.filter(c => c.src === src).length === 1) {
            const index = cards.findIndex(c => c.src === src)
            options.onImageCheck?.(warnings.length, index, 'conflict')
            warnings.push(imageWarning(index, { source: 'conflict', visibility: cards[index].visibility }))
          } else warnings.push(label + ' · ' + reason)
          continue
        }
        if (cards.length >= maxCards) throw materialError('已达 24 张图片上限。')
        if ((size += src.length) > maxImageData) {
          size -= src.length
          throw materialError('图片编码后合计超过 24 MiB。请压缩图片后重新选择。')
        }
        cards.push({
          id: key(),
          src,
          title: title.slice(0, 80),
          keywords: '',
          visibility: 'private',
          ...(marked && { reviewReason: 'sensitive' }),
          ...(owner && { sectionId: owner }),
        })
        const index = cards.length - 1
        options.receipt?.count('images', index)
        if (source) {
          options.onImageCheck?.(warnings.length, index, source)
          warnings.push(imageWarning(index, { source }))
        }
        if (render && owner === item.id) rememberPage(render, item, cards.at(-1))
      } catch (err) {
        signal?.throwIfAborted()
        // Keep a failed standalone file identifiable for the local retry.
        // issue() and noticeTarget() redact the full label before display.
        const retryName = standalone && !owner && file?.name && !/[\\/]/u.test(file.name)
          ? file.name.replace(/\.[^.]+$/u, '') : ''
        issue(warnings, options, retryName || imageLabel, materialHint(err, render ? 'page' : 'image'), file, retryLink)
      }
    }
  }
  const doc = rebuildMaterials(base, sections, cards, outline)
  await report(Math.max(done, 1), '已整理')
  return { doc, warnings }
}
