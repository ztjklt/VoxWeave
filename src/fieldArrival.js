// During a follow pan, the incoming item is already in the current graph.
// Wait to reveal it until its entire box fits above the caption dock. Keep
// the preceding item at its own map position while it still fits. Nothing
// from a superseded world, including an old image, is cloned or replayed.
export function arrivalGuard(layer) {
  let world, pages, wires
  const hidden = new Set()
  const revealed = new Set()
  function clear() {
    for (const el of hidden) delete el.dataset.arriving
    for (const el of revealed) delete el.dataset.arrived
    hidden.clear()
    revealed.clear()
    world = pages = wires = null
  }
  function hold(el, yes) {
    if (yes === hidden.has(el)) return
    if (yes) {
      hidden.add(el)
      if (revealed.delete(el)) delete el.dataset.arrived
      el.dataset.arriving = ''
    } else {
      hidden.delete(el)
      delete el.dataset.arriving
      // A travelling edge can give the incoming point just one full frame
      // before the old one leaves. Do not spend it fading up from zero.
      revealed.add(el)
      el.dataset.arrived = ''
    }
  }
  return function guard(info) {
    if (!info || info.settled || info.mode || info.scene || info.departingReading ||
        info.world?.engineVersion !== 2 || !info.view || !(info.scale > 0) ||
        layer.dataset.bridge != null || layer.dataset.following == null) return clear()
    if (info.world !== world) {
      clear()
      world = info.world
      // Resolve the current elements once per flight. There are no layout
      // reads in the animation loop and no state stored on published nodes.
      pages = Array.from(layer.querySelectorAll('.field-node[data-id]'), el => ({
        el, box: world.byId.get(el.dataset.id),
      }))
      wires = Array.from(layer.querySelectorAll('[data-path],[data-caption]'), el => ({
        el, edge: world.wires[el.dataset.path ?? el.dataset.wire],
      }))
    }
    const { view, scale, width, height } = info
    const halfW = width / (2 * scale), halfH = height / (2 * scale)
    const fits = box => (Math.abs(box.x - view.x) + box.w / 2 <= halfW &&
      Math.abs(box.y - view.y) + box.h / 2 <= halfH)
    const ready = new Set()
    for (const { el, box } of pages) {
      const complete = !!box && fits(box)
      if (complete) ready.add(box.id)
      hold(el, !complete)
    }
    for (const { el, edge } of wires) {
      hold(el, !edge || !ready.has(edge.from) || !ready.has(edge.to) ||
        (!!edge.caption && el.dataset.wire != null && !fits(edge.caption)))
    }
  }
}
