import React, { memo } from 'react'
import { stampDrawing, strokeMillis, washAlpha } from './drawing.js'
import { inkSubject } from './library.js'
import { landingDrawing } from './gestureArrival.js'
import './penStamp.css'

export const PenStamp = memo(function PenStamp({id,fieldClass,miniature,landed,pose}) {
  const entry = landed ? landingDrawing(id) : inkSubject(pose || id)
  const drawing = stampDrawing(entry)
  if (!drawing) return null
  return <svg viewBox="0 0 240 210" className={miniature ? 'directory-plate' : fieldClass ? 'pen-stamp '+fieldClass : 'pen-stamp'}
    data-pen={miniature ? undefined : id} data-pose={pose || undefined} data-landed={landed || undefined} aria-hidden="true"
    fill="none" strokeLinecap="round" strokeLinejoin="round">
    {drawing.strokes.map(({at,span,d,color,size,ribbon,fill,contact},i) =>
      <g key={i} style={{'--touch':Math.round(at*strokeMillis)+'ms',
        '--lift': Math.max(20,Math.round(span*strokeMillis))+'ms'}}>
        {fill && <path d={d} className={size?'pen-wash':'pen-spot'} fill={fill} fillOpacity={washAlpha(fill)}/>}
        {color && <path d={d} className="pen-trace" stroke={color} strokeOpacity=".97" strokeWidth={ribbon?Math.max(.9,size*.46):size} pathLength="1"/>}
        {ribbon && <path d={ribbon} className="pen-weight" fill={color} fillOpacity=".97" />}
        {contact && !miniature && <path className="pen-point" d={d} pathLength="1" display="none"
          stroke={color} strokeWidth={Math.max(3.6,size*1.72)} strokeDasharray=".001 2" />}
      </g>)}
  </svg>
})
