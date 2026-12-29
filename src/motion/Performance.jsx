import React, { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { economyMode, subscribePower } from '../fieldPower.js'
import { paintPerformance, W, H } from './painting.js'
import { sketchMemory } from './previewMemory.js'
import { previewIntent } from './score.js'
import { isSubject, partRows, projectedSubject, receiptDisclosure, subjectView } from './partScore.js'
import { observeOverview } from './overviewDisplay.js'
import './performance.css'

// A graphics context may be evicted while moving between displays. Use
// this revision's public label and parts, never an old bitmap or source text.
function PerformanceText({ shot, label }) {
  const disclosure = shot.kind === 'receipt' && receiptDisclosure(shot)
  const structured = isSubject(shot)
  const rows = structured ? partRows(shot) : []
  // A drawing's short label can omit a condition, direction or amount.
  // Captions come from this public action only, never from an earlier frame.
  const heading = structured ? disclosure?.title || shot.label : shot.phrase
  return (
    <span className="motion-fallback">
      <b>{heading || label || shot.label || shot.phrase}</b>
      {disclosure && shot.main != null && shot.main !== '' && (
        <span>{disclosure.label}　{shot.main}{shot.unit}</span>
      )}
      {rows.map(({ id, item, selected, index }) => (
        <span key={id} data-selected={selected || undefined}>
          <span>{index + 1}　{item.label || item.role}</span>
          {item.value != null && <span data-amount={!!disclosure || undefined}>{item.value}{item.unit}</span>}
        </span>
      ))}
    </span>
  )
}

// Keep the canvas attached to its public node. Zooming back or receiving
// another ASR packet must not replay the introduction.
export function Performance({ shot, label, channel, active, located, motion, landscape }) {
  const canvas = useRef(null),
    clock = useRef({})
  const [unavailable, setUnavailable] = useState(false)
  // Moving an overview to another display must not reuse a missing
  // composited surface. Keep the public action and its clock mounted.
  const [surface, renew] = useState(0)
  const marked = !!located && !active
  const key = JSON.stringify(shot)
  const structured = isSubject(shot)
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
    if (unavailable) return
    const el = canvas.current,
      g = el.getContext('2d')
    if (!g || g.isContextLost?.()) {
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
    if (structured && (!active || !motion || reduce.matches)) data.start = now() - 8
    if (data.picture !== shot.picture || data.owner !== shot.owner) {
      data.picture = shot.picture
      data.owner = shot.owner
      data.elapsed =
        active && channel && shot.picture ? sketchMemory(channel).resume(shot.picture, performance.now()) : 0
    }
    const playingSince = now()
    const continuous = !!shot.picture || ['aside', 'software', 'document', 'media'].includes(shot.kind)
    let sketch = null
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
    let lastFrame = -1
    function paint() {
      raf = 0
      const t = now()
      const brief = sketch !== null
      const age = brief ? (t - sketch) * 3.6 : t - data.start
      const run = active && (motion || brief) && !reduce.matches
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
        landscape,
        still: !run,
        lightweight: economy,
        far: !active,
        pictureTime: data.elapsed + (t - playingSince),
        age: run ? age : 8,
        time: run ? t : 0,
        level: run ? sound : 0,
        preview: live ? cue : '',
        previewAge: t - first,
      })
      // Do not spin an animation loop across every object on an overview.
      if (run && (continuous || age < 2.5 || sound > 0.016 || target || live))
        raf = requestAnimationFrame(paint)
    }
    const wake = () => {
      if (!raf) raf = requestAnimationFrame(paint)
    }
    const brush = (event) => {
      if (!active || shot.manual || reduce.matches) return
      sketch = event.type === 'subject-sketch' ? now() : null
      wake()
    }
    // Only the map's single-beat scheduler can request a compact sketch.
    // Static, reconnect, line-only and user-directed views never request it.
    if (structured && shot.layout === 'map') {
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
    const off =
      active &&
      channel?.subscribe?.((e) => {
        if (e.clear || e.final || e.hold) return reset()
        if (e.level != null) {
          raw = e.level
          measured = now()
          wake()
          return
        }
        if (!e.text) return
        const next = previewIntent(shot.kind, serial === e.serial ? last : '', e.text)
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
    reduce.addEventListener('change', wake)
    return () => {
      if (active && motion && !reduce.matches) data.elapsed += now() - playingSince
      mounted = false
      if (off) off()
      cancelAnimationFrame(raf)
      clearTimeout(delay)
      reduce.removeEventListener('change', wake)
      el.removeEventListener('subject-sketch', brush)
      el.removeEventListener('subject-still', brush)
    }
  }, [key, surface, active, located, motion, channel, landscape, economy, unavailable])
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
        data-event={structured ? shot.id : undefined}
        data-lookup={structured && shot.manual ? JSON.stringify(subjectView(shot)) : undefined}
      />
      {unavailable && <PerformanceText shot={shot} label={label} />}
    </>
  )
}

// Never export a caption preview or a transient frame. A cloned canvas has no bitmap.
export function freezePerformances(copy, world) {
  for (const el of copy.querySelectorAll('canvas.motion-object')) {
    const n = world.byId.get(el.closest('.field-node')?.dataset.id)
    if (!n?.performance || el.nextElementSibling?.classList.contains('motion-fallback')) {
      el.remove()
      continue
    }
    el.width = W * 2
    el.height = H * 2
    // This detached export surface is immediately read back as PNG. Keep it
    // independent of GPU texture reuse and the live low-power resolution.
    const ctx = el.getContext('2d', { willReadFrequently: true })
    ctx.scale(2, 2)
    const shot = el.dataset.lookup ? projectedSubject(n.performance, JSON.parse(el.dataset.lookup)) : n.performance
    paintPerformance(ctx, shot, { landscape: !!world.narration, still: true })
    const poster = new Image()
    poster.src = el.toDataURL('image/png')
    poster.className = el.className
    poster.alt = ''
    el.replaceWith(poster)
  }
}
