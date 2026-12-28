import React, { memo, useLayoutEffect, useRef, useState } from 'react'
import {
  captionFocus,
  voiceMotionChange,
  voiceBeats,
  voiceLines,
  voicePosition,
  voiceOverlap,
  previousLine,
  carryTime,
} from './fieldVoice.js'
import { cadence, accentByVoice } from './motion/cadence.js'
import { nextPicture } from './motion/album.js'
import { Expression } from './motion/Expression.jsx'
import { speakerFeeling, stableFeeling } from './motion/feelings.js'
import './voiceCaption.css'

// Read stationary UI only on placement, never on a microphone sample.
function place(root, camera) {
  const bounds = root.getBoundingClientRect()
  const extras = []
  const stage = root.closest('main') || root.parentElement
  for (const el of stage.querySelectorAll(
    '.map-join,.field-guide,.field-mention,.field-direction,.field-bridge,.field-reading,.transcript-window,.stage-controls,.stage-flyout',
  )) {
    const r = el.getBoundingClientRect()
    if (r.width && r.height)
      extras.push({
        x: r.left - bounds.left + r.width / 2,
        y: r.top - bounds.top + r.height / 2,
        w: r.width,
        h: r.height,
      })
  }
  // These views lay text out independently of the graph's world coordinates.
  const covered =
    !!root.querySelector('.story-cue, .story-preview, .field-layer[data-bridge]:not([data-lens="story"])') ||
    (!camera.scene?.reading && !!root.querySelector('.story-scene[data-departing]'))
  // A resize can arrive before the canvas camera catches up. Keep the
  // caption wholly inside both surfaces during that frame.
  const width = Math.min(bounds.width, camera.width)
  const height = Math.min(bounds.height, camera.height)
  return voicePosition({ ...camera, covered, width, height }, extras)
}

export const VoiceCaption = memo(function VoiceCaption({ channel, cameraRef, root, reactions, motion }) {
  const [cue, setCue] = useState(null)
  const element = useRef(null)
  useLayoutEffect(() => {
    const meter = cadence()
    let camera, box, latest, fading, expiry, quiet, release, focus
    function level(value) {
      // Keep the envelope across partial replacements. Newly mounted
      // syllables inherit the current value without repainting the map.
      element.current?.style.setProperty('--voice-rise', String(Math.min(1, Math.max(0, value))))
    }
    function clear() {
      meter.clear()
      latest = null
      focus = null
      box = null
      clearTimeout(fading)
      clearTimeout(expiry)
      clearTimeout(quiet)
      clearTimeout(release)
      setCue(null)
    }
    function position(newPhrase = false) {
      if (!camera || !latest) return
      // Resizing the caption area can move glyphs into another line
      // container. A layout update is not a new speech packet.
      if (box && !newPhrase) latest.change = { from: 0, until: 0, append: false }
      box = place(root.current, camera)
      setCue(box ? { ...latest, box } : null)
    }
    // The transcript floats outside the camera. Observe only its geometry,
    // never the changing transcript text or the camera's transform.
    let main, placement
    const panel = new MutationObserver(() => {
      if (!latest || placement) return
      placement = requestAnimationFrame(() => {
        placement = null
        position()
      })
    })
    function trackWindow() {
      panel.disconnect()
      const floating = main?.querySelector('.transcript-window')
      if (floating) panel.observe(floating, { attributeFilter: ['style'] })
      position()
    }
    const windows = new MutationObserver(trackWindow)
    const overlays = new MutationObserver((mutations) => {
      for (const m of mutations) {
        const nodes = [...m.addedNodes, ...m.removedNodes]
        if (nodes.some((n) => n.matches?.('.story-cue,.story-preview'))) return position()
        if (
          camera?.settled &&
          nodes.some((n) =>
            n.matches?.('.story-scene,.field-guide,.field-mention,.field-direction,.map-join'),
          )
        )
          return position()
      }
    })
    const resize = new ResizeObserver(() => position())
    cameraRef.current = (info) => {
      // The parent stage ref is attached after this child's layout effect.
      if (!camera) {
        main = root.current?.closest('main')
        if (main) windows.observe(main, { childList: true })
        const viewport = root.current?.querySelector('.field-camera-window')
        if (viewport) overlays.observe(viewport, { childList: true })
        if (root.current) resize.observe(root.current)
        trackWindow()
      }
      const changed = info.world.activeId !== camera?.world.activeId
      const resizing =
        camera?.width !== info.width ||
        camera?.height !== info.height ||
        camera?.captionHeight !== info.captionHeight
      camera = info
      if (!latest) return
      if (changed || info.mode || info.world.previewFocus || !info.captionHeight) {
        focus = null
        if (latest.leading) {
          latest = { ...latest, leading: false }
          if (box) setCue({ ...latest, box })
        }
      }
      // Count from the correction, not the beginning of a long draft.
      if (changed && latest.final && Date.now() - latest.settledAt > 1350) return clear()
      // Keep the last safe location until the lens settles. If the map
      // crosses it, park once instead of chasing gaps on successive frames.
      if (
        resizing ||
        info.settled ||
        !box ||
        (changed && info.world.narration) ||
        (!box.docked && !info.departingReading && voiceOverlap(info, box))
      )
        position()
    }
    const unsubscribe = channel.subscribe((event) => {
      if (event.clear) return clear()
      if (event.hold) {
        if (!latest || latest.serial !== event.serial) return
        clearTimeout(fading)
        clearTimeout(expiry)
        expiry = setTimeout(clear, Math.max(0, event.expires - Date.now()))
        return
      }
      if (event.level != null) {
        if (!latest || latest.final) return
        meter.level(event.level, performance.now())
        level(event.level)
        clearTimeout(quiet)
        quiet = setTimeout(() => level(0), 170)
        return
      }
      clearTimeout(fading)
      clearTimeout(expiry)
      const same = event.serial === latest?.serial
      if (!same || event.final) level(0)
      // A corrected final and the next hypothesis can arrive in one task.
      // Keep just the tail on a spare line. Never queue the new speech, or
      // carry anything through clear(), reconnect or a projection change.
      let previous = same ? latest.previous : null
      if (!same || event.final) {
        clearTimeout(release)
        previous = null
        const remaining = !same && !event.final && carryTime(latest, Date.now())
        if (remaining) {
          previous = latest.text
          release = setTimeout(() => {
            if (!latest?.previous) return
            latest = { ...latest, previous: null }
            if (box) setCue({ ...latest, box })
          }, remaining)
        }
      }
      // A local recognizer may send a handful of new words in one burst.
      // Cascade only that suffix. Replacements and finals settle together.
      const change = voiceMotionChange(latest, event)
      const beat = meter.packet(
        performance.now(),
        change.append ? change.until - change.from : 0,
        !same || event.final,
      )
      // Once the new sentence starts below a correction, keep its
      // baseline when the previous line retires from the spare row.
      const lower = !!previous || !!(same && latest?.lower)
      const now = Date.now()
      focus = captionFocus(focus, camera, event, now)
      const feeling =
        !event.clipped && !event.private && !event.withdrawn && !event.speakerReview
          ? event.final
            ? speakerFeeling(event.text)
            : same && !latest?.clipped
              ? stableFeeling(latest?.text, event.text)
              : null
          : null
      const current = camera?.world.byId.get(camera.world.activeId)?.performance
      const preview = camera?.world.narration && !feeling ? nextPicture(latest, event, current) : null
      latest = {
        ...event,
        preview: current?.picture === preview?.picture || (current?.kind==='receipt' && preview?.picture==='ledger') ? null : preview,
        feeling,
        change,
        beat,
        previous,
        lower,
        leading: focus?.leading,
        settledAt: event.final ? now : null,
      }
      if (!box || !same) position(!same)
      else setCue({ ...latest, box })
      const ms = Math.max(0, event.expires - Date.now())
      fading = setTimeout(
        () => {
          if (box) setCue({ ...latest, box, fading: true })
        },
        Math.max(0, ms - 320),
      )
      expiry = setTimeout(clear, ms)
    })
    return () => {
      resize.disconnect()
      windows.disconnect()
      overlays.disconnect()
      panel.disconnect()
      cancelAnimationFrame(placement)
      unsubscribe()
      cameraRef.current = null
      clearTimeout(fading)
      clearTimeout(expiry)
      clearTimeout(quiet)
      clearTimeout(release)
    }
  }, [channel, cameraRef, root])
  if (!cue) return null
  const { box, text, serial, final, fading, change } = cue
  const feeling = (reactions && cue.feeling) || cue.preview
  const reserve = cue.preview ? 5 : 3
  const start = feeling ? Array.from(text.slice(0, feeling.index).replace(/\s+/gu, ' ')).length : -1
  const end = feeling ? start + Array.from(feeling.word).length : -1
  // Once confirmed, the map takes over. Keep space for the original words
  // on narrow screens and never show a face after its words scroll away.
  const short =
    feeling && !final && box.columns >= 7 + reserve && voiceLines(text, box.columns - reserve, box.lines)
  const face = short && short.visible[0]?.[0]?.offset <= start
  const columns = face ? box.columns - reserve : box.columns
  const words = accentByVoice(face ? short : voiceLines(text, columns, box.lines), change, cue.beat.stress)
  const visible = voiceBeats(words, change, final)
  const carry = cue.previous && visible.length < box.lines && previousLine(cue.previous, columns)
  return (
    <div
      ref={element}
      className="voice-caption"
      role="status"
      aria-live="off"
      aria-label={text}
      data-lines={box.lines}
      data-side={box.side}
      data-opening={box.opening || undefined}
      data-docked={box.docked || undefined}
      data-lower={(cue.lower && !carry && visible.length < box.lines) || undefined}
      data-leading={cue.leading || undefined}
      data-final={final}
      data-fading={fading || undefined}
      style={{
        left: box.x - box.w / 2,
        top: box.y - box.h / 2,
        width: box.w,
        height: box.h,
        fontSize: box.font,
        '--speech-pace': cue.beat.pace,
        '--speech-stress': cue.beat.stress,
      }}
    >
      <div key={serial} className="voice-phrase" aria-hidden="true">
        {face ? (
          <Expression picture={feeling.picture} mood={feeling.mood} motion={motion} channel={channel} />
        ) : (
          <span className="voice-signal">
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
        )}
        <span className="voice-lines">
          {carry && <span className="voice-previous">{carry}</span>}
          {visible.map((line) => (
            <span key={line[0]?.offset} className="voice-line">
              {line.map(({ glyph, offset, motion, delay, emphasis, edge, recent }) => (
                <span
                  key={offset + '-' + glyph}
                  data-feeling={(offset >= start && offset < end) || undefined}
                  data-fresh={!!motion || undefined}
                  data-arrival={motion}
                  data-accent={emphasis || undefined}
                  data-edge-ink={edge || undefined}
                  data-recent={recent || undefined}
                  style={
                    delay
                      ? { '--voice-delay': Math.min(128, Math.round(delay * cue.beat.pace)) + 'ms' }
                      : undefined
                  }
                >
                  {glyph}
                </span>
              ))}
            </span>
          ))}
        </span>
      </div>
    </div>
  )
})
