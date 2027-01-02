// Use as a passive effect, one per physical display canvas. React removes
// the host node before passive unmount. Never shrink a connected surface on
// a StrictMode replay, a hidden panel, a redraw or a live export.
export function releaseCanvasOnUnmount(canvas) {
  if (canvas?.isConnected !== true) return
  return () => {
    if (canvas.isConnected !== false || !canvas.width || !canvas.height) return
    // clearRect leaves a full-size backing store. A zero-area bitmap gives
    // the renderer an explicit release point, even if a DOM handle survives.
    canvas.width = 0
    canvas.height = 0
  }
}
