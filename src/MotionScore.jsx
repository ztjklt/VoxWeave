import { OpeningStroke } from './motion/OpeningStroke.jsx'
import { illustratedSize, inkPause, lineGroups } from './motion/wordJoins.js'
import { pairBreak } from './spokenPair.js'
import React, { useId, useLayoutEffect, useRef } from 'react'
import { FieldIllustration } from './FieldIllustration.jsx'
import { FieldGlyph } from './FieldGlyph.jsx'
import { fieldIllustrations } from './fieldIllustrations.js'
import './motionScore.css'
import { PenStamp } from './pen/PenStamp.jsx'
import { illustrationCue } from './pen/library.js'
import { spokenType } from './motion/spokenType.js'
import { SpokenType } from './SpokenType.jsx'
import { MeasurePair } from './MeasurePair.jsx'
import { wordPencil } from './pen/pencilMarks.js'
import './pen/pencilWord.css'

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
    const el = pulse.current
    if (!channel || quiet || !el) return
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    let timer, detach
    const set = v => el.style.setProperty('--audio', String(Math.min(1, Math.max(0, v))))
    function reset() {
      clearTimeout(timer)
      el.style.removeProperty('--audio')
    }
    function stop() {
      detach?.()
      detach = undefined
      reset()
    }
    function update() {
      stop()
      if (reduced.matches) return
      detach = channel.subscribe(event => {
        if (reduced.matches || event.clear || event.final) return reset()
        if (!Number.isFinite(event.level)) return
        clearTimeout(timer)
        set(event.level)
        timer = setTimeout(reset, 190)
      })
    }
    reduced.addEventListener('change', update)
    update()
    return () => {
      reduced.removeEventListener('change', update)
      stop()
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

export function MotionScore({ shot, channel, motion, image, simpleType, firstStroke }) {
  if (!shot) return null
  const { node, opening, parts, featured, anchor, width } = shot

  if (shot.measures) return <MeasurePair shot={shot} />
  if (opening)
    return (
      <span className="ms-score ms-opening" aria-hidden="true">
        {simpleType ? <OpeningStroke channel={firstStroke} /> :
          <Wave channel={channel} quiet={!motion} />}
        <span className="ms-name">
          {node.label && !/^(?:现场记录|现场试讲)$/u.test(node.label) ? node.label : '织语'}
        </span>
      </span>
    )
  if (shot.naming) {
    const { label, font, intro, lead, heard, dictated, phrase } = shot.naming
    return (
      <span className="ms-score ms-naming" data-spot={node.id} data-origin={shot.parent.id} data-dictated={dictated}
        style={{ '--size': font + 'px' }} aria-hidden="true">
        <span className="ms-copy">
          {heard && <span className="ms-name-origin">字形待核</span>}
          {intro && <span className="ms-name-lead" style={{ fontSize: lead }}>{intro}</span>}
          <span className="ms-phrase">
            <span className="ms-token" style={{ '--rank': 0 }}>
              {heard ? <>{phrase.slice(0, -label.length)}<span className="ms-bond">{label}</span></> : phrase || label}
              {!dictated && <svg className="ms-name-stroke" viewBox="0 0 240 12" preserveAspectRatio="none" aria-hidden="true">
                <path d="M3 7 Q88 0 184 4 L235 7 Q113 3 24 9 Z" fill="currentColor" />
                <path d="M27 10 Q82 4 168 6" stroke="currentColor" fill="none" />
              </svg>}
            </span>
          </span>
        </span>
      </span>
    )
  }
  const face = simpleType && !image && shot.text === node.label && spokenType({ ...node, performance: undefined })
  if (face) return <SpokenType shot={shot} face={face} />
  const stamp = simpleType && !image && !featured && !shot.amounts.length &&
    node.w >= 540 && node.h >= 215 && (!node.compact || node.penKey) && illustrationCue(node)
  const art = fieldIllustrations([node.autoPhoto ? { ...node, image: undefined } : node]).get(node.id)
  const picture = node.autoPhoto && art ? null : image
  // Two independently spoken amounts. No total, relative size or arrow.
  const pair =
    !featured &&
    node.w >= 540 &&
    shot.amounts.length === 2 &&
    shot.amounts.every((s) => s.length <= 7) &&
    !picture
  const widths = parts.map(word =>
    Array.from(word).reduce((n, c) => n + (/[\x00-\x7f]/u.test(c) ? .64 : 1), 0))
  const longest = Math.max(1, ...widths)
  const artWidth = stamp ? (node.w - 60) * .55 - 11 : (node.w - 48) * .66 - 16
  const composed = !pair && (!!picture || ((!!stamp || !!art) && longest * 25 <= artWidth))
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
  const size = stamp && composed ? (width > 25 ? 29 : width > 17 ? 33 : width > 11 ? 37 : 41) : font
  const fitted = Math.max(25, Math.min(wide ? size : 26, Math.floor(available / longest)))
  const preferred = stamp && composed && shot.turn < 0 && shot.text === node.label
    ? illustratedSize(parts, available, node.h, fitted) : fitted
  // A stop belongs on the line with the subject, outside its underline.
  const end = stamp && anchor >= 0 && /^[，,。!！？?、；;：:]+$/u.test(parts[anchor+1] || '')
    ? parts[anchor+1] : ''
  const amountFocus = (word, i) =>
    !featured &&
    !pair &&
    (shot.amounts.length > 1 ? shot.amounts.some((s) => word.startsWith(s)) : i === anchor)
  const contrast = shot.turn > 0 && wide && !composed && !featured && !pair
  // Regrouping a sentence can renumber the whole branch. Keep its literal
  // illustration on one side, without storing a previous sentence or view.
  const side = stamp ? Array.from(stamp.id).reduce((n,c) => n + c.codePointAt(0), 0) : node.index || 0
  const canPause = composed && stamp && !featured && !pair && shot.turn < 0 &&
    width <= 23 && shot.text === node.label && node.h >= 266
  const hinge = canPause ? pairBreak(parts,anchor,available/preferred) : undefined
  const pause = canPause && hinge == null ? inkPause(parts, available, preferred) : undefined
  const bounded = pause?.size ?? preferred
  const breakAt = hinge ?? pause?.at
  const artFirst = composed && !featured && side % 2 === 1
  const pencil = wordPencil({
    simpleType, amountCount: shot.amounts.length, featured,
    kind: node.paired || pair ? 'pair' : node.role === 'question' ? 'question'
      : composed ? 'art' : shot.turn > 0 ? 'turn' : 'idea',
    units: widths[anchor], room: available / bounded, word: parts[anchor],
  })
  const groups = lineGroups(parts, available / bounded, contrast ? shot.turn : -1, breakAt)
  function token(i) {
    if (end && i === anchor + 1) return null
    const word = parts[i]
    return (
      <span key={i} className="ms-token"
        style={{ '--rank': Math.min(i, 14) + (contrast && i >= shot.turn ? 6 : 0) }}
        data-setup={(contrast && i < shot.turn) || undefined}
        data-context={i < hinge || undefined}
        data-em={amountFocus(word, i) || undefined}
      >
        {word}{i === anchor && end && <span className="ms-after">{end}</span>}
        {amountFocus(word, i) && (
          <svg className="ms-underline" style={end && i===anchor ? {
            width:'calc(100% - ' + Array.from(end).reduce((n,c)=>n+(/^[ -~]$/.test(c) ? .38 : 1),0)+'em)'
          } : undefined} aria-hidden="true" data-pencil={pencil ? true : undefined}
            viewBox={pencil ? '0 0 100 12' : '0 0 100 10'} preserveAspectRatio="none">
            {pencil ? (
              <g className="ms-stroke" fill="currentColor" stroke="none">
                <path d={pencil.ink} />
                <path d={pencil.grain} opacity=".62" />
                {pencil.lift && <path d={pencil.lift} />}
              </g>
            ) : (
              <path d="M2 8Q42 -1 98 4" className="ms-stroke" pathLength="1"
                fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
            )}
          </svg>
        )}
      </span>
    )
  }
  return (
    <span
      className="ms-score"
      style={{ '--size': bounded + 'px' }}
      data-spoken-pair={hinge != null || undefined}
      data-illustrated={composed || undefined}
      data-pencil-word={pencil ? true : undefined}
      data-stamp={composed && stamp?.id || undefined}
      data-brief={simpleType && !composed && !featured && !pair && !contrast && wide && width <= 9 || undefined}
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
          {groups.map((ids) => (
            <React.Fragment key={ids[0]}>
              {((contrast && ids[0] === shot.turn) || ids[0] === breakAt) && <br />}
              {ids.length === 1 ? token(ids[0]) : <span className="ms-bond">{ids.map(token)}</span>}
            </React.Fragment>
          ))}
        </span>
      </span>
      {composed && (stamp ? <PenStamp id={stamp.id} pose={stamp.pose} landed={stamp.landed}/> : <Orrery image={picture} illustration={art} orientation={node.index} />)}
    </span>
  )
}
