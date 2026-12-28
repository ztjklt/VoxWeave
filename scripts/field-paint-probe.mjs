// Test-only: keep the words actually drawn in the current frame of each
// performance canvas. Its DOM text is empty and aria-label alone can't tell
// whether the renderer drew an updated number or a stale one.
export function observeFieldPaint() {
  const proto = CanvasRenderingContext2D.prototype
  const { clearRect, fillText } = proto
  const words = new WeakMap()
  proto.clearRect = function (...args) {
    if (args[0] === 0 && args[1] === 0) words.delete(this.canvas)
    return clearRect.apply(this, args)
  }
  proto.fillText = function (...args) {
    const result = fillText.apply(this, args)
    if (this.globalAlpha > 0 && this.canvas.classList?.contains('motion-object'))
      words.set(this.canvas, (words.get(this.canvas) || '') + args[0])
    return result
  }
  window.painted = (el) => el.textContent + (words.get(el.querySelector('canvas.motion-object')) || '')
}
