import { PenStamp } from '../pen/PenStamp.jsx'
import { spreadDrawing } from '../pen/library.js'
import { strokeMillis } from '../pen/drawing.js'
import { sketchablePlate, plateMs as shortPlate } from './plateInk.js'
import { releaseCanvasOnUnmount } from '../releaseCanvas.js'
import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { economyMode, subscribePower } from '../fieldPower.js'
import { paintPerformance, W, H } from './painting.js'
import { plainVerse, verseInkDuration } from './spread.js'
import { sketchMemory } from './previewMemory.js'
import { previewIntent } from './score.js'
import { isSubject, subjectView } from './partScore.js'
import { drawingContext, freezeObject, performanceText } from './performanceStill.js'
import { observeOverview } from './overviewDisplay.js'
import './performance.css'

// A graphics context may be evicted while moving between displays. Use
// this revision's public label and parts, never an old bitmap or source text.
function PerformanceText({ shot, label }) {
  const { heading, main, phrase, rows } = performanceText(shot, label)
  return (
    <span className="motion-fallback">
      <b>{heading}</b>
      {main !== null && <span>{main}</span>}
      {phrase && <span>{phrase}</span>}
      {rows.map(({ id, name, value, amount, selected }) => (
        <span key={id} data-selected={selected || undefined}>
          <span>{name}</span>
          {value !== null && <span data-amount={amount || undefined}>{value}</span>}
        </span>
      ))}
    </span>
  )
}

// Keep the canvas attached to its public node. Zooming back or receiving
// another ASR packet must not replay the introduction.
export function Performance({ sharedTitle, shot, label, channel, active, located, motion, landscape, directoryPlate }) {
  const canvas = useRef(null),
    clock = useRef({})
  const [unavailable, setUnavailable] = useState(false)
  // Moving an overview to another display must not reuse a missing
  // composited surface. Keep the public action and its clock mounted.
  const [surface, renew] = useState(0)
  useEffect(() => releaseCanvasOnUnmount(canvas.current), [surface])
  const marked = !!located && !active
  const key = JSON.stringify(shot)
  const structured = isSubject(shot)
  const plate = sketchablePlate(shot)
  const hand = plate && spreadDrawing(shot)
  const plateMs = hand ? strokeMillis : shortPlate
  const lowPower = useSyncExternalStore(subscribePower, economyMode, () => false)
  const economy = structured && lowPower
  useLayoutEffect(() => {
    const el = canvas.current
    const lose = () => setUnavailable(true)
    const restore = () => setUnavailable(false)
    el.addEventListener('contextlost', lose)
    el.addEventListener('contextrestored', restore)
    return () => {
      el.removeEventListener('contextlost', lose)
      el.removeEventListener('contextrestored', restore)
    }
  }, [surface])
  useLayoutEffect(() => {
    if (!marked || unavailable) return
    const viewport = canvas.current?.closest('.field-camera-window')
    if (!viewport) return
    return observeOverview(viewport, () => renew(value => value + 1))
  }, [marked, unavailable, key])
  useLayoutEffect(() => {
    // A field node can still carry a previous SVG's waiting flag when
    // this canvas mounts. Carry only a wait this surface actually received.
    const previousInk = clock.current.plateInk
    if (previousInk) delete clock.current.plateInk
    if (unavailable) return
    const el = canvas.current,
      g = drawingContext(el)
    if (!g) {
      setUnavailable(true)
      return
    }
    const zoom = active && !economy ? 2 : 1
    if (el.width !== W * zoom) {
      el.width = W * zoom
      el.height = H * zoom
    }
    g.setTransform(zoom, 0, 0, zoom, 0, 0)
    const data = clock.current
    const reduce = matchMedia('(prefers-reduced-motion: reduce)')
    const now = () => performance.now() / 1000
    const samePlate = plate && active && !reduce.matches && !el.ownerDocument?.hidden &&
      previousInk && previousInk.surface === surface && data.key === key &&
      !el.closest('.field-root[data-motion="false"], .field-root[data-frozen], .motion-off')
    if (data.key !== key) {
      const samePart = structured && data.owner === shot.owner && data.event === shot.id
      const turn = samePart && shot.kind === 'print' && shot.manual && (
        data.flip !== shot.flip || data.separated !== shot.separated)
      data.transition = turn ? { ...shot, manual: false, action: 'inspect', changed: [], relabelled: [],
        priorCount: shot.items?.length || 0, priorFlip: data.flip, priorSeparated: data.separated } : null
      data.flip = shot.flip || 0
      data.separated = !!shot.separated
      data.event = shot.id
      data.key = key
      data.start = now() - (active && (!samePart || turn) ? 0 : 8)
    }
    if (!active || !motion || reduce.matches) {
      data.start = now() - 8
      data.transition = null
    }
    if (data.picture !== shot.picture || data.owner !== shot.owner) {
      data.picture = shot.picture
      data.owner = shot.owner
      data.elapsed =
        active && channel && shot.picture ? sketchMemory(channel).resume(shot.picture, performance.now()) : 0
    }
    const playingSince = now()
    const plain = plainVerse(shot)
    const inkEnd = verseInkDuration(shot)
    const continuous = !!shot.picture || ['aside', 'software', 'document', 'media'].includes(shot.kind)
    let sketch = samePlate && el.closest('.field-node[data-drawing="play"]') ? previousInk.sketch : null
    let hold = samePlate && previousInk.hold && !!el.closest('.field-node[data-drawing="wait"]')
    let raf = 0,
      delay = 0,
      cue = '',
      last = '',
      serial,
      first = 0,
      expires = 0,
      raw = 0,
      sound = 0,
      measured = 0
    let lastFrame = -1, finishedHand = false
    function paint() {
      raf = 0
      if (g.isContextLost?.()) {
        setUnavailable(true)
        return
      }
      const t = now()
      const complete = plate && sketch !== null && (t - sketch) * 1000 >= plateMs
      if (complete) sketch = null
      const brief = sketch !== null
      const age = brief ? (t - sketch) * 3.6 : t - data.start
      const run = active && (!plain || age < inkEnd) && (motion || brief) && !reduce.matches
      if (run && (continuous || structured) && t - lastFrame < 1 / (economy ? 20 : 36)) {
        raf = requestAnimationFrame(paint)
        return
      }
      lastFrame = t
      const target = t - measured < 0.14 ? raw : 0
      sound += (target - sound) * (target > sound ? 0.53 : 0.19)
      if (t >= expires) cue = ''
      const live = !!cue && run
      paintPerformance(g, data.transition || shot, {
        sharedTitle,
        landscape,
        // Replay the ordered pen strokes when available. The copy stays
        // fully readable as the wire arrives and never re-enters.
        plate: !plate || reduce.matches ? 1 : hold ? 0 : brief ? Math.min(1, (t - sketch) * 1000 / plateMs) : 1,
        still: !run || !!plate,
        lightweight: economy,
        far: !active,
        pictureTime: plain ? age : data.elapsed + (t - playingSince),
        age: run ? age : 8,
        time: run ? t : 0,
        level: run ? sound : 0,
        preview: live ? cue : '',
        previewAge: t - first,
      })
      finishedHand = complete && !!hand && !motion && !hold && !reduce.matches
      // Do not spin an animation loop across every object on an overview.
      if (run && (brief && plate || continuous || age < 2.5 || sound > 0.016 || target || live))
        raf = requestAnimationFrame(paint)
    }
    const wake = () => {
      if (!raf) raf = requestAnimationFrame(paint)
    }
    const brush = (event) => {
      // The scheduler closes a naturally finished hand after its last frame.
      // Never skip a wait, interruption, surface refresh or pending repaint.
      if (event.type === 'subject-still' && finishedHand && sketch === null &&
          !hold && !raf && !reduce.matches && !g.isContextLost?.()) {
        finishedHand = false
        return
      }
      hold = false
      if (event.type === 'subject-still') sketch = null
      else if (el.closest('.field-root[data-motion="false"], .field-root[data-frozen], .motion-off')) return
      else if (active && plate && event.type === 'plate-wait' && !reduce.matches) hold = true
      else if (active && !shot.manual && !reduce.matches) sketch = now()
      else return
      if (plate && (hold || !sketch)) {
        cancelAnimationFrame(raf)
        paint()
      } else wake()
    }
    // Only the map's single-beat scheduler can request a compact sketch.
    // Static, reconnect, line-only and user-directed views never request it.
    if (plate || (structured && shot.layout === 'map')) {
      if (plate) el.addEventListener('plate-wait', brush)
      el.addEventListener('subject-sketch', brush)
      el.addEventListener('subject-still', brush)
    }
    function reset() {
      last = ''
      cue = ''
      raw = 0
      sound = 0
      clearTimeout(delay)
      wake()
    }
    function motionChanged() {
      // Retire the old entrance and any pending cue even if the operating
      // system changes twice between two frames. New events may still draw.
      if (reduce.matches) {
        data.start = now() - 8
        data.transition = null
        sketch = null
        hold = false
        reset()
      } else wake()
    }
    const off =
      active && !plain &&
      channel?.subscribe?.((e) => {
        if (reduce.matches) return
        if (e.clear || e.final || e.hold) return reset()
        if (e.level != null) {
          raw = e.level
          measured = now()
          wake()
          return
        }
        if (!e.text) return
        const next = previewIntent(shot.kind, serial === e.serial ? last : '', e.text, shot.phrase)
        last = e.text
        serial = e.serial
        if (next !== cue) {
          first = now()
          cue = next
        }
        expires = now() + Math.min(2.65, Math.max(0, (e.expires - Date.now()) / 1000))
        clearTimeout(delay)
        delay = setTimeout(reset, 2700)
        wake()
      })
    paint()
    let mounted = true
    if (landscape && document.fonts?.load)
      document.fonts.load('32px "Forma Sketch"').then(
        () => {
          if (mounted) wake()
        },
        () => {},
      )
    reduce.addEventListener('change', motionChanged)
    return () => {
      if (plate && active && !reduce.matches && (hold || sketch !== null))
        data.plateInk = { surface, hold, sketch }
      if (active && motion && !reduce.matches) data.elapsed += now() - playingSince
      mounted = false
      if (off) off()
      cancelAnimationFrame(raf)
      clearTimeout(delay)
      reduce.removeEventListener('change', motionChanged)
      el.removeEventListener('plate-wait', brush)
      el.removeEventListener('subject-sketch', brush)
      el.removeEventListener('subject-still', brush)
    }
  }, [key, sharedTitle, surface, active, located, motion, channel, landscape, economy, unavailable])
  return (
    <>
      <canvas
        key={surface}
        className="motion-object"
        ref={canvas}
        aria-hidden="true"
        data-actor={shot.kind}
        data-action={shot.action}
        data-picture={shot.picture}
        data-plate={plate || undefined}
        data-hand={hand?.[0]}
        data-event={plate ? JSON.stringify([shot.id, shot.picture]) : structured ? shot.id : undefined}
        data-lookup={structured && shot.manual ? JSON.stringify(subjectView(shot)) : undefined}
      />
      {directoryPlate && hand && !unavailable && <PenStamp id={hand[0]} miniature/>}
      {unavailable && <PerformanceText shot={shot} label={label} />}
    </>
  )
}

// Never export a caption preview or a transient frame. A cloned canvas has no bitmap.
export function freezePerformances(copy, world) {
  for (const el of copy.querySelectorAll('canvas.motion-object')) {
    const n = world.byId.get(el.closest('.field-node')?.dataset.id)
    freezeObject(el, n, W, H, (ctx, shot) =>
      paintPerformance(ctx, shot, { sharedTitle: n?.sharedTitle, landscape: !!world.narration, still: true }))
  }
}
