import React, { memo } from 'react'
import { branchInk, frameDelivery } from './penDelivery.js'
import { frameKind } from './pencilMarks.js'
import { mapContour } from './mapContour.js'
import './mindInk.css'

export const MindWire = memo(function MindWire({ d, color, active, main }) {
  const weight = active ? 4.5 : main ? 3.45 : 2.55
  const lines = branchInk(d, weight)
  if (!lines) return <path className="ms-link" pathLength="1" stroke={color} strokeWidth={weight} d={d} fill="none" />
  return <g className="mind-wire" color={color} stroke={color} strokeLinejoin="round" strokeLinecap="round" fill="none"
    style={{ '--mind-pull': lines.pull }}>
    <path d={lines.centre} strokeWidth={weight*1.55} opacity=".11" />
    <path d={lines.shadow} strokeWidth=".96" opacity=".44" />
    <path className="mind-ribbon" d={lines.edge} stroke="none" fill={color} opacity=".97" />
    <path className="ms-link sketch-stroke" data-mind-spine="" d={lines.centre}
      stroke={color} strokeWidth="1.02" pathLength="1" />
  </g>
})

export const MindFrame = memo(function MindFrame({ w, h, id, reverse, picture, question, pair, turn, brief, entry }) {
  const kind = frameKind({ picture, question, pair, turn })
  const contour = mapContour({ w, h, kind, id, entry })
  const runs = frameDelivery({ w, h, kind, brief, id, entry, contour })
  if (!runs.length) return null
  return <svg className="mind-frame" width={w} height={h} aria-hidden="true" viewBox={'0 0 '+w+' '+h}
    data-pencil-frame={kind} data-open={picture || question || undefined}
    data-map-rim={contour ? true : undefined}
    fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
    <g transform={reverse ? 'translate('+w+' 0) scale(-1 1)' : undefined}>
      {runs.map(({ run, lines, style }) => (
        <g key={run} className={'mind-frame-segment run-'+run} style={style}>
          {contour && <path className="mind-frame-tip" d={lines.at(-1).d} pathLength="1" />}
          {lines.map(({ d, width, opacity }, i) => (
            <path key={i} d={d} pathLength="1" strokeWidth={width} opacity={opacity} />
          ))}
        </g>
      ))}
    </g>
  </svg>
})
