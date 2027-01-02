import React, { memo } from 'react'
import { headingEdges } from './headingEdges.js'
import './headingPaper.css'

// Replace only the decoration. The letterforms, hit target, focus and
// narration are still the original button. No transient first frame.
export const HeadingPaper = memo(function HeadingPaper({ role, w, h, id, reverse }) {
  const { sheet, ink, press, dry } = headingEdges(role, w, h, id)
  // Each M starts a fresh pen stroke. A dashed compound path would
  // otherwise expose every side of a heading at once.
  const strokes = ink.split(/(?=M)/u).map(s => s.trim()).filter(Boolean)
  const interval = Math.floor(350 / strokes.length)
  return (
    <svg className="heading-paper" width={w} height={h} viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none" aria-hidden="true" focusable="false"
      strokeLinecap="round" strokeLinejoin="round">
      <g transform={reverse ? `translate(${w} 0) scale(-1 1)` : undefined}>
        <path d={sheet} stroke="none" />
        {strokes.map((d,i) => <path key={i} d={d} fill="none" stroke="currentColor" pathLength="1"
          opacity=".83" className="heading-stroke" style={{ '--turn': i*interval+'ms', '--travel': interval+'ms' }}/>) }
        <path d={press} className="heading-touch" fill="currentColor" />
        {dry && <path d={dry} className="heading-touch" fill="none" stroke="currentColor" strokeWidth=".9" opacity=".6" />}
      </g>
    </svg>
  )
})

// The existing ordinal stays live text, with its original size.
export function ListRing() {
  return (
    <svg className="heading-ring" aria-hidden="true" focusable="false" viewBox="0 0 34 34">
      <path d="M6 9C11 1 23 0 29 9C35 17 30 30 20 31C5 34 -2 18 6 9Z" fill="currentColor" opacity=".08" />
      <path d="M12 4C24 -1 33 10 31 20C29 32 14 36 6 26C0 18 3 9 11 5Q14 3 19 4"
        stroke="currentColor" className="heading-stroke" pathLength="1" fill="none" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M3 19Q0 6 14 3Q4 7 3 19Z M22 32Q29 29 32 21Q31 29 22 32Z" fill="currentColor" />
    </svg>
  )
}
