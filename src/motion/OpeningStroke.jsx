import React, { useLayoutEffect, useRef } from 'react'
import { openingStroke } from './openingStroke.js'

const trail = 'M122 78C149 79 163 75 181 63C196 53 212 48 227 53C242 58 244 69 264 70C281 71 293 59 307 58C325 56 333 72 362 72'

// Match the hand-drawn clear space around a live title. The nib and stroke
// use the *same* curve, so that dipping into the trough cannot miss the tip.
// There is one finite pass. The small wave in the branch hub is unchanged.
export function OpeningStroke({ channel }) {
  const pass = useRef({ used: false })
  const art = useRef(null)
  const track = useRef(null)
  const tip = useRef(null)
  const wash = useRef(null)
  useLayoutEffect(() => {
    let frame, began
    const el = art.current
    const line = track.current
    const pen = tip.current
    const dry = wash.current
    const length = line.getTotalLength()
    function set(t) {
      const p = line.getPointAtLength(length*t)
      const tilt = Math.sin(Math.PI*t)*5 - Math.sin(3*Math.PI*t)*2
      line.style.strokeDashoffset = String(1-t)
      dry.style.strokeDashoffset = String(1-t)
      pen.setAttribute('transform', 'translate('+p.x+' '+p.y+') rotate('+tilt+')')
    }
    function paint(now) {
      began ??= now
      const t = Math.max(0, Math.min(1,(now-began)/680))
      set(t*t*(3-2*t))
      if (t < 1) frame = requestAnimationFrame(paint)
    }
    const detach = openingStroke(channel, matchMedia('(prefers-reduced-motion: reduce)'), state => {
      if (el.dataset.ink === state) return
      el.dataset.ink = state
      cancelAnimationFrame(frame)
      if (state !== 'drawing') return set(state === 'rest' ? 0 : 1)
      began = null
      set(0)
      frame = requestAnimationFrame(paint)
    }, pass.current)
    return () => {
      detach()
      cancelAnimationFrame(frame)
      delete el.dataset.ink
    }
  },[channel])
  return (
    <svg className="ms-dawn" ref={art} viewBox="0 0 450 114" fill="none" aria-hidden="true"
      strokeLinecap="round" strokeLinejoin="round">
      <g stroke="var(--ms-aqua)">
        <path d="M17 79 Q50 77.5 69 79 M26 83 Q48 82.4 58 83M34 87L49 86.6" opacity=".48" />
        <path d="M64 77C78 65 88 69.5 94 74Q102 78 122 78" strokeWidth="2.65" />
        <path d="M57 77 Q73 72 77 70Q83 66 96 74M59 80Q98 79 113 81" strokeWidth="1.2" />
        <path d="M79 54Q85 52 90 56Q92 50 97 49M49 61Q55 61 57 64Q60 61 65 60" strokeWidth="1.8" />
      </g>
      <circle cx="61" cy="72" r="5.3" fill="var(--ms-copper)" />
      <path d="M61 66.9Q68 69 66 74" stroke="#ffce87" strokeWidth="1.5"/>
      <g stroke="var(--ms-aqua)">
        <path d="M362 72Q371 71 381 74Q394 77 426 75M397 81L414 80.6M372 79Q384 78 393 79" opacity=".65" />
        <path d="M373 63Q384 59 392 61M366 59L373 54" opacity=".45"/>
        <path d="M356 75C351 66 365 61 369 69C374 80 355 83 356 73" strokeWidth="1.6" />
      </g>
      <circle cx="362" cy="72" r="3.6" fill="var(--ms-copper)"/>
      <path ref={wash} d={trail} transform="translate(.25 1.65)" stroke="var(--ms-aqua)"
        strokeDasharray="1 1" pathLength="1" strokeWidth="2.15" opacity=".26" />
      <path ref={track} d={trail} stroke="var(--ms-aqua)" strokeDasharray="1 1" pathLength="1" strokeWidth="2.25" />
      <g ref={tip} transform="translate(362 72)">
        <path d="M-4 2Q9 0 39 4Q48 5 52 9Q34 11 12 7Z" fill="#224c391c"/>
        <g stroke="#253c33" strokeWidth="1.85">
          <path d="M0 0Q6-9 7-19L18-22L24-13L20-8Q11-8 0 0Z" fill="#f3ce86" />
          <path d="M0 0L12-13M16-9L20-14M5-10L9-15" strokeWidth="1.22"/>
          <circle cx="12" cy="-13" r="1.8" fill="#224538" stroke="none"/>
          <path d="M8-22L41-58Q48-65 54-61Q61-57 57-49L23-9Z" fill="#1d5448"/>
          <path d="M9-22Q17-18 23-9L19-5L5-18Z" fill="#e5b75c"/>
          <path d="M13-24L39-52" stroke="#87b7a0" strokeWidth="2.05"/>
          <path d="M15-23L24-13M34-51L47-38L50-42L37-54Z" fill="#e27448" />
          <path d="M39-54L49-60Q53-60 54-58L44-47Z" fill="#f2ce8b"/>
          <path d="M26-16L40-32" stroke="#f8f2db" strokeWidth="1.02" opacity=".64"/>
          <path d="M13-9L8-14M26-27L34-36M49-46L52-50" stroke="#fff4c4" strokeWidth="1.15"/>
        </g>
        <path d="M-4 -1Q-1-3 2 0L3 1Q-2 2-5 1Z" fill="var(--ms-copper)"/>
      </g>
    </svg>
  )
}
