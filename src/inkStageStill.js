import { createLandscape } from './ridges.js'
import { stages } from './stageMotion.js'
import { onPosterFailure, pngOf } from './artFallback.js'

// Repaint a settled frame using InkStage's CSS size and backing-store limit.
// The live clock, interpolated profile, pointer and waves belong to the stage.
export function freezeLandscape(source, clone) {
  if (!clone || clone === source || clone.isConnected) return
  const setting = source?.dataset?.setting
  if (!source?.width || !source.height || !Object.hasOwn(stages, setting)) return clone.remove()
  const { clientWidth: w, clientHeight: h, ownerDocument: doc } = source
  if (!(w > 0 && h > 0)) return clone.remove()
  try {
    const ratio = Math.min(doc.defaultView?.devicePixelRatio || 1, 2, 2750 / w)
    const canvas = doc.createElement('canvas')
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx || ctx.isContextLost?.()) return clone.remove()
    const stage = stages[setting]
    const draw = createLandscape(ctx, w, h, ratio,
      source.dataset.sunRest != null ? {...stage,sun:0} : stage)
    draw(0, { x: 0, y: 0, strength: 0 }, [])
    if (ctx.isContextLost?.()) return clone.remove()
    const still = doc.createElement('img')
    still.className = 'ink-stage'
    still.dataset.setting = setting
    still.alt = ''
    onPosterFailure(still, () => still.remove())
    still.src = pngOf(canvas)
    canvas.width = 0
    clone.replaceWith(still)
  } catch {
    // Decoration is optional. Keep the paper and every foreground object.
    clone.remove()
  }
}
