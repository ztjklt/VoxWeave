import React from 'react'
import './inkLinks.css'

// Fixed world sizes, independent of the zoom-dependent shaft. The point
// meets the original endpoint. Nothing projects forward beyond the tip.
const nib = {
  cause: 'M1 1 Q11 3 19 8 Q11 13 1 15 L5 8 Z',
  flow: 'M1 1 H8 L19 8 L8 15 H1 L12 8 Z',
  detail: 'M4 2 L19 8 L4 14 L8 8 Z',
  rebut: 'M4 2 L19 8 L4 14 L8 8 Z',
}

export function InkLinkTips({ prefix, links }) {
  const tips = new Map()
  for (const link of links) if (link?.tip) tips.set(link.tip, link)
  return Array.from(tips, ([tip, { tone, short }]) => (
    <marker
      key={tip}
      id={prefix + tip}
      data-ink-link={tone}
      orient="auto"
      markerUnits="userSpaceOnUse"
      viewBox="0 0 20 16"
      preserveAspectRatio="none"
      markerWidth={short ? 11 : 20}
      markerHeight={short ? 12 : 16}
      refX="19"
      refY="8"
    >
      <path d={nib[tone]} fill="currentColor" />
    </marker>
  ))
}

// Keep the actual marker-end on the path for fieldDrawing's direction
// check. Both strands and both terminals stay under the same growth mask.
export function InkLink({ edge, link, prefix }) {
  const pair = link.tone === 'pair'
  const start = edge.points[0], end = edge.points.at(-1)
  const ring = (p) => (
    <circle cx={p.x} cy={p.y} r="4" fill="var(--f-paper)" stroke="currentColor" strokeWidth="2.5" />
  )
  return (
    <>
      <path
        className="field-link"
        d={edge.d}
        fill="none"
        stroke="currentColor"
        strokeWidth={pair ? 5 : 3.5}
        strokeLinecap={edge.kind === 'condition' ? 'round' : 'butt'}
        strokeLinejoin="round"
        strokeDasharray={edge.kind === 'condition' ? '14 7 3 7' : undefined}
        markerEnd={link.tip ? 'url(#' + prefix + link.tip + ')' : undefined}
      />
      {pair ? (
        <>
          <path d={edge.d} fill="none" stroke="var(--f-paper)" strokeWidth="1.3" strokeLinejoin="round" />
          {ring(start)}
          {ring(end)}
        </>
      ) : (
        <circle cx={start.x} cy={start.y} r="4.8" fill="currentColor" />
      )}
    </>
  )
}

// The router leaves 17.5 units of paper on each side of the original text.
// These small printer's marks stay inside that margin, without extra type.
const marks = {
  cause: 'M0 -5 L3.2 0 0 5 -3.2 0 Z',
  flow: 'M-1.6 -5 H1.6 V5 H-1.6 Z',
  pair: 'M-3.5 -4 H3.5 V-1.5 H-3.5 Z M-3.5 1.5 H3.5 V4 H-3.5 Z',
}

export function InkLabelMarks({ tone, width }) {
  const d = marks[tone]
  if (!d) return null
  const inset = width / 2 - 9.5
  return (
    <g fill="currentColor">
      <path d={d} transform={'translate(' + -inset + ' 0)'} />
      <path d={d} transform={'translate(' + inset + ' 0)'} />
    </g>
  )
}
