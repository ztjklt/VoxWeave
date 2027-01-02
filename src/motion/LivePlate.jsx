import { releaseCanvasOnUnmount } from '../releaseCanvas.js'
import React, { useEffect, useLayoutEffect, useRef } from 'react'
import { livingDetail } from './album.js'
import { economyMode } from '../fieldPower.js'
import { sketchMemory } from './previewMemory.js'
import { drawSpread } from './spread.js'

// Lives inside the focused point in world coordinates. The public drawing,
// label, camera target and export all survive a discarded hypothesis intact.
export function LivePlate({ channel, motion, shot, opening }) {
  const ref = useRef(null)
  useEffect(() => releaseCanvasOnUnmount(ref.current), [])
  useLayoutEffect(() => {
    const el = ref.current,
      g = el.getContext('2d')
    const reduce = matchMedia('(prefers-reduced-motion: reduce)')
    const mounted = performance.now()
    const retired = new Map()
    const memory = sketchMemory(channel)
    memory.remember(shot?.picture, mounted)
    function retire() {
      if (hit) retired.set(hit.picture, performance.now() + 3200)
    }
    let previous,
      hit,
      since,
      last = -1000,
      expiry,
      raf,
      sound = 0,
      raw = 0,
      measured = 0
    function clear() {
      clearTimeout(expiry)
      cancelAnimationFrame(raf)
      retire()
      hit = previous = null
      delete el.dataset.picture
      el.hidden = true
      g.clearRect(0, 0, el.width, el.height)
    }
    function draw() {
      cancelAnimationFrame(raf)
      if (!hit) return
      const t = performance.now()
      const still = reduce.matches || !motion
      if (!still) raf = requestAnimationFrame(draw)
      if (!still && t - last < (economyMode() ? 49 : 34)) return
      last = t
      sound += ((t - measured < 230 ? raw : 0) - sound) * 0.34
      const age = (t - since) / 1000 + 0.17
      g.save()
      g.scale(2, 2)
      g.clearRect(0, 0, 800, 424)
      drawSpread(
        g,
        { ...hit, live: true, artSide: shot?.artSide || 'right', phrase: hit.word },
        { age, time: age, level: still ? 0 : sound, still },
      )
      g.restore()
    }
    function schedule(t) {
      clearTimeout(expiry)
      expiry = setTimeout(clear, Math.max(0, t - Date.now()))
    }
    const off = channel.subscribe((e) => {
      if (e.level != null) {
        raw = e.level
        measured = performance.now()
        return
      }
      if (e.hold) {
        if (previous?.serial === e.serial) schedule(e.expires)
        return
      }
      if (hit && e.final && !e.clear && !e.withdrawn && !e.private && e.text?.includes(hit.word))
        memory.release(hit.picture, since - 170, performance.now())
      if (!e.text || e.clear || e.final || e.expires <= Date.now()) return clear()
      const now = performance.now()
      for (const [picture, until] of retired) if (now >= until) retired.delete(picture)
      const candidate = livingDetail(previous, e, hit, now - since, shot, retired.keys(), memory.recent(now))
      if (
        !candidate ||
        candidate.picture === shot?.picture ||
        (shot?.kind === 'aside' && now - mounted < 4100) ||
        (shot?.kind === 'receipt' && candidate.picture === 'ledger') ||
        (!opening && (now - mounted < 3500 || e.text.length < 7))
      ) {
        if (hit) clear()
        previous = e
        schedule(e.expires)
        return
      }
      previous = e
      schedule(e.expires)
      if (candidate.picture === hit?.picture) {
        const changed = candidate.word !== hit.word
        hit = candidate
        if (changed) draw()
        return
      }
      retire()
      hit = candidate
      memory.remember(hit.picture, now)
      since = now
      last = -1000
      el.dataset.picture = hit.picture
      el.hidden = false
      draw()
    })
    reduce.addEventListener('change', draw)
    return () => {
      off()
      clear()
      reduce.removeEventListener('change', draw)
    }
  }, [channel, motion, shot?.id, shot?.action, shot?.picture, shot?.phrase, opening])
  return <canvas ref={ref} className="live-plate" aria-hidden="true" hidden width="1600" height="848" />
}
