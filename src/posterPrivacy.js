export const maskRGB = 0x172e2a

// A fresh bitmap prevents a viewer from revealing concealed pixels by
// unsetting a style or by downloading the original backing asset.
export function pixelBox(box, w, h, cover = false) {
  if (!Array.isArray(box) || box.length !== 4 || !box.every(v => Number.isFinite(v) && v >= 0 && v <= 1))
    return
  const [x, y, r, b] = box
  if (!(w > 0 && h > 0 && x < r && y < b)) return
  const first = cover ? Math.floor : Math.ceil
  const last = cover ? Math.ceil : Math.floor
  const left = first(x * w), top = first(y * h)
  const width = last(r * w) - left, height = last(b * h) - top
  if (width < 1 || height < 1) return
  return [left, top, width, height]
}

export function privateCopy(image, boxes, cover = false, make = () => document.createElement('canvas')) {
  const w = image.naturalWidth || image.width, h = image.naturalHeight || image.height
  if (!w || !h || w * h > 32000000 || !boxes.length || (!cover && boxes.length !== 1)) return
  const rects = boxes.map(b => pixelBox(b, w, h, cover))
  if (!rects.every(Boolean)) return
  const canvas = make()
  canvas.width = cover ? w : rects[0][2]
  canvas.height = cover ? h : rects[0][3]
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  if (cover) {
    ctx.drawImage(image, 0, 0)
    ctx.fillStyle = '#' + maskRGB.toString(16)
    for (const rect of rects) ctx.fillRect(...rect)
  } else {
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(image, ...rects[0], 0, 0, canvas.width, canvas.height)
  }
  const src = canvas.toDataURL('image/png')
  if (!src.startsWith('data:image/png;base64,')) return
  return cover ? { src, reviewReason: 'masked' } : { src, region: boxes[0] }
}
