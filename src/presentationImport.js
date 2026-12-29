import { rememberPage } from './pagePhrases.js'
import { issue } from './materialIssues.js'
import { unzipSync } from 'fflate'
import { DOMParser, onErrorStopParsing } from '@xmldom/xmldom'
import { maxCards, maxImageData, maxOutline } from './presentation.js'
import { recheckGrants, releaseRecommendations } from './presentationGrant.js'
import {
  isTextMaterial,
  materialText,
  materialBatch,
  photoMatches,
  raster as mime,
} from './materialArchive.js'
import {
  maxSections,
  maxTerms,
  preparePresentation,
  presentationTerms,
  textSections,
} from './presentationMaterials.js'

const MB = 1024 * 1024
const key = () => crypto.randomUUID()
const ext = (name) => name.split('.').at(-1).toLowerCase()
const basename = (name) => name.split(/[\\/]/u).at(-1)
const label = (file) =>
  basename(file.name)
    .replace(/\.[^.]+$/u, '')
    .trim()
    .slice(0, 80)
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
  if (sheets.length > maxSections) throw Error('工作表太多，请按需拆分后添加。')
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
      warnings.push(name + ' · 工作表缺失或为外部引用。')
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
        throw Error('无法确认隐藏列范围，请用可见数据另存为 CSV。')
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
          if ((budget -= value.length + 1) < 0) throw Error('表格内容过长，请选取需要的行另存。')
          values.push(value)
        }
      }
      if (values.length) rows.push(values.join(' · '))
    }
    if (rows.length) {
      const parts = textSections(rows.join('\n'), key())
      for (const [i, s] of parts.entries()) {
        if (sections.length >= maxSections) throw Error('表格过长，请分批添加。')
        sections.push({ ...s, images: [], title: (name + (i ? ' · ' + (i + 1) : '')).slice(0, 80) })
      }
    }
  }
  if (!sections.length) throw Error('没有可读取的公开单元格，请检查工作表或改用 CSV。')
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
export function indexOffice(data, kind, budget = { remaining: 64 * MB }) {
  let count = 0
  const files = unzipSync(data, {
    filter({ name, originalSize, size }) {
      if (++count > 4096) throw Error('压缩包条目太多，请拆分导入。')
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
        throw Error('文档解压后过大，请压缩图片或分批导入。')
      budget.remaining -= len
      return true
    },
  })
  function xml(name) {
    if (!files[name]) return null
    const text = decode(files[name])
    if (/<!\s*(?:DOCTYPE|ENTITY)/iu.test(text)) throw Error('文档包含外部声明，已停止读取。')
    return new DOMParser({ onError: onErrorStopParsing }).parseFromString(text, 'application/xml')
  }
  function links(name) {
    const relations = xml(name.replace(/([^/]+)$/u, '_rels/$1.rels'))
    const map = new Map()
    for (const rel of nodes(relations, 'Relationship')) {
      if (rel.getAttribute('TargetMode') === 'External') continue
      const target = resolvePart(name, rel.getAttribute('Target'))
      if (target && files[target]) map.set(rel.getAttribute('Id'), target)
    }
    return map
  }
  if (kind === 'xlsx') return spreadsheet(xml, links)
  const sections = [],
    warnings = []
  const media = new Map()
  function images(root, map, section) {
    for (const image of nodes(root, 'blip')) {
      const path = map.get(relId(image, 'embed'))
      const type = path && mime[ext(path)]
      if (!type || !/^(.+?)\/media\//u.test(path)) {
        warnings.push(section.title + ' · 图片缺失、外链或格式不支持，已跳过。')
        continue
      }
      let node = image.parentNode
      while (node && node.localName !== 'pic' && node !== root) node = node.parentNode
      const meta = first(node, 'cNvPr')
      const title = meta?.getAttribute('descr') || meta?.getAttribute('title') || section.title
      if (!media.has(path)) media.set(path, new Blob([files[path]], { type }))
      section.images.push({ title: title.slice(0, 80), file: media.get(path) })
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
      throw Error('共 ' + slides.length + ' 页，请拆成每批不超过 ' + maxSections + ' 页。')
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
    let current
    for (const p of nodes(xml(name), 'p')) {
      const text = textOf(p)
      const style = first(p, 'pStyle')?.getAttribute('w:val') || ''
      if (!text && !first(p, 'blip')) continue
      if (!current || /^(?:heading|title|标题|[1-6]$)/iu.test(style) || current.text.length > 900) {
        current = unit(text.split(/[。？！]/u)[0] || '段落 ' + (sections.length + 1))
        sections.push(current)
      }
      if (text) current.text += (current.text ? '\n' : '') + text
      images(p, map, current)
    }
  }
  if (!sections.length) throw Error('未找到能读取的段落或幻灯片。')
  return { sections, warnings }
}

function textIndex(item, text, photos, linked, warnings, options) {
  const { file, kind } = item
  const attachments = []
  // A user's literal private-use characters must not become image references.
  const prefix = text.includes('\uE000') ? '\uE000' + key() : '\uE000'
  const marker = new RegExp(prefix + '(\\d+)\uE001', 'gu')
  const attach = ref => prefix + attachments.push(ref) + '\uE001'
  if (kind === 'md' || kind === 'markdown') {
    text = text.replace(/!\[([^\]\n]*)\]\(\s*(?:<([^>\n]+)>|([^)\n]+?))\s*\)/gu, (_, alt, angle, path) => {
      let local = angle || path.replace(/\s+["'][^"']*["']$/u, '')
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
        return attach({ title: alt.slice(0, 80), reason: '未读取外部图片或越界路径。' })
      }
      const matches = photoMatches(item, photos, local)
      if (matches.length !== 1) {
        return attach({ title: alt.slice(0, 80), label: (alt || basename(local)).slice(0, 80),
          reason: '找不到唯一配图，请重新选择本地原图。' })
      }
      const photo = matches[0]
      linked.add(photo)
      return attach({ file: photo.file, title: (alt || label(photo.file)).slice(0, 80) })
    })
  }
  return textSections(text, key()).map((s) => {
    const images = []
    const body = s.text.replace(marker, (raw, n) => {
      const a = attachments[Number(n) - 1]
      if (!a) return raw
      if (a.reason) {
        const name = a.label || a.title || '未附图片'
        issue(warnings, options, name, a.reason, null, { sectionId: s.id, title: name })
      } else images.push(a)
      return a?.title || ''
    })
    return {
      ...s,
      images,
      text: body,
      title:
        body
          .split(/[。！？\n]/u)[0]
          .replace(/^#+\s*/u, '')
          .slice(0, 80) || label(file),
    }
  })
}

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
      const name = item.path || file.name
      await report(done, name)
      try {
        if (image) {
          if (!linked.has(item))
            sections.push(unit(label(file), '', { standalone: true, images: [{ file, title: label(file) }] }))
        } else if (isTextMaterial(kind)) {
          const text = materialText(new Uint8Array(await file.arrayBuffer()), kind)
          if (text.length > textBudget) throw Error('同批文字过多，请分批添加。')
          textBudget -= text.length
          sections.push(...textIndex(item, text, photos, linked, warnings, options))
        } else {
          if (kind === 'pdf' && openPdfs >= 12) throw Error('单批最多同时打开 12 份 PDF，其余请分批添加。')
          const data = new Uint8Array(await file.arrayBuffer())
          signal?.throwIfAborted()
          const result = kind === 'pdf' ? await pdf(data) : indexOffice(data, kind, officeBudget)
          if (result.dispose) cleanup.push(result.dispose)
          if (kind === 'pdf') openPdfs++
          sections.push(...result.sections)
          warnings.push(...result.warnings.map((w) => name + ' · ' + w))
        }
      } catch (err) {
        signal?.throwIfAborted()
        issue(warnings, options, name, err.message, file)
      }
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
    (t) => t.selected || t.excluded || t.custom || t.aliases || t.reading || t.kind === '手填',
  )
  const seen = new Set(custom.map((t) => t.name))
  const terms = [...custom, ...presentationTerms(sections, cards).filter((t) => !seen.has(t.name))].slice(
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
  for (const { images, standalone, attachmentOnly, render, ...item } of selected) {
    const label = item.page ? '第 ' + item.page + ' 页' : item.title
    await report(done++, label)
    let owner = attachmentOnly ? item.id : undefined
    // Only an exact match can stand in for a previous section. In particular,
    // two same-named chapters with different text must remain independent.
    if (!standalone && item.text) {
      const same = sections.find(s => s.title === item.title && s.text === item.text &&
        s.page === item.page && !!s.private === !!item.private)
      if (same) {
        owner = same.id
        warnings.push(label + ' · 本节内容重复，保留已有文字并核对附图。')
      }
    }
    if (!standalone && !owner) {
      const next = item.text ? [outline, item.text].filter(Boolean).join('\n\n') : outline
      if (next.length > maxOutline || sections.length >= maxSections) {
        issue(warnings, options, label, '超出 20,000 字或 ' + maxSections + ' 节限制，未导入本节及附图。')
        done += images.length
        continue
      }
      outline = next
      sections.push(item)
      owner = item.id
    }
    for (const { file, title, render } of images) {
      await report(done++, title || label)
      try {
        if (cards.length >= maxCards) throw Error('已达 24 张图片上限。')
        if (file && (!Object.values(mime).includes(file.type) || file.size > 18 * MB))
          throw Error('请选择 18 MB 以内的 PNG、JPG、WebP 或 GIF。')
        const src = render ? await render() : await readImage(file, 18)
        signal?.throwIfAborted()
        if (cards.some((c) => c.src === src)) throw Error('重复图片，已保留首张，可补充触发语。')
        if ((size += src.length) > maxImageData) {
          size -= src.length
          throw Error('图片编码后合计超过 24 MiB。')
        }
        cards.push({
          id: key(),
          src,
          title: title.slice(0, 80),
          keywords: '',
          visibility: 'private',
          ...(owner && { sectionId: owner }),
        })
        if (render && owner === item.id) rememberPage(render, item, cards.at(-1))
      } catch (err) {
        signal?.throwIfAborted()
        if (err.message.startsWith('重复图片')) warnings.push(label + ' · ' + err.message)
        else issue(warnings, options, title || label, err.message, file,
          owner ? { sectionId: owner, title } : undefined)
      }
    }
  }
  const doc = rebuildMaterials(base, sections, cards, outline)
  await report(Math.max(done, 1), '已整理')
  return { doc, warnings }
}
