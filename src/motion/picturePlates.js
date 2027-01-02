// Static ink textures are shared by every card on this display. The browser
// keeps the OffscreenCanvas constructor alive even when all the cards unmount.
const bySurface = new WeakMap()
export function picturePlates(Surface) {
  let cache = bySurface.get(Surface)
  if (!cache) {
    cache = { river: new Map(), workshop: new Map() }
    bySurface.set(Surface, cache)
  }
  return cache
}

// Only at a confirmed return home. The next drawing recreates its own plates
// from deterministic commands. These surfaces never include the live canvas.
export function releasePicturePlates(Surface = globalThis.OffscreenCanvas) {
  const cache = bySurface.get(Surface)
  if (!cache) return
  bySurface.delete(Surface)
  for (const layers of Object.values(cache)) {
    for (const layer of layers.values()) {
      try {
        layer.width = layer.height = 0
      } catch {
        // One detached or lost surface must not prevent the remaining cleanup.
      }
    }
    layers.clear()
  }
}
