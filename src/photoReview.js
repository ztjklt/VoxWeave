export function canCheckPhotosHere() {
  const local = globalThis.location
  return local?.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(local.hostname) &&
    typeof globalThis.OffscreenCanvas === 'function'
}

// Only call for downloaded, decoded Commons results. Directly resample the
// centre crop, never a screen, document, canvas projection, or local file.
export function photoPixels(image) {
  const canvas = new OffscreenCanvas(224, 224)
  const ctx = canvas.getContext('2d', { alpha: false })
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, 224, 224)
  const d = Math.min(image.width, image.height)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, (image.width - d) / 2, (image.height - d) / 2, d, d, 0, 0, 224, 224)
  const raw = ctx.getImageData(0, 0, 224, 224).data
  const rgb = new Uint8Array(224 * 224 * 3)
  for (let i = 0, j = 0; i < raw.length; i += 4) {
    rgb[j++] = raw[i]
    rgb[j++] = raw[i + 1]
    rgb[j++] = raw[i + 2]
  }
  let binary = ''
  for (let i = 0; i < rgb.length; i += 16384) binary += String.fromCharCode(...rgb.subarray(i, i + 16384))
  return btoa(binary)
}

// Margins are similarities, not probabilities. A close call always goes to
// the presenter. A clearly non-photographic batch stays off the stage.
export function choosePhoto(scores, count) {
  const fallback = { index: 0, clear: false }
  const valid = n => Number.isFinite(n) && Math.abs(n) <= 100
  if (!count || count > 3 || !Number.isInteger(count)) return null
  if (!Array.isArray(scores) || scores.length !== count ||
      !scores.every(s => valid(s?.photo) && valid(s?.other))) return fallback
  const ranked = scores.map(({ photo, other }, index) => ({
    index, photo, margin: photo - other,
  })).filter(s => s.photo >= 20 && s.margin > -2)
    .sort((a, b) => b.margin - a.margin || b.photo - a.photo)
  const best = ranked.find(s => s.margin >= 1 && s.photo >= 25)
  if (best) return { index: best.index, clear: true }
  return ranked.length ? { index: ranked[0].index, clear: false } : null
}
