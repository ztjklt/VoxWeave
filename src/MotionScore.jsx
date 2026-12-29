import React, { useId, useLayoutEffect, useRef } from 'react'
import { FieldIllustration } from './FieldIllustration.jsx'
import { FieldGlyph } from './FieldGlyph.jsx'
import { fieldIllustrations } from './fieldIllustrations.js'
import './motionScore.css'

function Foil({ amount }) {
  return (
    <span className="ms-amount">
      {Array.from(amount).map((ch, i) => (
        <span key={i} style={{ '--rank': i }} className={/[\d.]/u.test(ch) ? 'ms-digit' : 'ms-unit'}>
          {ch}
        </span>
      ))}
    </span>
  )
}

function Orrery({ illustration, orientation = 0, image }) {
  const id = 'wash' + useId().replace(/\W/gu, '')
  return (
    <span className="ms-art" data-side={orientation}>
      <svg viewBox="0 0 320 320" className="ms-circuit" fill="none">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2=".85" y2="1">
            <stop stopColor="#80b09a" stopOpacity=".48" />
            <stop offset="1" stopColor="#588a76" stopOpacity=".02" />
          </linearGradient>
        </defs>
        <circle cx="160" cy="160" r="116" fill={'url(#' + id + ')'} className="ms-sun" />
        <circle
          cx="160"
          cy="160"
          r="122"
          stroke="#407966"
          opacity=".42"
          strokeWidth=".9"
          className="ms-stroke"
          pathLength="1"
        />
        <g className="ms-turn">
          <circle
            cx="160"
            cy="160"
            r="144"
            stroke="#276857"
            strokeWidth="1.5"
            strokeDasharray="1 10"
            opacity=".6"
          />
          <path
            d="M160 16 A144 144 0 0 1 270 67"
            stroke="#ad4f29"
            strokeWidth="1.6"
            pathLength="1"
            className="ms-stroke"
          />
          <circle cx="270" cy="67" r="3.6" fill="#bc4b2c" />
        </g>
        <g transform="rotate(-26 160 160)">
          <ellipse
            cx="160"
            cy="160"
            rx="182"
            ry="65"
            stroke="#2f695b"
            strokeWidth=".85"
            opacity=".52"
            pathLength="1"
            className="ms-stroke"
          />
          <circle cx="313" cy="195" r="8" fill="#ae4728" />
        </g>
        <path
          d="M262 43V19M250 31H274M31 203V189M24 196H38"
          stroke="#285548"
          strokeWidth="1.4"
          className="ms-spark"
        />
      </svg>
      <span className="ms-object">
        {image ||
          (illustration.landscape ? (
            <FieldGlyph sceneName={illustration.landscape} />
          ) : (
            <FieldIllustration illustration={illustration} />
          ))}
      </span>
    </span>
  )
}

// The stroke belongs to the point. Its profile follows the verbal break and
// the highlighted word, with no new claims or labels added to the map.
function Engraving({ shot }) {
  const {anchor,parts,turn,text} = shot
  const focus=anchor<0 ? 0.56 : (anchor+.5)/Math.max(1,parts.length)
  const crest=80+334*focus
  const question=/[?？]/u.test(text)
  const end=question?12:turn>0?59:38
  return (
    <svg viewBox="0 0 500 78" className="ms-etch" preserveAspectRatio="none" fill="none">
      {Array.from({length:9},(_,i)=>{
        const dy=i-4
        const start=43+dy*3.4
        const x=crest+dy*3
        return <path key={i} pathLength="1" style={{'--rank':i}}
          d={`M0 ${start} C${x*.56} ${start+23} ${x-63} ${38+dy*7} ${x} 34 S${x+55} ${13+dy*6} 500 ${end+dy*2}`}
          stroke="currentColor" strokeWidth={i===4?1.65:.84}/>
      })}
      <circle cx={crest} cy="34" r="3.3" fill="#a7422e"/>
    </svg>
  )
}

function Wave({ channel, quiet, compact = false }) {
  const pulse = useRef(null)
  useLayoutEffect(() => {
    if (!channel || quiet || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let timer
    const set = (v) => pulse.current?.style.setProperty('--audio', String(Math.min(1, Math.max(0, v))))
    const detach = channel.subscribe((event) => {
      if (event.clear || event.final) set(0)
      else if (Number.isFinite(event.level)) {
        set(event.level)
        clearTimeout(timer)
        timer = setTimeout(() => set(0), 190)
      }
    })
    return () => {
      detach()
      clearTimeout(timer)
    }
  }, [channel, quiet])
  return (
    <span className="ms-wave" ref={pulse}>
      {Array.from({ length: compact ? 7 : 43 }, (_, i) => (
        <i
          key={i}
          style={{
            '--n': i,
            '--rise': compact
              ? [0.35, 0.62, 0.9, 0.55, 1, 0.7, 0.35][i]
              : (1 + Math.cos((i - 21) / 7)) * (0.45 + Math.abs(Math.sin(i * 2.34) * 0.6)),
          }}
        />
      ))}
    </span>
  )
}

export function MotionHub({ title, channel, motion }) {
  return (
    <span className="ms-hub" aria-hidden="true">
      <Wave compact channel={channel} quiet={!motion} />
      <span>{title}</span>
    </span>
  )
}

export function MotionScore({ shot, channel, motion, image }) {
  if (!shot) return null
  const { node, opening, parts, featured, anchor, width } = shot

  if (opening)
    return (
      <span className="ms-score ms-opening" aria-hidden="true">
        <Wave channel={channel} quiet={!motion} />
        <span className="ms-name">
          {node.label && !/^(?:现场记录|现场试讲)$/u.test(node.label) ? node.label : '织语'}
        </span>
      </span>
    )
  if (shot.naming) {
    const { label, font, intro, lead } = shot.naming
    return (
      <span className="ms-score ms-naming" data-spot={node.id} data-origin={shot.parent.id}
        style={{ '--size': font + 'px' }} aria-hidden="true">
        <span className="ms-copy">
          {intro && <span className="ms-name-lead" style={{ fontSize: lead }}>{intro}</span>}
          <span className="ms-phrase">
            <span style={{ '--rank': 0 }}>
              {label}
              <svg className="ms-name-stroke" viewBox="0 0 240 12" preserveAspectRatio="none" aria-hidden="true">
                <path d="M3 7 Q88 0 184 4 L235 7 Q113 3 24 9 Z" fill="currentColor" />
                <path d="M27 10 Q82 4 168 6" stroke="currentColor" fill="none" />
              </svg>
            </span>
          </span>
        </span>
      </span>
    )
  }
  const art = fieldIllustrations([node.autoPhoto ? { ...node, image: undefined } : node]).get(node.id)
  const picture = node.autoPhoto && art ? null : image
  // Two independently spoken amounts. No total, relative size or arrow.
  const pair =
    !featured &&
    node.w >= 540 &&
    shot.amounts.length === 2 &&
    shot.amounts.every((s) => s.length <= 7) &&
    !picture
  const longest = Math.max(1, ...parts.map(word =>
    Array.from(word).reduce((n, c) => n + (/[\x00-\x7f]/u.test(c) ? .64 : 1), 0)))
  const artWidth = (node.w - 48) * .66 - 16
  const composed = !pair && (!!picture || (!!art && longest * 25 <= artWidth))
  const wide = node.w >= 540
  const font = pair
    ? width > 28
      ? 23
      : 26
    : featured
      ? width > 24
        ? 21
        : 24
      : composed
        ? width > 34
          ? 22
          : width > 25
            ? 24
            : width > 16
              ? 27
              : width > 10
                ? 31
                : 35
        : width > 32
          ? 26
          : width > 22
            ? 29
            : width > 14
              ? 33
              : width > 9
                ? 39
                : 44
  const available = composed ? artWidth : node.w - 76
  const bounded = Math.max(25, Math.min(wide ? font : 26, Math.floor(available / longest)))
  const amountFocus = (word, i) =>
    !featured &&
    !pair &&
    (shot.amounts.length > 1 ? shot.amounts.some((s) => word.startsWith(s)) : i === anchor)
  const contrast = shot.turn > 0 && wide && !composed && !featured && !pair
  const artFirst = composed && !featured && (node.index || 0) % 2 === 1
  return (
    <span
      className="ms-score"
      style={{ '--size': bounded + 'px' }}
      data-illustrated={composed || undefined}
      data-lyric={!composed && !featured && !pair && !contrast && width<=20 && wide || undefined}
      data-amount={!!featured || pair || undefined}
      data-pairing={pair || undefined}
      data-contrast={contrast || undefined}
      data-typeset={(!pair && !composed && !featured) || undefined}
      data-flip={artFirst || undefined}
      data-spot={node.id}
      data-origin={shot.parent.id}
      aria-hidden="true"
    >
      {!pair && !featured && !composed && <Engraving shot={shot} />}
      <span className="ms-copy">
        {pair && (
          <span className="ms-pair">
            {shot.amounts.map((amount, i) => (
              <Foil amount={amount} key={i} />
            ))}
          </span>
        )}
        {featured && <Foil amount={featured} />}
        <span className="ms-phrase" key={shot.text}>
          {parts.map((word, i) => (
            <React.Fragment key={i}>
              {contrast && i === shot.turn && <br />}
              <span
                style={{ '--rank': Math.min(i, 14) + (contrast && i >= shot.turn ? 6 : 0) }}
                data-setup={(contrast && i < shot.turn) || undefined}
                data-em={amountFocus(word, i) || undefined}
              >
                {word}
                {amountFocus(word, i) && (
                  <svg className="ms-underline" viewBox="0 0 100 10" preserveAspectRatio="none">
                    <path
                      d="M2 8Q42 -1 98 4"
                      className="ms-stroke"
                      pathLength="1"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="4"
                      strokeLinecap="round"
                    />
                  </svg>
                )}
              </span>
            </React.Fragment>
          ))}
        </span>
      </span>
      {composed && <Orrery image={picture} illustration={art} orientation={node.index} />}
    </span>
  )
}
