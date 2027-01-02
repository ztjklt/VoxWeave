// Only the detached copy may replace a failed resource. Keep the source,
// public caption and any evidence outside that image untouched.
import { bundledArtwork } from './publicMap.js'

export const isGif = (src) => /^data:image\/gif[;,]|\.gif$/i.test(src)
export const hasPixels = (img) => img.naturalWidth > 0 && img.naturalHeight > 0

export function pngOf(canvas) {
  const png = canvas.toDataURL('image/png')
  if (!/^data:image\/png;base64,.+/i.test(png)) throw Error('无法生成静帧')
  return png
}

function capture(img) {
  if (!hasPixels(img)) throw Error('图像没有可用画面')
  const canvas = img.ownerDocument.createElement('canvas')
  const scale = Math.min(1, 1920 / Math.max(img.naturalWidth, img.naturalHeight))
  canvas.width = Math.ceil(img.naturalWidth * scale)
  canvas.height = Math.ceil(img.naturalHeight * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx || ctx.isContextLost?.()) throw Error('静帧不可用')
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  if (ctx.isContextLost?.()) throw Error('静帧不可用')
  return pngOf(canvas)
}

export async function stillFrame(src) {
  if (!isGif(src)) return src
  try {
    const img = new Image()
    img.src = src
    await img.decode()
    return capture(img)
  } catch (error) {
    if (!bundledArtwork(src)) throw error
  }
}

// A detached PNG can fail after the drawing succeeded. The error event and
// decode() rejection may arrive in either order. Never put the shot in HTML.
const posters = new WeakMap()
export function onPosterFailure(img, restore) {
  const once = () => {
    if (!posters.delete(img)) return
    img.removeEventListener('error', once)
    restore()
  }
  posters.set(img, once)
  img.addEventListener('error', once)
}

function withoutImage(img, slot) {
  if (slot) {
    // Do not leave a credit for an image the viewer never received.
    slot.parentElement?.removeAttribute('data-loaded')
    slot.remove()
  } else if (img.alt?.trim()) {
    const text = img.ownerDocument.createElement('span')
    text.textContent = img.alt
    img.replaceWith(text)
  } else img.remove()
}

export async function decodeForExport(img) {
  const src = img.getAttribute('src')
  const slot = img.closest?.('.field-slot-print')
  const artwork = slot || img.hasAttribute?.('data-brush-print') || img.hasAttribute?.('data-art-still')
  const restore = posters.get(img)
  if (!restore && !artwork && !bundledArtwork(src)) return img.decode()
  try {
    await img.decode()
    if (!hasPixels(img)) throw Error('图像没有可用画面')
    if (artwork && isGif(src)) {
      // Reuse the decoded copy. Never fetch a replacement or leave a GIF running.
      img.src = capture(img)
      await img.decode()
      if (!hasPixels(img)) throw Error('静帧不可用')
    }
    if (slot) slot.parentElement?.setAttribute('data-loaded', 'true')
    if (artwork) img.removeAttribute('data-brush-wait')
    if (restore && posters.delete(img)) img.removeEventListener('error', restore)
  } catch {
    if (restore) return restore()
    withoutImage(img, slot)
  }
}
