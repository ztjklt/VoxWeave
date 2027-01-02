import { restrictedSource, sensitivePrint } from './materialPrivacy.js'
import { privateTerm } from './terms.js'

// Only messages created by our validators are suitable for the inbox.
// Never display a reader's message, stack, XML fragment or nested cause,
// even when it happens to be written in the user's language.
const explanations = new WeakMap()
export function materialError(explanation) {
  const error = Error(explanation)
  explanations.set(error, explanation)
  return error
}

const formats = new Map([
  ['docx', 'Word 文档'],
  ['pptx', '演示文稿'],
  ['xlsx', '工作簿'],
  ['pdf', 'PDF 文档'],
])
export function materialHint(error, kind) {
  const known = explanations.get(error)
  if (known) return known
  const format = formats.get(kind)
  if (format) return format + '无法读取。请检查文件是否完整，或重新选择能在本机打开的 ' +
    kind.toUpperCase() + ' 副本。'
  if (kind === 'image') return '无法读取图片。请确认图片能在本机打开，必要时缩小尺寸后重新选择。'
  if (kind === 'page') return '这页未能转成图片。请重新选择这一页的本地图片。'
  if (kind === 'text') return '无法读取文字。请在本机另存为 UTF-8 文本后重新选择。'
  return '这批资料未能整理完成。请检查文件能否在本机打开，再分批添加。'
}

// Keep the full name, caption and any restriction on their private source.
// The notice and its accessible name need neither paths nor private details.
function privateLabel(text) {
  return /[\\/:?#\p{Cc}\p{Cf}\p{Zl}\p{Zp}]|%[\da-f]{2}/iu.test(text.normalize('NFKC')) ||
    sensitivePrint(text) || restrictedSource(text) || privateTerm(text)
}

export function noticeLabel(value, fallback = '此项') {
  const text = typeof value === 'string' && value.trim()
  return !text || text.length > 160 || privateLabel(text) ? fallback : text
}

function localName(name) {
  if (typeof name !== 'string' || /^(?:[a-z]+:\/\/|data:|blob:|file:)|[?#]/iu.test(name.trim())) return ''
  return name.split(/[\\/]/u).at(-1)
}

export function noticeFile(name, fallback = '此文件') {
  return noticeLabel(localName(name), fallback)
}

// A file-derived title can later be projected, including after a manual
// choice. Inspect the whole basename before truncation. A hidden name must
// not become a cue, caption or chapter when the picture is reattached.
export function imageFileTitle(name) {
  const file = localName(name)
  const stem = file.replace(/\.[^.]+$/u, '').trim()
  if (!stem || privateLabel(file) || privateLabel(stem)) return ''
  return noticeLabel(stem.slice(0, 80), '')
}
