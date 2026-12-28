import React, { useLayoutEffect, useRef } from 'react'
import { paintPerformance, W, H } from './painting.js'
import { sketchMemory } from './previewMemory.js'
import { previewIntent } from './score.js'
import './performance.css'

// Keep the canvas attached to its public node. Zooming back or receiving
// another ASR packet must not replay the introduction.
export function Performance({ shot, channel, active, motion, landscape }) {
  const canvas = useRef(null),
    clock = useRef({})
  const key = JSON.stringify(shot)
  useLayoutEffect(() => {
    const el = canvas.current,
      g = el.getContext('2d')
    const zoom = active ? 2 : 1
    if (el.width !== W * zoom) {
      el.width = W * zoom
      el.height = H * zoom
    }
    g.setTransform(zoom, 0, 0, zoom, 0, 0)
    const data = clock.current
    const reduce = matchMedia('(prefers-reduced-motion: reduce)')
    const now = () => performance.now() / 1000
    if (data.key !== key) {
      data.key = key
      data.start = now() - (active ? 0 : 8)
    }
    if (data.picture !== shot.picture || data.owner !== shot.owner) {
      data.picture = shot.picture
      data.owner = shot.owner
      data.elapsed =
        active && channel && shot.picture ? sketchMemory(channel).resume(shot.picture, performance.now()) : 0
    }
    const playingSince = now()
    const continuous =
      !!shot.picture || ['aside', 'software', 'document', 'media', 'receipt', 'print'].includes(shot.kind)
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
      const t = now(),
        age = t - data.start
      const run = active && motion && !reduce.matches
      if (run && continuous && t - lastFrame < 1 / 36) {
        raf = requestAnimationFrame(paint)
        return
      }
      lastFrame = t
      const target = t - measured < 0.14 ? raw : 0
      sound += (target - sound) * (target > sound ? 0.53 : 0.19)
      if (t >= expires) cue = ''
      const live = !!cue && run
      paintPerformance(g, shot, {
        landscape,
        still: !run,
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
    }
  }, [key, active, motion, channel, landscape])
  return (
    <canvas
      className="motion-object"
      ref={canvas}
      aria-hidden="true"
      data-actor={shot.kind}
      data-action={shot.action}
      data-picture={shot.picture}
    />
  )
}

// Never export a caption preview or a transient frame. A cloned canvas has no bitmap.
export function freezePerformances(copy, world) {
  for (const el of copy.querySelectorAll('canvas.motion-object')) {
    const n = world.byId.get(el.closest('.field-node')?.dataset.id)
    if (!n?.performance) {
      el.remove()
      continue
    }
    el.width = W * 2
    el.height = H * 2
    const ctx = el.getContext('2d')
    ctx.scale(2, 2)
    paintPerformance(ctx, n.performance, { landscape: !!world.narration, still: true })
    const poster = new Image()
    poster.src = el.toDataURL('image/png')
    poster.className = el.className
    poster.alt = ''
    el.replaceWith(poster)
  }
}
