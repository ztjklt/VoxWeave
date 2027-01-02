import { materialError, noticeFile } from './materialHint.js'
import { issue } from './materialIssues.js'
import { restrictedSource } from './materialPrivacy.js'
import { unzipSync } from 'fflate'

const MB = 1024 * 1024
const batchLimit = 64 * MB
const maxFiles = 256
export const raster = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jfif: 'image/jpeg',
  jpe: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
}
const textKinds = new Set([
  'txt',
  'text',
  'md',
  'markdown',
  'csv',
  'tsv',
  'srt',
  'vtt',
  'json',
  'jsonl',
  'log',
  'rst',
])
const documentKinds = new Set(['pptx', 'docx', 'pdf', 'xlsx'])
const ext = (name) => (name.includes('.') ? name.split('.').at(-1).toLowerCase() : '')
const kindByMime = {
  'application/pdf': 'pdf',
  'application/zip': 'zip',
  'application/x-zip-compressed': 'zip',
  'text/markdown': 'md',
  'text/csv': 'csv',
  'text/tab-separated-values': 'tsv',
  'text/plain': 'txt',
  'application/json': 'json',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
}
const recognized = (kind) => textKinds.has(kind) || documentKinds.has(kind) || Object.hasOwn(raster, kind)
export const isTextMaterial = (kind) => textKinds.has(kind)

function decodeLocal(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('gb18030', { fatal: true }).decode(bytes)
  }
}

export function materialText(bytes, kind) {
  let text
  try {
    if (bytes[0] === 255 && bytes[1] === 254)
      text = new TextDecoder('utf-16le', { fatal: true }).decode(bytes)
    else if (bytes[0] === 254 && bytes[1] === 255)
      text = new TextDecoder('utf-16be', { fatal: true }).decode(bytes)
    else text = decodeLocal(bytes)
  } catch {
    throw materialError('无法读取文字编码，请另存为 UTF-8 后重新选择。')
  }
  text = text.replace(/\r\n?/gu, '\n')
  if (kind === 'srt' || kind === 'vtt') {
    text = text
      .split(/\n{2,}/u)
      .flatMap((block) => {
        const lines = block.split('\n')
        const cue = lines.findIndex((line) => /\d:\d\d[.,]\d+\s*-->/u.test(line))
        return cue >= 0 ? lines.slice(cue + 1) : []
      })
      .join('\n')
  }
  if (!text.trim() || /[\x00-\x08\x0b\x0e-\x1f]/u.test(text)) throw materialError('没有读到可用文字。请检查文件内容后重新选择。')
  return text
}

// A dropped file with no MIME is common. Keep the name for Markdown links
// and supply only a supported raster type. readImage still decodes the pixels.
function materialFile(file) {
  const suffix = ext(file.name)
  const kind =
    recognized(suffix) || suffix === 'zip'
      ? suffix
      : Object.keys(raster).find((k) => raster[k] === file.type) ||
        (Object.hasOwn(kindByMime, file.type) && !suffix ? kindByMime[file.type] : suffix)
  const type = Object.hasOwn(raster, kind) && raster[kind]
  if (type && type !== file.type) file = new File([file], file.name, { type })
  return { file, kind, image: !!type }
}

// fflate handles ZIP sizes, compression and name encoding. Read the protection
// flag alongside its filter so a stored encrypted file cannot pass as text.
function headerFlags(data) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  let end = data.length - 22
  while (end >= 0 && data.length - end <= 65557 && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0 || data.length - end > 65557) throw Error()
  let at = view.getUint32(end + 16, true)
  return () => {
    if (at + 46 > end || view.getUint32(at, true) !== 0x02014b50) throw Error()
    const flags = view.getUint16(at + 8, true)
    at += 46 + view.getUint16(at + 28, true) + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
    return flags
  }
}

const archivePath = (name) =>
  name
    .normalize('NFC')
    .replaceAll('\\', '/')
    .replace(/^(?:\.\/)+/u, '')

// A failed archive member may be retried on its own. Carry a veto with the
// exact in-memory File, not its path, its basename or a similarly named file.
const withheld = new WeakSet()
export const sourceLimited = file => withheld.has(file) || restrictedSource(file?.name?.split(/[\\/]/u).at(-1))

function unpack(data, room, warnings, options, holdArchive) {
  const flags = headerFlags(data)
  let entries = 0,
    bytes = 0,
    accepted = 0
  const paths = new Set()
  const files = unzipSync(data, {
    filenameDecoder: decodeLocal,
    filter({ name, originalSize, size, compression, attrs }) {
      const encrypted = flags() & 1
      if (++entries > 4096) throw Error('压缩包条目过多。')
      const path = archivePath(name)
      if (!path || path.endsWith('/')) return false
      const parts = path.split('/')
      if (parts.some((p) => p === '__MACOSX' || /^\.[^.]/u.test(p)) || /(^|\/)Thumbs\.db$/iu.test(path))
        return false
      const reason = (msg) => {
        // A replacement chosen from this notice is still part of the
        // original source. Do not retain an archive or path as authority.
        const limited = holdArchive || parts.some(restrictedSource)
        issue(warnings, options, noticeFile(name), msg, undefined, limited ? { limited: true } : undefined)
        return false
      }
      if (
        path.length > 512 ||
        /[:\x00-\x1f\ufffd]/u.test(path) ||
        parts.some((p) => !p || p === '.' || p === '..') ||
        attrs >>> 28 === 10
      )
        return reason('路径不安全或为快捷方式，已跳过。')
      if (encrypted) return reason('请先解密再添加。')
      if (compression !== 8 && compression !== 0) return reason('请改用普通 ZIP 压缩。')
      const kind = ext(path)
      if (kind === 'zip') return reason('不展开嵌套压缩包，请单独添加。')
      if (!recognized(kind)) return reason('暂不支持此格式。')
      if (paths.has(path)) return reason('压缩包内有重名项，仅保留第一份。')
      const cap = textKinds.has(kind) ? MB : Object.hasOwn(raster, kind) ? 18 * MB : batchLimit
      const length = Math.max(size, originalSize)
      if (!Number.isSafeInteger(length) || length > cap || length + bytes > room.bytes)
        return reason('超出文件或整批解压大小限制，请拆分后添加。')
      if (accepted >= room.count) return reason('文件过多，请分批添加。')
      paths.add(path)
      bytes += length
      accepted++
      return true
    },
  })
  const group = {}
  return Object.entries(files).map(([name, bytes]) => {
    const path = archivePath(name)
    const file = new File([bytes], path.split('/').at(-1))
    return { ...materialFile(file), path, group }
  })
}

// Attachments remain in memory. Resolve an archive reference only inside the
// same ZIP and relative to that Markdown file, never by global basename.
export function photoMatches(item, photos, local) {
  const path = local.normalize('NFC').replaceAll('\\', '/')
  if (!item.group) {
    return photos.filter((p) => !p.group && p.file.name.normalize('NFC') === path.split('/').at(-1))
  }
  const stack = item.path.split('/').slice(0, -1)
  for (const part of path.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') {
      if (!stack.length) return []
      stack.pop()
    } else stack.push(part)
  }
  const target = stack.join('/')
  return photos.filter((p) => p.group === item.group && p.path === target)
}

export async function materialBatch(inputs, warnings, options = {}) {
  const { signal, onProgress } = options
  const batch = []
  let inputBytes = 0,
    bytes = 0
  for (const [i, source] of inputs.entries()) {
    signal?.throwIfAborted()
    options.receipt?.open(i)
    const limited = options.limited || sourceLimited(source)
    const fail = (msg, retry) => issue(warnings, options, noticeFile(source.name), msg, retry,
      limited ? { limited: true } : undefined)
    if (batch.length >= maxFiles || i >= maxFiles) {
      // Leave skipped files unopened. Only an explicit retry starts a new batch.
      if (!options.receipt) {
        warnings.push('单批最多整理 256 个文件，其余请分批添加。')
        break
      }
      fail('单批最多整理 256 个文件，请单独添加。', source)
      continue
    }
    const item = materialFile(source)
    if (!recognized(item.kind) && item.kind !== 'zip') {
      fail('暂不支持此格式，可改用 PDF、DOCX、PPTX、XLSX、文字、常用图片或 ZIP。')
      continue
    }
    if (item.image && source.size > 18 * MB) {
      fail('请使用 18 MB 以内的图片。')
      continue
    }
    if (isTextMaterial(item.kind) && source.size > MB) {
      fail('文本文件请拆成每批 1 MB 以内再选择段落。')
      continue
    }
    if (source.size + inputBytes > batchLimit) {
      fail('单批文件请控制在 64 MB 以内。')
      continue
    }
    inputBytes += source.size
    if (item.kind === 'zip') {
      onProgress?.(0, inputs.length, '解压 ' + noticeFile(source.name))
      signal?.throwIfAborted()
      const before = warnings.length
      try {
        const data = new Uint8Array(await source.arrayBuffer())
        signal?.throwIfAborted()
        const list = unpack(data, { bytes: batchLimit - bytes, count: maxFiles - batch.length },
          warnings, options, limited)
        if (!list.length && before === warnings.length) fail('压缩包中没有可整理的文件。')
        for (const entry of list) {
          if (limited || entry.path.split('/').some(restrictedSource)) withheld.add(entry.file)
          options.receipt?.source(entry)
          batch.push(entry)
          bytes += entry.file.size
        }
      } catch {
        signal?.throwIfAborted()
        fail('无法展开此压缩包，请确认文件完整、未加密且使用普通 ZIP 格式。', source)
      }
    } else if (source.size + bytes > batchLimit) fail('单批解压后请控制在 64 MB 以内。')
    else {
      bytes += source.size
      // Only the explicit replacement inherits this notice. Reusing the
      // presenter's original File later must not taint a separate import.
      if (limited && !sourceLimited(item.file)) {
        item.file = new File([item.file], item.file.name, { type: item.file.type })
        withheld.add(item.file)
      }
      options.receipt?.source(item)
      batch.push(item)
    }
  }
  return batch
}
