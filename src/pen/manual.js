import { inkSubject } from './library.js'
import { drawPen } from './drawing.js'

// A manual insertion stays an ordinary, portable PNG. This short PNG text
// chunk is only a lookup hint for other windows. It cannot supply artwork.
const prefix = 'data:image/png;base64,'
const tag = 'ZhiyuPen\0'
const header = prefix.length + 44 // signature, IHDR, length and CRC
// Renderer-specific output only. Never keep an incoming image or its owner.
const images = new WeakMap()

function integer(n) {
  return String.fromCharCode(n>>>24,n>>>16&255,n>>>8&255,n&255)
}
function marker(id) {
  const text = tag + id.padEnd(27)
  const chunk = 'tEXt' + text
  // PNG's standard checksum covers the chunk type and data.
  let crc = -1
  for (let i=0;i<chunk.length;i++) {
    crc ^= chunk.charCodeAt(i)
    for (let j=0;j<8;j++) crc = (crc>>>1) ^ (-(crc&1) & 0xedb88320)
  }
  // Fixed 48 bytes, divisible by three. Only encode the new chunk.
  return btoa(integer(text.length) + chunk + integer(~crc))
}

export function penImage(entry, doc = globalThis.document) {
  if (!entry || !doc || inkSubject(entry[0]) !== entry || !/^[a-zA-Z]{1,27}$/.test(entry[0])) return
  let cache = images.get(doc)
  if (!cache) {
    cache = new Map()
    images.set(doc,cache)
  }
  const hit = cache.get(entry)
  if (hit) {
    cache.delete(entry)
    cache.set(entry,hit)
    return hit
  }
  const canvas = doc.createElement('canvas')
  canvas.width = 720
  canvas.height = 630
  try {
    const g = canvas.getContext('2d')
    if (!g) return
    g.scale(3,3)
    drawPen(g,entry)
    const data = canvas.toDataURL('image/png')
    if (!data.startsWith(prefix+'iVBORw0KGgoAAAANSUhEUg') || data.length < header) return
    const png = data.slice(0,header) + marker(entry[0]) + data.slice(header)
    if (cache.size >= 12) cache.delete(cache.keys().next().value)
    cache.set(entry,png)
    return png
  } finally {
    canvas.width = canvas.height = 0
  }
}

export function manualPen(src, doc = globalThis.document) {
  if (typeof src !== 'string' || !src.startsWith(prefix+'iVBORw0KGgoAAAANSUhEUg') ||
      src.length < header+64 || src.length > 1024*1024 || !doc) return
  try {
    const key = src.slice(header,header+64)
    const bytes = atob(key)
    if (!bytes.startsWith(integer(36)+'tEXt'+tag)) return
    const id = bytes.slice(8+tag.length,44).trimEnd()
    const entry = inkSubject(id)
    // Insist on identical bytes from the local renderer. Imported photos,
    // edited images, other engines and old drawings keep their exact pixels.
    if (entry && marker(id) === key && penImage(entry,doc) === src) return id
  } catch {
    // The standard image renderer handles unreadable or unsupported PNGs.
  }
}
