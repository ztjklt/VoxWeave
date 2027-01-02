import React, { useLayoutEffect, useRef, useState } from 'react'
import { PenStamp } from './pen/PenStamp.jsx'
import { localPrints } from './inkArt.js'
import { imageProviderName, isImageProvider } from './artProvider.js'
import { hasPixels, isGif, stillFrame } from './artFallback.js'
import { revealSlot } from './fieldSlotReveal.js'
import './fieldArtSlot.css'

export function slotCredit({ artSlot, image, generated, generatedBy }) {
  if (['pending', 'fallback'].includes(artSlot?.state) && localPrints.has(image)) return '本机贴图'
  if (!image || artSlot?.state !== 'ready') return ''
  if (generated || artSlot.kind === 'illustration')
    return (isImageProvider(generatedBy) ? imageProviderName(generatedBy) : 'AI') + ' 示意图'
  if (localPrints.has(image)) return '本机贴图'
  return artSlot.credit || '配图 · 来源未标注'
}

// Reserve the second line for the licence even with a long author name.
// The full credit remains on the parent point and in the title.
function sourceLines(credit) {
  const match = /^Wikimedia Commons · (.+) · (CC0(?: 1\.0)?|Public domain)$/iu.exec(credit)
  if (match) return [match[1], 'Commons · ' + match[2]]
}

// Each source starts behind its own sheet. A cached image, a decoder error
// and a late response all leave the parent button and text in place.
function SlotPaper({ src, credit, reveal, paperRef, print }) {
  const [decoded, setDecoded] = useState(false)
  const [failed, setFailed] = useState(false)
  const lines = sourceLines(credit)
  const wash = useRef(null)
  useLayoutEffect(() => {
    if (reveal && decoded && !failed) return revealSlot(wash.current)
  }, [reveal, decoded, failed])
  return (
    <span ref={paperRef} className="field-slot-paper" data-loaded={!!print || (decoded && !failed) || undefined}>
      <svg className="field-slot-mount" viewBox="0 0 288 218" fill="none" aria-hidden="true" preserveAspectRatio="none">
        <path d="M3 22Q2 11 4 3L32 2M257 216Q278 214 285 215L286 194M11 6L21 5M281 205L281 211" />
      </svg>
      <span ref={wash} className="field-slot-wash" aria-hidden="true">
        <svg viewBox="0 0 208 132" preserveAspectRatio="xMidYMid slice" fill="none">
          <g stroke="currentColor" opacity=".33" strokeLinecap="round" strokeLinejoin="round">
            <path d="M17 35Q16 29 18 18L44 17M161 17Q179 16 190 18L191 37M192 97Q191 109 189 114L165 116M39 115Q29 116 17 114L16 98" strokeWidth="1.9"/>
            <path d="M37 94Q60 74 82 51Q97 65 121 88M111 77Q122 64 139 59L168 90M39 99Q88 96 167 98" strokeWidth="1.6"/>
            <path d="M119 45C109 41 113 29 122 30S135 48 120 46M76 57L83 64L89 59"/>
          </g>
        </svg>
      </span>
      {print ? (
        <span className="field-slot-print">
          <PenStamp id={print} fieldClass="field-slot-pen" />
          <span>{credit}</span>
        </span>
      ) : src && !failed && (
        <span className="field-slot-print">
          <img
            src={src}
            alt=""
            draggable={false}
            decoding="async"
            onLoad={e => hasPixels(e.currentTarget) ? setDecoded(true) : setFailed(true)}
            onError={() => setFailed(true)}
          />
          {lines ? (
            <span className="field-slot-credit" title={credit}>
              <bdi>{lines[0]}</bdi>
              <bdi>{lines[1]}</bdi>
            </span>
          ) : <span title={credit}>{credit}</span>}
        </span>
      )}
    </span>
  )
}

// The field supplies its motion preference on the enclosing root. Only a
// GIF needs to follow changes. Do not mount a moving frame while deciding.
function GifPaper({ src, credit }) {
  const paper = useRef(null)
  const [frame, setFrame] = useState(null)
  useLayoutEffect(() => {
    const root = paper.current.closest('.field-root')
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    let version = 0, quiet
    function update() {
      const next = root?.dataset.motion === 'false' || reduced.matches
      if (quiet === next) return
      quiet = next
      const request = ++version
      if (!quiet) return setFrame(src)
      setFrame(null)
      stillFrame(src).then(still => {
        if (version === request) setFrame(still || null)
      }, () => {})
    }
    const observer = new MutationObserver(update)
    if (root) observer.observe(root, { attributes: true, attributeFilter: ['data-motion'] })
    reduced.addEventListener('change', update)
    update()
    return () => {
      version++
      observer.disconnect()
      reduced.removeEventListener('change', update)
    }
  }, [src])
  return <SlotPaper key={frame || 'paper'} paperRef={paper} src={frame} credit={credit} />
}

export function FieldArtSlot({ node, print }) {
  const { kind, state } = node.artSlot
  const interim = ['pending', 'fallback'].includes(state) && localPrints.has(node.image)
  const src = state === 'ready' || interim ? node.image : null
  const Paper = src && isGif(src) ? GifPaper : SlotPaper
  return (
    <span className="field-art-slot" data-art-slot={state} data-art-kind={kind}>
      <Paper
        key={interim && print ? 'pen-' + print : src || 'paper'}
        print={interim && print}
        src={src}
        credit={slotCredit(node)}
        reveal={state === 'ready' && !localPrints.has(src)}
      />
    </span>
  )
}
