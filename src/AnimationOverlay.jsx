import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Pause, PinOff, Play, RotateCcw, X } from 'lucide-react'
import {
  assetCaption,
  frameAt,
  motionLabels,
  sceneLabels,
} from './animationView.js'
import { systemFor } from './visualSystem.js'
import { portraits } from './inkArt.js'
import { fitDock, mapOccupiedRects, shouldShiftDock } from './animationDock.js'
import './AnimationOverlay.css'

function darkTheme(theme) {
  if (theme === 'flare' || theme === 'blue' || theme === 'night') return true
  const spec = systemFor(theme)
  if (!spec) return false
  const hex = spec.colors.page
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.35
}

// Minimalist black-line art is never redrawn: theme and style only recolor the
// existing strokes via a screen blend over a theme wash, preserving every line.
function LineartImage({ asset, className = '' }) {
  if (!asset?.src) return null
  return (
    <span
      className={'lineart-tint ' + className}
      data-lineart-id={asset.id || ''}
      data-lineart-role={asset.role || ''}
    >
      {/* The stock explainer loop cuts off the head at several points.
          Use the app's complete ink portrait with the same pointing cue. */}
      <img src={asset.id === 'explain' ? portraits.explain[1] : asset.src} alt={asset.caption || ''} />
    </span>
  )
}

// Programmatic concept diagrams. Every label comes from the finalized
// sentence's own subjects; the template is chosen by server/animation.js.
function ConceptDiagram({ asset, animation, cue, ghost = false }) {
  const cls = ghost ? 'motion-chart-ghost' : 'motion-chart'
  const diagram = asset?.diagram || 'concept'
  const label = asset?.label || animation?.subjects?.[0] || ''
  const nodes = (animation?.subjects || []).filter(Boolean).slice(0, 4)
  const verb = cue?.verb || ''
  const kind = cue?.kind || ''
  const head = verb ? (
    <text x="130" y="16" textAnchor="middle" className={'motion-verb cue-' + kind} fill="var(--vs-primary)">
      {verb}
    </text>
  ) : null
  const text = (i, x, y) =>
    nodes[i] ? (
      <text x={x} y={y} textAnchor="middle" className="motion-chip" fill="var(--vs-ink)">
        {String(nodes[i]).slice(0, 4)}
      </text>
    ) : null

  if (diagram === 'tree') {
    return (
      <svg className={cls} viewBox="0 0 260 130" role="img" aria-label="层级概念动效">
        {head}
        <path className="diagram-link" d="M130 55 L56 98 M130 55 L130 98 M130 55 L204 98" stroke="var(--vs-secondary)" strokeWidth="2" fill="none" />
        <circle className="motion-node" cx="130" cy="40" r="15" fill="var(--vs-card)" stroke="var(--vs-primary)" strokeWidth="2" />
        {text(0, 130, 44)}
        {[56, 130, 204].map((x, i) => (
          <g key={x}>
            <circle className="motion-node" style={{ animationDelay: i * 160 + 'ms' }} cx={x} cy="98" r="15" fill="var(--vs-card)" stroke="var(--vs-primary)" strokeWidth="2" />
            {text(i + 1, x, 102)}
          </g>
        ))}
      </svg>
    )
  }
  if (diagram === 'cycle') {
    return (
      <svg className={cls} viewBox="0 0 260 130" role="img" aria-label="循环概念动效">
        {head}
        <circle cx="130" cy="72" r="42" fill="none" stroke="var(--vs-secondary)" strokeWidth="2" strokeDasharray="6 5" className="diagram-ring" />
        <path d="M168 52 L174 44 L162 44 M92 92 L86 100 L98 100" stroke="var(--vs-primary)" strokeWidth="2" fill="none" strokeLinecap="round" />
        {[
          [130, 36],
          [196, 72],
          [130, 108],
          [64, 72],
        ].map(([x, y], i) => (
          <g key={i}>
            <circle className="motion-node" style={{ animationDelay: i * 180 + 'ms' }} cx={x} cy={y} r="13" fill="var(--vs-card)" stroke="var(--vs-primary)" strokeWidth="2" />
            {text(i, x, y + 4)}
          </g>
        ))}
      </svg>
    )
  }
  if (diagram === 'funnel') {
    return (
      <svg className={cls} viewBox="0 0 260 130" role="img" aria-label="筛选概念动效">
        {head}
        <path className="diagram-link" d="M40 30 H220 L196 56 H64 Z M64 60 H196 L172 86 H88 Z M88 90 H172 L152 116 H108 Z" fill="var(--vs-card)" stroke="var(--vs-primary)" strokeWidth="2" />
        {text(0, 130, 47)}
        {text(1, 130, 77)}
        {text(2, 130, 107)}
      </svg>
    )
  }
  if (diagram === 'pyramid') {
    return (
      <svg className={cls} viewBox="0 0 260 130" role="img" aria-label="分层概念动效">
        {head}
        <path className="diagram-link" d="M130 28 L156 54 H104 Z M100 58 H160 L182 84 H78 Z M74 88 H186 L210 116 H50 Z" fill="var(--vs-card)" stroke="var(--vs-primary)" strokeWidth="2" />
        {text(0, 130, 48)}
        {text(1, 130, 76)}
        {text(2, 130, 108)}
      </svg>
    )
  }
  if (diagram === 'matrix') {
    return (
      <svg className={cls} viewBox="0 0 260 130" role="img" aria-label="矩阵概念动效">
        {head}
        <path className="diagram-link" d="M28 68 H232 M130 24 V120" stroke="var(--vs-secondary)" strokeWidth="2" fill="none" />
        <rect x="34" y="28" width="90" height="36" rx="8" fill="var(--vs-card)" stroke="var(--vs-primary)" strokeWidth="1.5" opacity="0.85" />
        <rect x="136" y="28" width="90" height="36" rx="8" fill="var(--vs-card)" stroke="var(--vs-accent)" strokeWidth="1.5" opacity="0.85" />
        <rect x="34" y="74" width="90" height="36" rx="8" fill="var(--vs-card)" stroke="var(--vs-accent)" strokeWidth="1.5" opacity="0.85" />
        <rect x="136" y="74" width="90" height="36" rx="8" fill="var(--vs-card)" stroke="var(--vs-primary)" strokeWidth="1.5" opacity="0.85" />
        {text(0, 79, 50)}
        {text(1, 181, 50)}
        {text(2, 79, 96)}
        {text(3, 181, 96)}
      </svg>
    )
  }
  if (diagram === 'timeline') {
    return (
      <svg className={cls} viewBox="0 0 260 130" role="img" aria-label="时间轴概念动效">
        {head}
        <path className="diagram-link" d="M28 68 H232 M222 62 L232 68 L222 74" stroke="var(--vs-secondary)" strokeWidth="2" fill="none" strokeLinecap="round" />
        {[48, 104, 160, 216].map((x, i) => (
          <g key={x}>
            <circle className="motion-node" style={{ animationDelay: i * 160 + 'ms' }} cx={x} cy="68" r="12" fill="var(--vs-card)" stroke="var(--vs-primary)" strokeWidth="2" />
            {text(i, x, 100)}
          </g>
        ))}
      </svg>
    )
  }
  if (diagram === 'causal') {
    return (
      <svg className={cls} viewBox="0 0 260 130" role="img" aria-label="因果概念动效">
        {head}
        <path className="diagram-link" d="M60 68 H112 M106 62 L114 68 L106 74 M148 68 H198 M192 62 L200 68 L192 74 M130 53 V41 M130 83 V95" stroke="var(--vs-secondary)" strokeWidth="2" fill="none" strokeLinecap="round" />
        <circle cx="130" cy="32" r="9" fill="var(--vs-accent)" opacity="0.8" />
        <circle cx="130" cy="104" r="9" fill="var(--vs-primary)" opacity="0.8" />
        {[
          [42, 68],
          [130, 68],
          [218, 68],
        ].map(([x, y], i) => (
          <g key={i}>
            <circle className="motion-node" style={{ animationDelay: i * 160 + 'ms' }} cx={x} cy={y} r="15" fill="var(--vs-card)" stroke="var(--vs-primary)" strokeWidth="2" />
            {text(i, x, y + 4)}
          </g>
        ))}
        {text(3, 130, 36)}
      </svg>
    )
  }
  if (diagram === 'venn') {
    return (
      <svg className={cls} viewBox="0 0 260 130" role="img" aria-label="交集概念动效">
        {head}
        <circle className="motion-node" cx="100" cy="72" r="36" fill="var(--vs-card)" stroke="var(--vs-primary)" strokeWidth="2" opacity="0.82" />
        <circle className="motion-node" style={{ animationDelay: '220ms' }} cx="160" cy="72" r="36" fill="var(--vs-card)" stroke="var(--vs-secondary)" strokeWidth="2" opacity="0.82" />
        {text(0, 80, 76)}
        {text(1, 180, 76)}
        {text(2, 130, 76)}
      </svg>
    )
  }
  return (
    <svg className={cls} viewBox="0 0 260 130" role="img" aria-label="概念动效">
      {head}
      <path className="diagram-link" d="M130 75 L58 46 M130 75 L202 46 M130 75 L130 112" stroke="var(--vs-secondary)" strokeWidth="2" fill="none" />
      <circle className="motion-node" cx="130" cy="75" r="22" fill="var(--vs-card)" stroke="var(--vs-primary)" strokeWidth="2" />
      <circle cx="58" cy="46" r="7" fill="var(--vs-primary)" />
      <circle cx="202" cy="46" r="7" fill="var(--vs-accent)" />
      <circle cx="130" cy="112" r="7" fill="var(--vs-secondary)" />
      <text x="130" y="80" textAnchor="middle" className="motion-chip" fill="var(--vs-ink)">
        {String(label).slice(0, 4)}
      </text>
    </svg>
  )
}

function ChartView({ asset, animation, cue, comparison, ghost = false }) {
  const cls = ghost ? 'motion-chart-ghost' : 'motion-chart'
  const type = asset?.type || 'concept'
  const label = asset?.label || animation?.subjects?.[0] || ''
  const values = Array.isArray(asset?.values) ? asset.values.slice(0, 4) : []
  const subjects = (animation?.subjects || []).slice(0, 3)
  const rise = asset?.motion === 'rise'
  const fall = asset?.motion === 'fall'
  const verb = cue?.verb || ''
  const kind = cue?.kind || ''

  // A real two-sided comparison gets its own staged view, not just two numbers.
  if (comparison?.left && comparison?.right) {
    const a = Number(String(comparison.left.value).replace('%', ''))
    const b = Number(String(comparison.right.value).replace('%', ''))
    const max = Math.max(Math.abs(a), Math.abs(b), 1)
    const widthOf = (v) => (Number.isFinite(v) ? Math.max(12, Math.round((Math.abs(v) / max) * 76)) : 46)
    return (
      <svg className={cls} viewBox="0 0 260 130" role="img" aria-label="对比动效">
        {verb && (
          <text x="130" y="20" textAnchor="middle" className={'motion-verb cue-' + kind} fill="var(--vs-primary)">
            {verb}
          </text>
        )}
        <g className="compare-side compare-left">
          <text x="64" y="42" textAnchor="middle" className="motion-chip" fill="var(--vs-ink)">
            {comparison.left.label}
          </text>
          <rect x="22" y="50" width="84" height="8" rx="4" fill="var(--vs-secondary)" opacity="0.22" />
          <rect
            className="compare-bar"
            x="22"
            y="50"
            width={widthOf(a)}
            height="8"
            rx="4"
            fill="var(--vs-primary)"
          />
          <text x="64" y="82" textAnchor="middle" className="motion-number" fill="var(--vs-ink)">
            {comparison.left.value}
          </text>
        </g>
        <text x="130" y="78" textAnchor="middle" className="motion-note" fill="var(--vs-ink)">
          ↔
        </text>
        <g className="compare-side compare-right">
          <text x="196" y="42" textAnchor="middle" className="motion-chip" fill="var(--vs-ink)">
            {comparison.right.label}
          </text>
          <rect x="154" y="50" width="84" height="8" rx="4" fill="var(--vs-secondary)" opacity="0.22" />
          <rect
            className="compare-bar compare-bar-right"
            x="154"
            y="50"
            width={widthOf(b)}
            height="8"
            rx="4"
            fill="var(--vs-secondary)"
          />
          <text x="196" y="82" textAnchor="middle" className="motion-number" fill="var(--vs-ink)">
            {comparison.right.value}
          </text>
        </g>
        <text x="130" y="116" textAnchor="middle" className="motion-note" fill="var(--vs-ink)">
          {motionLabels[animation?.motion] || '对照'}
        </text>
      </svg>
    )
  }

  if (type === 'trend') {
    const endY = rise ? 30 : fall ? 100 : 64
    return (
      <svg className={cls} viewBox="0 0 260 130" role="img" aria-label="趋势动效">
        {verb && (
          <text x="130" y="26" textAnchor="middle" className={'motion-verb cue-' + kind} fill="var(--vs-primary)">
            {verb}
          </text>
        )}
        <path
          className="motion-line"
          d={`M24 98 L86 ${rise ? 80 : fall ? 64 : 74} L154 ${rise ? 60 : fall ? 80 : 70} L226 ${endY}`}
          fill="none"
          stroke="var(--vs-primary)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          className="motion-arrow"
          d={
            rise
              ? 'M214 40 L226 30 L224 46'
              : fall
                ? 'M214 90 L226 100 L224 84'
                : 'M212 56 L226 64 L212 72'
          }
          fill="none"
          stroke="var(--vs-primary)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {kind === 'record' && (
          <g className="record-spark">
            <path d="M226 16 L229 23 L236 26 L229 29 L226 36 L223 29 L216 26 L223 23 Z" fill="var(--vs-accent)" />
          </g>
        )}
        <text x="130" y="70" textAnchor="middle" className="motion-number" fill="var(--vs-ink)">
          {label}
        </text>
        <text x="130" y="120" textAnchor="middle" className="motion-note" fill="var(--vs-ink)">
          {values.slice(0, 3).join(' · ') || motionLabels[asset?.motion || animation?.motion] || ''}
        </text>
      </svg>
    )
  }
  if (type === 'metric') {
    return (
      <svg className={cls} viewBox="0 0 260 130" role="img" aria-label="数据动效">
        {verb && (
          <text x="130" y="22" textAnchor="middle" className={'motion-verb cue-' + kind} fill="var(--vs-primary)">
            {verb}
          </text>
        )}
        <circle className="motion-ring" cx="130" cy="68" r="38" fill="none" stroke="var(--vs-secondary)" strokeWidth="2" />
        <circle cx="130" cy="68" r="28" fill="var(--vs-card)" stroke="var(--vs-primary)" strokeWidth="2" />
        <text x="130" y="74" textAnchor="middle" className="motion-number" fill="var(--vs-ink)">
          {label}
        </text>
        {values.length > 1 && (
          <text x="130" y="120" textAnchor="middle" className="motion-note" fill="var(--vs-ink)">
            {values.slice(0, 3).join(' · ')}
          </text>
        )}
      </svg>
    )
  }
  if (type === 'flow') {
    const nodes = subjects.length ? subjects : [label].filter(Boolean)
    return (
      <svg className={cls} viewBox="0 0 260 130" role="img" aria-label="流程动效">
        {verb && (
          <text x="130" y="22" textAnchor="middle" className={'motion-verb cue-' + kind} fill="var(--vs-primary)">
            {verb}
          </text>
        )}
        {[0, 1, 2].map((i) => (
          <g key={i}>
            <circle
              className="motion-node"
              style={{ animationDelay: i * 180 + 'ms' }}
              cx={48 + i * 82}
              cy="68"
              r="21"
              fill="var(--vs-card)"
              stroke="var(--vs-primary)"
              strokeWidth="2"
            />
            {i < 2 && (
              <path
                d={`M${74 + i * 82} 68 L${102 + i * 82} 68 M${96 + i * 82} 62 L${102 + i * 82} 68 L${96 + i * 82} 74`}
                fill="none"
                stroke="var(--vs-secondary)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {nodes[i] && (
              <text x={48 + i * 82} y="73" textAnchor="middle" className="motion-chip" fill="var(--vs-ink)">
                {String(nodes[i]).slice(0, 4)}
              </text>
            )}
          </g>
        ))}
        <text x="130" y="120" textAnchor="middle" className="motion-note" fill="var(--vs-ink)">
          {motionLabels[animation?.motion] || ''}
        </text>
      </svg>
    )
  }
  return <ConceptDiagram asset={asset} animation={animation} cue={cue} ghost={ghost} />
}

// Waiting scene: plays one complete loop of each idle clip in order, then starts
// the next, so a long pause is a short sequence instead of one frozen loop.
function WaitingView({ motif, idle, idlePlaylist, eventId }) {
  const clips = Array.isArray(idlePlaylist) && idlePlaylist.length
    ? idlePlaylist
    : idle
      ? [idle]
      : []
  const [index, setIndex] = useState(0)

  useEffect(() => {
    setIndex(0)
    if (clips.length < 2) return
    // Advance from the frame actually displayed. A delayed browser timer
    // must neither skip a character nor freeze forever after one cycle.
    let timer
    const advance = (i) => {
      timer = setTimeout(() => {
        const next = (i + 1) % clips.length
        setIndex(next)
        advance(next)
      }, clips[i].durationMs || 2500)
    }
    advance(0)
    return () => clearTimeout(timer)
  }, [eventId, idlePlaylist, idle])

  const clip = clips[index % Math.max(1, clips.length)]
  return (
    <div className="animation-wait" aria-label="等待下一句" data-idle-id={clip?.id || ''}>
      <svg viewBox="0 0 260 130" className="wait-svg" aria-hidden="true">
        <circle className="wait-ripple wait-ripple-a" cx="130" cy="65" r="26" fill="none" stroke="var(--vs-secondary)" strokeWidth="1.5" />
        <circle className="wait-ripple wait-ripple-b" cx="130" cy="65" r="26" fill="none" stroke="var(--vs-primary)" strokeWidth="1.5" />
        <circle className="wait-core" cx="130" cy="65" r="9" fill="var(--vs-primary)" />
        <path
          className="wait-brush"
          d="M60 96 Q95 84 130 96 T200 96"
          fill="none"
          stroke="var(--vs-secondary)"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
      {clip && (
        <LineartImage
          key={eventId + '-' + clip.id + '-' + index}
          asset={clip}
          className="wait-character"
        />
      )}
      <span className="wait-label">静听中 · 等待下一句{motif ? '（承接「' + String(motif).slice(0, 6) + '」）' : ''}</span>
      {clips.length > 1 && (
        <span className="wait-dots" aria-hidden="true">
          {clips.map((item, i) => (
            <i key={item.id + '-' + i} className={i === index ? 'is-on' : ''} />
          ))}
        </span>
      )}
    </div>
  )
}

// Map black-line/white-paper art onto the current theme ink with a transparent
// background: feColorMatrix supplies a constant ink RGB and alpha = 1 - luminance,
// so the original strokes and antialiasing stay untouched while the generated
// animation underneath remains fully visible.
function pointerInkMatrix(theme) {
  const spec = systemFor(theme)
  const parse = (hex) =>
    [1, 3, 5].map((i) => parseInt(String(hex || '#1d6652').slice(i, i + 2), 16) / 255)
  const blend = (a, b, weight) => a.map((v, i) => v * weight + b[i] * (1 - weight))
  const primary = parse(spec?.colors?.primary)
  const ink = darkTheme(theme)
    ? blend(parse(spec?.colors?.ink), primary, 0.7)
    : blend(primary, parse(spec?.colors?.ink), 0.62)
  const [r, g, b] = ink.map((v) => Number(v.toFixed(4)))
  // Alpha = (1 - luminance) * sourceAlpha, so transparent areas stay transparent.
  return `0 0 0 0 ${r}  0 0 0 0 ${g}  0 0 0 0 ${b}  -0.2126 -0.7152 -0.0722 1 0`
}

// Foreground Soyjak frame: the right-hand figure points into the middle gap,
// where the emphasized word/value from the current sentence is highlighted.
function PointerLayer({ pointer, theme }) {
  if (!pointer?.src) return null
  const focus = pointer.focus
  return (
    <div className="pointer-layer" aria-label="重点指向">
      <svg className="pointer-filter-defs" aria-hidden="true">
        <defs>
          <filter id="lineart-pointer-ink" colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values={pointerInkMatrix(theme)} />
          </filter>
        </defs>
      </svg>
      <img
        className="pointer-figure"
        src={pointer.src}
        alt=""
        style={{ filter: 'url(#lineart-pointer-ink)' }}
      />
      {focus?.verb || focus?.value ? (
        <div className="pointer-focus">
          {focus.verb && <span className="pointer-focus-verb">{focus.verb}</span>}
          {focus.value && <span className="pointer-focus-value">{focus.value}</span>}
        </div>
      ) : null}
    </div>
  )
}

// Comparison backdrop: the curated 新宿决战 line-art fills the stage, recolored
// by the same theme ink matrix. Small boxed names sit above the corresponding
// figure's head (standoff: lower-left = 一方, upper-right = 另一方), and the
// literal advantage/flaw/verdict note sits in that shot's designated blank area.
function DuelLayer({ duel, theme }) {
  const backdrop = duel?.backdrop
  if (!backdrop?.src) return null
  const noteBox = backdrop.note || { left: 28, top: 82, width: 44 }
  const primary = duel.primary || duel.names?.[0] || ''
  const otherLabel = (duel.others || duel.names?.slice(1) || []).filter(Boolean).join('、')
  const labels = backdrop.heads
    ? [
        { key: 'primary', text: primary, pos: backdrop.heads.primary },
        { key: 'other', text: otherLabel, pos: backdrop.heads.other },
      ].filter((item) => item.text && item.pos)
    : backdrop.head
      ? [
          {
            key: duel.side === 'other' ? 'other' : 'primary',
            text: duel.side === 'other' ? otherLabel : primary,
            pos: backdrop.head,
          },
        ].filter((item) => item.text)
      : []
  return (
    <div
      className="duel-layer"
      aria-label="两方对比底片"
      data-duel-kind={duel.kind || 'standoff'}
      data-duel-side={duel.side || ''}
      data-duel-backdrop={backdrop.id || ''}
    >
      <svg className="pointer-filter-defs" aria-hidden="true">
        <defs>
          <filter id="lineart-duel-ink" colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values={pointerInkMatrix(theme)} />
          </filter>
        </defs>
      </svg>
      <div className="duel-backdrop">
        <img
          src={backdrop.src}
          alt={backdrop.caption || ''}
          style={{ filter: 'url(#lineart-duel-ink)' }}
        />
      </div>
      {labels.map(({ key, text, pos }) => (
        <span
          key={key}
          className={'duel-name duel-name-' + key}
          data-side={key}
          style={{ left: pos.x + '%', top: pos.y + '%' }}
        >
          {text}
        </span>
      ))}
      {duel.note && (
        <div
          className={'duel-note duel-note-' + (duel.kind || 'standoff')}
          style={{
            left: noteBox.left + '%',
            top: noteBox.top + '%',
            width: noteBox.width + '%',
          }}
        >
          {duel.note}
        </div>
      )}
    </div>
  )
}

// A small line-art companion fills the blank area beside a chart. When the
// explainer appears, an arrow leaves its blackboard and points at the data.
function Companion({ companion }) {
  if (!companion?.src) return null
  const blackboard = companion.pointer === 'blackboard'
  return (
    <>
      {blackboard && (
        <svg className="blackboard-arrow" viewBox="0 0 276 190" aria-hidden="true">
          <path className="blackboard-arrow-line" d="M 90 156 Q 126 146 164 92" />
          <path className="blackboard-arrow-head" d="M 151 92 L 164 92 L 164 105" />
        </svg>
      )}
      <div
        className={
          'animation-companion ' +
          (blackboard ? 'companion-explain' : companion.peak ? 'companion-peak' : 'companion-corner')
        }
      >
        <LineartImage asset={companion} />
      </div>
    </>
  )
}

function renderAsset(asset, animation, elapsed, ghost = false) {
  if (!asset) return null
  if (asset.kind === 'chart')
    return (
      <ChartView
        asset={asset}
        animation={animation}
        cue={animation?.cue}
        comparison={animation?.comparison}
        ghost={ghost}
      />
    )
  if (asset.lineart || animation?.lineart)
    return <LineartImage asset={animation?.lineart || asset} className="asset-figure" />
  if (asset.kind === 'frames' || asset.kind === 'sprite' || asset.kind === 'vector') {
    const src = asset.kind === 'frames' ? frameAt(asset, elapsed) : asset.src
    return (
      <span className="asset-figure">
        <img src={src} alt={assetCaption(asset)} />
      </span>
    )
  }
  return null
}

// While the mind map grows, its nodes move across the screen. Re-measure the
// occupied rectangles periodically and slide the card to the emptiest dock so
// it never covers a label, then settle wherever blank paper remains.
function useBlankDock(active, cardRef, beat, phase) {
  const [dock, setDock] = useState(null)
  useLayoutEffect(() => {
    if (!active) {
      setDock(null)
      return
    }
    let alive = true
    let scheduled = 0
    const measure = () => {
      if (!alive || typeof window === 'undefined') return
      const rect = cardRef.current?.getBoundingClientRect?.()
      const card =
        rect && rect.width > 0
          ? { width: rect.width, height: rect.height }
          : { width: 300, height: 270 }
      const next = fitDock({
        rects: mapOccupiedRects(),
        viewport: { width: window.innerWidth, height: window.innerHeight },
        card,
      })
      setDock((prev) => (shouldShiftDock(prev, next) ? next : prev))
    }
    measure()
    // Replay controls, captions and chapter strips change the measured
    // height without necessarily changing the current beat.
    const size = new ResizeObserver(measure)
    if (cardRef.current) size.observe(cardRef.current)
    const timer = setInterval(measure, 400)
    window.addEventListener('resize', measure)
    // The final map layout often arrives as a batch of DOM/style updates after
    // speech stops; react to those immediately instead of waiting for a poll.
    const observer =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => {
            if (scheduled) return
            scheduled = setTimeout(() => {
              scheduled = 0
              measure()
            }, 120)
          })
        : null
    const layer = document.querySelector('.field-layer, .board') || document.body
    observer?.observe(layer, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'transform'],
    })
    return () => {
      alive = false
      clearInterval(timer)
      clearTimeout(scheduled)
      observer?.disconnect()
      size.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [active, cardRef, beat, phase])
  return dock
}

function chapterLabel(beat, index) {
  const raw = String(beat?.text || '').replace(/\s+/g, ' ').trim()
  if (raw) return raw.length > 11 ? raw.slice(0, 11) + '…' : raw
  return sceneLabels[beat?.animation?.scene] || '第 ' + (index + 1) + ' 幕'
}

// The recorded run stays visible as one piece: a compact chapter strip while
// playing, and an opening -> middle -> ending overview once it finishes.
function ReplayChapters({ list, index, done, onSeek, variant = 'strip' }) {
  if (!list?.length) return null
  if (variant === 'summary') {
    const picks = [{ i: 0, role: list.length === 1 ? '全片' : '开头', beat: list[0] }]
    if (list.length > 2) {
      const mid = 1 + Math.floor((list.length - 2) / 2)
      picks.push({ i: mid, role: '中间', beat: list[mid] })
      picks.push({ i: list.length - 1, role: '结尾', beat: list[list.length - 1] })
    } else if (list.length === 2) {
      picks.push({ i: 1, role: '结尾', beat: list[1] })
    }
    return (
      <div className="animation-overview" data-variant="summary">
        <div className="animation-overview-title">
          <span>全片收束 · 开头 → 中间 → 结尾</span>
          <span>{list.length} 幕</span>
        </div>
        <div className="animation-overview-track">
          {picks.map(({ i, role, beat }, k) => (
            <React.Fragment key={i}>
              {k > 0 && <span className="animation-overview-link" aria-hidden="true">→</span>}
              <button
                type="button"
                className="animation-overview-node"
                onClick={() => onSeek?.(i)}
                title={beat?.text || ''}
              >
                <span className="animation-overview-role">{role} · 第 {i + 1} 幕</span>
                <span className="animation-overview-text">{chapterLabel(beat, i)}</span>
              </button>
            </React.Fragment>
          ))}
        </div>
        <p className="animation-overview-hint">点击任一幕回看那一段</p>
      </div>
    )
  }
  return (
    <div className="animation-chapters" data-variant="strip" aria-label="全片幕次">
      {list.map((beat, i) => (
        <button
          key={beat?.id || i}
          type="button"
          className={'animation-chapter' + (i === index && !done ? ' is-current' : '')}
          onClick={() => onSeek?.(i)}
          title={beat?.text || ''}
        >
          <i>{i + 1}</i>
          <span>{chapterLabel(beat, i)}</span>
        </button>
      ))}
    </div>
  )
}

// Persistent stage: first beat creates the animation, every following beat
// evolves it with a smooth transition and an accumulated imagery strip.
export function AnimationOverlay({ event, onClose, theme, replay, saved = 0 }) {
  const [current, setCurrent] = useState(null)
  const [outgoing, setOutgoing] = useState(null)
  const [elapsed, setElapsed] = useState(0)
  const [manualPos, setManualPos] = useState(null)
  const [dragging, setDragging] = useState(false)
  const [tick, setTick] = useState(0)
  const currentRef = useRef(null)
  const cardRef = useRef(null)
  const dragRef = useRef(null)
  // A pinned position is user-owned: automatic docking stays out of the way
  // until the user explicitly releases it (button or double-click on the head).
  const dock = useBlankDock(
    !manualPos && !!(event?.animation || replay?.list?.length),
    cardRef,
    event?.animation?.beat,
    event?.animation?.phase + ':' + (replay?.index ?? ''),
  )

  useEffect(() => {
    if (!event?.animation) setManualPos(null)
  }, [event?.id])

  const onHeadPointerDown = (e) => {
    if (e.target.closest('button')) return
    const rect = cardRef.current?.getBoundingClientRect?.()
    if (!rect) return
    e.preventDefault()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originLeft: rect.left,
      originTop: rect.top,
    }
    setDragging(true)
  }
  const onHeadPointerMove = (e) => {
    const d = dragRef.current
    if (!d || typeof window === 'undefined') return
    const card = cardRef.current
    const size = card?.getBoundingClientRect?.()
    const w = size?.width || 300
    const h = size?.height || 270
    const left = Math.max(12, Math.min(window.innerWidth - w - 12, d.originLeft + e.clientX - d.startX))
    const top = Math.max(56, Math.min(window.innerHeight - h - 88, d.originTop + e.clientY - d.startY))
    setManualPos({ left, top })
  }
  const onHeadPointerUp = () => {
    if (!dragRef.current) return
    dragRef.current = null
    setDragging(false)
  }

  useEffect(() => {
    if (!replay?.playing || replay.done) return
    const timer = setInterval(() => setTick(Date.now()), 100)
    return () => clearInterval(timer)
  }, [replay?.playing, replay?.done, replay?.index])

  useEffect(() => {
    const anim = event?.animation
    if (!anim) {
      currentRef.current = null
      setCurrent(null)
      setOutgoing(null)
      return
    }
    if (anim.phase === 'waiting') return
    const old = currentRef.current
    if (old && old.id !== event.id && anim.transition === 'data-to-reaction') {
      setOutgoing(old)
      const t = setTimeout(() => setOutgoing(null), 900)
      currentRef.current = event
      setCurrent(event)
      return () => clearTimeout(t)
    }
    setOutgoing(null)
    currentRef.current = event
    setCurrent(event)
  }, [event])

  useEffect(() => {
    if (!current?.animation?.asset) return
    setElapsed(0)
    const began = Date.now()
    const timer = setInterval(() => setElapsed(Date.now() - began), 60)
    return () => clearInterval(timer)
  }, [current?.id, current?.at, current?.animation?.asset])

  const live = event?.animation
  if (!live) return null
  const waiting = live.phase === 'waiting'
  const animation = waiting ? current?.animation : live
  if (!waiting && !animation?.asset && !animation?.duel) return null
  const motion = `anim-${animation?.motion || 'connect'}`
  const phase = live.phase || 'birth'
  const beat = live.beat || 1
  const transition = live.transition || 'emerge'
  const thread = live.thread || animation?.thread || {}
  const cast = Array.isArray(thread.cast) ? thread.cast : []
  const head = replay?.list?.length
    ? replay.done
      ? '全片动画 · 已播完'
      : replay.playing
        ? '动画回放'
        : '动画回放 · 已暂停'
    : phase === 'waiting'
      ? '等待下一句'
      : phase === 'birth'
        ? '动画生成 · 第 1 幕'
        : sceneLabels[animation?.scene] || '动画演绎'

  const total = replay?.list?.length || 0
  const fraction = total
    ? replay.done
      ? 1
      : replay.playing
        ? Math.max(0, Math.min(1, (tick - (replay.at || tick)) / (replay.beatMs || 3300)))
        : 0
    : 0
  const progressValue = total ? Math.min(total, replay.index + fraction) : 0
  const pos = manualPos || dock
  return (
    <div
      ref={cardRef}
      className={
        'animation-overlay' +
        (dragging ? ' is-dragging' : '') +
        (manualPos ? ' is-pinned' : '')
      }
      role="status"
      aria-live="polite"
      data-phase={phase}
      data-scene={animation?.scene || 'waiting'}
      data-transition={transition}
      data-dock={manualPos ? 'pinned' : dock?.name || 'bottom-left'}
      data-emphasis={animation?.emphasis || 'normal'}
      data-lineart-dark={darkTheme(theme) ? '' : undefined}
      data-pointer={!waiting && !animation.duel && animation.pointer ? '1' : undefined}
      data-duel={!waiting && animation.duel ? '1' : undefined}
      data-summary={replay?.done && total ? '1' : undefined}
      style={pos ? { left: pos.left + 'px', top: pos.top + 'px', bottom: 'auto' } : undefined}
    >
      <div
        className="animation-head"
        data-drag-handle="1"
        onPointerDown={onHeadPointerDown}
        onPointerMove={onHeadPointerMove}
        onPointerUp={onHeadPointerUp}
        onPointerCancel={onHeadPointerUp}
        onDoubleClick={() => setManualPos(null)}
        title={manualPos ? '拖动移动，双击恢复自动避让' : '按住此处可手动移动动画'}
      >
        <span>
          {head}
          {replay?.done && total
            ? ' · 共 ' + total + ' 幕'
            : !replay?.list?.length && saved > 0
              ? ' · 已保存 ' + saved + ' 段'
              : beat > 1 && phase !== 'waiting'
                ? ' · 第 ' + beat + ' 幕'
                : ''}
        </span>
        <span className="animation-head-actions">
          {manualPos && (
            <button
              type="button"
              className="tool"
              aria-label="恢复自动避让"
              title="恢复自动避让"
              onClick={() => setManualPos(null)}
            >
              <PinOff size={13} />
            </button>
          )}
          <button type="button" className="tool" aria-label="关闭动效" onClick={() => onClose?.()}>
            <X size={14} />
          </button>
        </span>
      </div>
      {total > 0 && (
        <div className="animation-replay" data-playing={replay.playing ? '1' : undefined}>
          <button
            type="button"
            className="tool"
            aria-label={replay.done ? '重播动画' : replay.playing ? '暂停动画' : '继续播放动画'}
            onClick={() => replay.toggle?.()}
          >
            {replay.done ? <RotateCcw size={12} /> : replay.playing ? <Pause size={12} /> : <Play size={12} />}
          </button>
          <input
            type="range"
            className="animation-progress"
            min="0"
            max={total}
            step="0.01"
            value={progressValue}
            aria-label="动画进度"
            style={{ '--progress': (total ? (progressValue / total) * 100 : 100) + '%' }}
            onChange={(e) =>
              replay.seek?.(Math.min(total - 1, Math.max(0, Math.round(Number(e.target.value) - 0.0001))))
            }
          />
          <span className="animation-progress-text">
            {replay.index + 1}/{total}
          </span>
        </div>
      )}
      {total > 0 && !replay.done && (
        <ReplayChapters
          list={replay.list}
          index={replay.index}
          done={replay.done}
          onSeek={replay.seek}
        />
      )}
      <div className={'animation-stage ' + (waiting ? 'anim-waiting ' + motion : motion)}>
        {replay?.done && total ? (
          <ReplayChapters
            list={replay.list}
            index={replay.index}
            done
            onSeek={replay.seek}
            variant="summary"
          />
        ) : (
          <>
            {outgoing?.animation && (
              <div className="animation-outgoing" aria-hidden="true">
                {renderAsset(outgoing.animation.asset, outgoing.animation, 0, true)}
              </div>
            )}
            <div
              className={'animation-beat' + (!waiting && animation.asset?.kind === 'chart' ? ' beat-chart' : '')}
              key={waiting ? 'wait-' + beat + (live.id || '') : current?.id || 'beat'}
            >
              {waiting ? (
                <WaitingView
                  motif={thread.motif}
                  idle={live.idle}
                  idlePlaylist={live.idlePlaylist}
                  eventId={live.id || event.id}
                />
              ) : animation.duel ? (
                <DuelLayer duel={animation.duel} theme={theme} />
              ) : (
                renderAsset(animation.asset, animation, elapsed)
              )}
            </div>
            {!waiting && !outgoing && !animation.duel && !animation.pointer && (
              <Companion companion={animation.companion} />
            )}
            {!waiting && !outgoing && !animation.duel && (
              <PointerLayer pointer={animation.pointer} theme={theme} />
            )}
            {!waiting && cast.length > 0 && (
              <div className="animation-continuity" aria-hidden="true">
                {cast.slice(0, 3).map((item) => (
                  <span key={item.label}>{item.label}</span>
                ))}
              </div>
            )}
          </>
        )}
      </div>
      {cast.length > 0 && (
        <div className="animation-cast" aria-label="已出场意象">
          {cast.map((item) => (
            <span key={item.label} className={'cast-chip cast-' + item.kind}>
              {item.label}
            </span>
          ))}
        </div>
      )}
      {current?.text && <p className="animation-source" title={current.text}>{current.text}</p>}
    </div>
  )
}
