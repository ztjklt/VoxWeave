import React, { memo, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { economyMode, subscribePower } from './fieldPower.js'
import {
  captionFocus,
  voiceMotionChange,
  voiceBeats,
  voiceLines,
  voicePosition,
  voiceOutlet,
  projectedMeasure,
  voiceOverlap,
  clearReadingExit,
  previousLine,
  carryTime,
} from './fieldVoice.js'
import { cadence, accentByVoice } from './motion/cadence.js'
import { nextPicture } from './motion/album.js'
import { Expression } from './motion/Expression.jsx'
import { speakerFeeling, stableFeeling } from './motion/feelings.js'
import { voicePhrase, visiblePhrase, openingQuote, keepPreviousLine, captionTakesInk } from './voicePhrase.js'
import { paintedInk, continueCaptionInk, canKeepPosition, retainedInk } from './captionTransfer.js'
import { roomForCaptionArt } from './captionFlow.js'
import './voiceCaption.css'
import './captionScript.css'

// These are local rendering opportunities, not proof that a physical
// audience could read the line. Avoid layout reads outside an observed run.
function onScreen(node) {
  if (!node?.isConnected || document.hidden) return false
  if (node.checkVisibility && !node.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
    return false
  const rect = node.getBoundingClientRect()
  return rect.width > 0 && rect.height > 0 &&
    rect.top >= 0 && rect.left >= 0 && rect.bottom <= innerHeight && rect.right <= innerWidth
}

let measureColumns
function lineMeasure() {
  if (!measureColumns) {
    // One em table for the caption's heaviest weight. Never measure the
    // transcript, retain a canvas or force a layout for an incoming letter.
    try {
      const context = document.createElement('canvas').getContext('2d')
      if (context) {
        context.font = '650 100px "PingFang SC", "Microsoft YaHei", sans-serif'
        measureColumns = projectedMeasure(glyph => context.measureText(glyph).width / 100)
      }
    } catch { /* Measurement may be disabled. Keep the conservative advances. */ }
    measureColumns ??= projectedMeasure()
  }
  return measureColumns
}

// Read stationary UI only on placement, never on a microphone sample.
function place(root, camera, prior) {
  // An approved session index sits outside the graph's stacking context.
  // Move the same live caption to its reserved lane on this display only.
  // Never copy text into the page or create a new channel subscription.
  const panel = root.parentElement?.querySelector(':scope > .atlas-showing')
  if (panel) {
    const outlet = panel.querySelector(':scope > .atlas-voice-lane')
    if (!outlet) return null
    const { width, height } = outlet.getBoundingClientRect()
    const box = voiceOutlet(panel.getBoundingClientRect(), width, height)
    return box && { ...box, outlet }
  }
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
  const overlay = !!root.querySelector('.story-cue, .story-preview, .field-layer[data-bridge]:not([data-lens="story"])')
  let covered = overlay ||
    (!camera.scene?.reading && !!root.querySelector('.story-scene[data-departing]'))
  // A resize can arrive before the canvas camera catches up. Keep the
  // caption wholly inside both surfaces during that frame.
  const width = Math.min(bounds.width, camera.width)
  let height = Math.min(bounds.height, camera.height)
  let captionHeight = camera.captionHeight || 0
  if (captionHeight && (Math.abs(bounds.height - camera.height - captionHeight) > 1 ||
      Math.abs(bounds.width - camera.width) > 1)) {
    // The old strip may now be inside the map or outside the window.
    const pane = root.querySelector(':scope > .field-camera-window')
    if (!pane) return null
    height = pane.getBoundingClientRect().bottom - bounds.top
    captionHeight = bounds.height - height
    if (captionHeight < 38) return null
    covered = true
    prior = undefined
  }
  // At landing the departing illustration may remain mounted until
  // React commits the next frame. It already cleared the original line.
  if (prior && !overlay && !root.matches('.weaving-box') &&
      clearReadingExit({ ...camera, width, height, captionHeight }, prior, extras)) return prior
  const box = voicePosition({ ...camera, covered, width, height, captionHeight }, extras)
  if (box && !covered && !root.matches('.weaving-box') && !camera.mode && camera.settled && camera.captionHeight &&
      camera.world.nodes[0]?.opening && camera.scale >= 0.45) {
    const slot = root.querySelector('.field-opening-slot')
    if (slot) return { ...box, slot }
  }
  return box
}

export const VoiceCaption = memo(function VoiceCaption({ channel, cameraRef, root, reactions, motion }) {
  const [cue, setCue] = useState(null)
  const economy = React.useSyncExternalStore(subscribePower, economyMode, () => false)
  const element = useRef(null)
  const painted = useRef(null)
  const retired = useRef(new WeakSet())
  useLayoutEffect(() => {
    const mark = cue?.inline || cue?.phrase
    painted.current = null
    if (!cue?.final || !mark || retired.current.has(mark)) return
    const visible = Array.from(element.current?.querySelectorAll('[data-phrase]') || [],
      (el) => el.textContent).join('')
    painted.current = paintedInk(cue, visible)
    if (!painted.current) retired.current.add(mark)
  }, [cue])
  useLayoutEffect(() => {
    const meter = cadence()
    let camera, box, latest, fading, expiry, quiet, release, focus, meterFrame
    let leavingReading = false
    function level(value) {
      // Keep the envelope across partial replacements. Newly mounted
      // syllables inherit the current value without repainting the map.
      element.current?.style.setProperty('--voice-rise', String(Math.min(1, Math.max(0, value))))
    }
    function clear() {
      meter.clear()
      painted.current = null
      latest = null
      focus = null
      box = null
      leavingReading = false
      clearTimeout(fading)
      clearTimeout(expiry)
      clearTimeout(quiet)
      clearTimeout(release)
      cancelAnimationFrame(meterFrame)
      setCue(null)
    }
    function position(newPhrase = false) {
      if (!camera || !latest) return
      // Resizing the caption area can move glyphs into another line
      // container. A layout update is not a new speech packet.
      if (box && !newPhrase) latest.change = { from: 0, until: 0, append: false }
      const prior = leavingReading && !newPhrase ? box : undefined
      box = place(root.current, camera, prior)
      if (box !== prior) leavingReading = false
      if (latest.inline && !canKeepPosition(latest, box, camera)) {
        retired.current.add(latest.inline)
        latest = { ...latest, inline: null }
      }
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
    let controls
    function trackWindow() {
      panel.disconnect()
      const floating = main?.querySelector('.transcript-window')
      if (floating) panel.observe(floating, { attributeFilter: ['style'] })
      const dock = main?.querySelector('.stage-controls')
      if (controls !== dock) {
        if (controls) resize.unobserve(controls)
        controls = dock
        if (controls) resize.observe(controls)
      }
      if (controls) panel.observe(controls, { childList: true })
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
    // A page can open, close or lose its grant without the camera changing.
    // Watch only the two sets of immediate children, never their text.
    let observedPage, observedLane, observedBadge
    const pages = new MutationObserver(watchPage)
    function watchPage() {
      const parent = root.current?.parentElement
      if (!parent) return
      const panel = parent.querySelector(':scope > .atlas-showing')
      const lane = panel?.querySelector(':scope > .atlas-voice-lane')
      const badge = parent.querySelector(':scope > .map-join')
      if (panel === observedPage && lane === observedLane && badge === observedBadge) return
      if (observedBadge) resize.unobserve(observedBadge)
      observedBadge = badge
      if (badge) resize.observe(badge)
      pages.disconnect()
      pages.observe(parent, { childList: true })
      if (panel) pages.observe(panel, { childList: true })
      if (observedLane) resize.unobserve(observedLane)
      if (lane) resize.observe(lane)
      const changed = observedPage !== undefined
      observedPage = panel
      observedLane = lane
      if (changed && latest) {
        if (latest.expires <= Date.now()) return clear()
        position()
      }
    }
    cameraRef.current = (info) => {
      // The parent stage ref is attached after this child's layout effect.
      if (!camera) {
        main = root.current?.closest('main')
        if (main) windows.observe(main, { childList: true })
        const board = root.current?.closest('.viewport')
        if (board) windows.observe(board, { childList: true })
        const viewport = root.current?.querySelector('.field-camera-window')
        if (viewport) overlays.observe(viewport, { childList: true })
        if (root.current) resize.observe(root.current)
        watchPage()
        trackWindow()
      }
      const changed = info.world.activeId !== camera?.world.activeId
      channel.timing?.camera(info.settled, !!info.mode, changed)
      const resizing =
        camera?.width !== info.width ||
        camera?.height !== info.height ||
        camera?.captionHeight !== info.captionHeight
      const before = camera
      let relocate = false
      camera = info
      if (!latest) return
      // Only the same utterance leaving an actual reading view may
      // stay put. A new destination, manual view or resize starts afresh.
      if (resizing || info.mode || info.scene || info.world.previewFocus || !info.captionHeight)
        leavingReading = false
      else if (changed)
        leavingReading = !!(info.departingReading && before?.scene?.reading && !before.mode && box?.side)
      if (changed || info.mode || info.world.previewFocus || !info.captionHeight || !info.settled ||
          (latest.inline && before?.world !== info.world)) {
        focus = null
        const moving = latest.inline && before?.world === info.world && !info.mode &&
          !info.world.previewFocus && info.captionHeight && !info.scene && !info.departingReading
        const inline = moving ? latest.inline : painted.current
          ? continueCaptionInk(latest, painted.current, before, info, Date.now()) : undefined
        if (latest.leading || latest.phrase || latest.previousPhrase || latest.preview ||
            (latest.inline && latest.inline !== inline)) {
          latest = { ...latest, leading: false, phrase: null, previousPhrase: null, preview: null, inline }
          if (inline) relocate = true
          else if (box) setCue({ ...latest, box })
        }
      }
      // Count from the correction, not the beginning of a long draft.
      if (changed && latest.final && Date.now() - latest.settledAt > 1350) return clear()
      // Keep the last safe location until the lens settles. If the map
      // crosses it, park once instead of chasing gaps on successive frames.
      if (
        relocate || resizing ||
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
        latest = { ...latest, expires: event.expires }
        if (painted.current) retired.current.add(painted.current.mark)
        painted.current = null
        if (latest.inline) {
          latest = { ...latest, inline: null }
          if (box) setCue({ ...latest, box })
        }
        clearTimeout(fading)
        clearTimeout(expiry)
        expiry = setTimeout(clear, Math.max(0, event.expires - Date.now()))
        return
      }
      if (event.level != null) {
        if (!latest || latest.final) return
        meter.level(event.level, performance.now())
        level(event.level)
        const ticket = channel.timing?.ticket(event)
        if (ticket) {
          cancelAnimationFrame(meterFrame)
          meterFrame = requestAnimationFrame(() => {
            const reactive = root.current?.dataset.motion === 'true' &&
              !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
              element.current?.querySelector('.voice-signal,[data-recent]')
            channel.timing.meterFrame(ticket, onScreen(reactive))
          })
        }
        clearTimeout(quiet)
        quiet = setTimeout(() => level(0), 170)
        return
      }
      clearTimeout(fading)
      clearTimeout(expiry)
      const same = !!latest && Number.isSafeInteger(event.serial) && event.serial === latest.serial
      if (!same || event.final) level(0)
      // A corrected final and the next hypothesis can arrive in one task.
      // Keep just the tail on a spare line. Never queue the new speech, or
      // carry anything through clear(), reconnect or a projection change.
      let previous = same ? latest.previous : null
      let previousPhrase = same ? latest.previousPhrase : null
      if (!same || event.final) {
        clearTimeout(release)
        previous = null
        previousPhrase = null
        const remaining = !same && !event.final && carryTime(latest, Date.now())
        if (remaining) {
          previous = latest.text
          previousPhrase = latest.phrase
          release = setTimeout(() => {
            if (!latest?.previous) return
            latest = { ...latest, previous: null, previousPhrase: null }
            if (box) setCue({ ...latest, box })
          }, remaining)
        }
      }
      if (previous && !keepPreviousLine(previous, event.text)) {
        clearTimeout(release)
        previous = null
        previousPhrase = null
      }
      // A local recognizer may send a handful of new words in one burst.
      // Cascade only that suffix. Replacements and finals settle together.
      const change = voiceMotionChange(latest, event)
      const beat = meter.packet(
        performance.now(),
        change.append ? change.until - change.from : 0,
        !same || event.final || event.clipped || latest?.clipped || !change.append,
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
      const point = camera?.world.byId.get(camera.world.activeId)
      const current = point?.performance
      const anchored = camera?.settled && camera.captionHeight && !camera.mode && !camera.world.previewFocus
      const phrase = anchored ? voicePhrase(latest, event, change, point?.label) : null
      const preview = anchored && camera.world.narration && !phrase && !feeling
        ? nextPicture(latest, event, current) : null
      latest = {
        ...event,
        ticket: channel.timing?.ticket(event),
        ink: captionTakesInk(event),
        ...(event.final && phrase && { inkSource: {} }),
        phrase,
        preview: current?.picture === preview?.picture ||
          (current?.kind === 'receipt' && preview?.picture === 'ledger') ||
          (preview?.word && point?.label?.includes(preview.word)) ? null : preview,
        feeling,
        change,
        beat,
        previous,
        previousPhrase,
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
      pages.disconnect()
      windows.disconnect()
      overlays.disconnect()
      panel.disconnect()
      cancelAnimationFrame(placement)
      cancelAnimationFrame(meterFrame)
      unsubscribe()
      cameraRef.current = null
      clearTimeout(fading)
      clearTimeout(expiry)
      clearTimeout(quiet)
      clearTimeout(release)
    }
  }, [channel, cameraRef, root])
  useLayoutEffect(() => {
    if (!cue?.ticket) return
    const mark = (phase) => {
      const lifted = element.current?.hasAttribute('data-quoted')
      const node = lifted ? cue.box.slot?.querySelector('.voice-opening') : element.current
      const phrase = lifted || node?.querySelector('[data-phrase]') ? cue.phrase : undefined
      channel.timing.frame(cue.ticket, phase, onScreen(node), {
        ...phrase,
        stable: cue.final ? undefined : cue.change.from,
        lifted,
      })
    }
    mark('commit')
    let frame = requestAnimationFrame(() => {
      mark('frame')
      frame = requestAnimationFrame(() => mark('afterFrame'))
    })
    return () => cancelAnimationFrame(frame)
  }, [channel, cue?.ticket])
  if (!cue) return null
  const { box, text, serial, final, fading, change } = cue
  const opening = box.slot?.isConnected && (final
    ? openingQuote(text, cue.phrase)
    : cue.previous && openingQuote(cue.previous, cue.previousPhrase))
  const feeling = (reactions && cue.feeling) || cue.preview
  const reserve = cue.preview ? 5 : 3
  const start = feeling ? Array.from(text.slice(0, feeling.index).replace(/\s+/gu, ' ')).length : -1
  const end = feeling ? start + Array.from(feeling.word).length : -1
  // Once confirmed, the map takes over. Keep space for the original words
  // on narrow screens and never show a face after its words scroll away.
  const packet = !cue.clipped && !final ? change : undefined
  const measure = lineMeasure()
  const full = voiceLines(text, box.columns, box.lines, packet, measure)
  const carry = !opening && cue.previous && full.visible.length < box.lines &&
    previousLine(cue.previous, box.columns, measure)
  const face = feeling && !final && !carry &&
    roomForCaptionArt(full.visible, box, reserve, start, measure)
  const words = accentByVoice(
    full,
    change,
    packet ? cue.beat.stress : 0,
    !!packet && cue.beat.sampled,
    cue.clipped,
  )
  const visible = voiceBeats(words, change, final)
  // Reuse the reserved caption footprint. Only an intact phrase next to
  // the current subject can lead. A docked or occluded caption stays plain.
  const phrase = (box.side && visiblePhrase(cue.phrase, visible)) ||
    (cue.inline && !retired.current.has(cue.inline) && retainedInk(cue, visible))
  const caption = (
    <div
      ref={element}
      className="voice-caption"
      data-economy={economy || undefined}
      role="status"
      aria-live="off"
      aria-label={text}
      data-lines={box.lines}
      data-side={box.side}
      data-opening={box.opening || undefined}
      data-quoted={(opening && final) || undefined}
      data-docked={box.docked || undefined}
      data-carry={!!carry || undefined}
      data-still={motion === false || undefined}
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
      {opening && createPortal(
        <span className="voice-opening" data-fading={fading || undefined}>
          {opening.before && <span>{opening.before}</span>}
          <strong>{opening.body}</strong>
        </span>,
        box.slot,
      )}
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
          {carry && <span className="voice-previous"><span>{carry}</span></span>}
          {visible.map((line) => (
            <span key={line[0]?.offset} className="voice-line">
              {line.map(({ glyph, offset, motion, delay, emphasis, edge, recent }, index) => (
                <span
                  key={offset + '-' + glyph}
                  data-wrap-space={(index === 0 && glyph === ' ') || undefined}
                  data-feeling={((!phrase || !!cue.feeling) && offset >= start && offset < end) || undefined}
                  data-fresh={!!motion || undefined}
                  data-arrival={motion}
                  data-phrase={
                    (phrase && offset >= phrase.from && offset < phrase.until && phrase.kind) || undefined
                  }
                  data-accent={(!phrase && cue.ink && emphasis) || undefined}
                  data-edge-ink={(!phrase && cue.ink && edge) || undefined}
                  data-recent={recent || undefined}
                  style={{
                    ...(delay && { '--voice-delay': Math.min(96, Math.round(delay * cue.beat.pace)) + 'ms' }),
                    ...(phrase && offset >= phrase.from && offset < phrase.until &&
                      { '--stroke-delay': Math.round(110 * (offset - phrase.from) / (phrase.until - phrase.from)) + 'ms' }),
                  }}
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
  return box.outlet ? createPortal(caption, box.outlet) : caption
})
