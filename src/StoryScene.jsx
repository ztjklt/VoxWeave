import React, { memo, useLayoutEffect, useRef, useState } from 'react'
import { WetlandPlate } from './WetlandPlate.jsx'
import { CityGrove, cityMarks } from './CityGrove.jsx'
import { previewCity, previewWetland, storyAccent, storyLegend, storyNoun } from './fieldStory.js'
import { interruptsPreview, sceneLead, withSceneLead } from './sceneEvidence.js'
import './storyScene.css'

// Keep only a short-lived visual cue between a final and its graph revision.
// The clear event also covers privacy, session changes and blackouts.
function useAccent(channel, story, townLabel, railLead) {
  const [accent, setAccent] = useState(null)
  const context = useRef({})
  useLayoutEffect(() => {
    context.current = {}
  }, [channel, story.key])
  useLayoutEffect(() => {
    setAccent(null)
    if (!channel) return
    let pending,
      expiry,
      candidate,
      utterance,
      held = false
    function clear() {
      clearTimeout(pending)
      clearTimeout(expiry)
      candidate = null
      held = false
      setAccent(null)
    }
    const unsubscribe = channel.subscribe((e) => {
      if (e.hold && candidate && utterance === e.serial) {
        clearTimeout(expiry)
        expiry = setTimeout(clear, Math.max(0, e.expires - Date.now()) + (held ? 4000 : 0))
        return
      }
      const continuing = e.continued && candidate && utterance === e.serial && candidate.kind === 'plan'
      if (e.clear || (e.clipped && !continuing) || (e.text && e.expires <= Date.now())) {
        context.current = {}
        return clear()
      }
      if (!e.text) return
      const scope = context.current
      if (scope.serial !== e.serial) {
        scope.prefix = scope.until > Date.now() ? scope.next : ''
        scope.next = ''
        scope.serial = e.serial
      }
      if (e.final && !e.clipped) {
        scope.next = sceneLead(e.text)
        scope.until = e.expires + 4000
      }
      const lead = townLabel && railLead?.current
      const town = townLabel && { label: townLabel,
        recentRail: !!lead && lead.serial + 1 === e.serial && lead.until > Date.now() }
      const mark = storyAccent(withSceneLead(scope.prefix, e.text), story, !e.final, town)
      // A clipped caption cannot introduce another subject, change a
      // quantity, or turn a proposal into completed work.
      if (e.clipped && JSON.stringify(mark) !== JSON.stringify(candidate)) return clear()
      if (!mark) {
        if (candidate?.kind === 'route' && /取消|改线|改道|撤销|作废|换乘|另一个|公交|公路/u.test(e.text))
          return clear()
        if (held && e.serial !== utterance && !interruptsPreview(e.text)) return
        return clear()
      }
      if (utterance !== e.serial || JSON.stringify(mark) !== JSON.stringify(candidate)) {
        clearTimeout(pending)
        candidate = mark
        utterance = e.serial
        held = false
        pending = setTimeout(() => setAccent(candidate), 120)
      }
      if (e.final) {
        clearTimeout(pending)
        setAccent({ ...candidate, final: true })
        held = true
      }
      clearTimeout(expiry)
      expiry = setTimeout(clear, Math.max(0, e.expires - Date.now()) + (e.final ? 4000 : 0))
    })
    return () => {
      unsubscribe()
      clearTimeout(pending)
      clearTimeout(expiry)
    }
  }, [
    channel,
    story.key,
    story.trees,
    story.water,
    story.phase,
    story.site,
    story.signal,
    story.impact,
    story.plan,
    story.protection,
    story.route,
    townLabel,
    railLead,
  ])
  return accent
}

const Art = memo(function Art({
  subject,
  phase,
  water,
  trees,
  site,
  signal,
  impact,
  plan,
  motion,
  route,
  protection,
  enter,
}) {
  return subject === 'wetland' ? (
    <WetlandPlate {...{ water, trees, site, signal, impact, plan, motion, enter }} />
  ) : (
    <CityGrove
      subject={subject}
      phase={phase}
      signal={signal}
      motion={motion}
      route={route}
      protection={protection}
      enter={enter}
    />
  )
})
function LiveNotes({ reading, accent }) {
  const { x, y, w } = reading.bounds
  const items = accent.items
  // Reserve the full three-row height even when only the first number
  // is known. The pen, heading and previous lines should stay in place.
  const font = Math.min(reading.boxes[1].font, reading.available / 10.58)
  if (font < 15) return null
  const height = Math.ceil(font * 10.58)
  const top = y - height / 2
  const scale = Math.min(1, (font * (3.53 + 2.35 * Math.max(1, items.length))) / height)
  return (
    <NoteCard
      accent={accent}
      style={{ left: x - w / 2, top, width: w, height, fontSize: font, '--preview-height': scale }}
    />
  )
}
function NoteCard({ accent, style }) {
  const items = accent.items
  const keeps = items.some((i) => i.key.startsWith('keep-'))
  const heading = accent.items.some((item) => item.key.startsWith('town-'))
    ? '街区规划'
    : accent.kind === 'agenda'
      ? '口头承诺'
      : accent.kind === 'survivor'
        ? '留存情况'
        : accent.kind === 'survey' || accent.kind === 'inventory'
          ? '原有生态'
          : accent.kind === 'plant'
            ? keeps
              ? '保留与补种计划'
              : '补种计划'
            : keeps
              ? '保留计划'
              : '湿地变化'
  return (
    <section className="story-preview" data-story-transient aria-label="听写预览" style={style}>
      <div>
        <strong>{heading}</strong>
        <small>听写预览</small>
      </div>
      {!items.length && (
        <div className="story-writing" aria-hidden="true">
          {accent.count && <span>{accent.count}</span>}
          <svg viewBox="0 0 100 12" fill="none">
            <path
              d="M2 8Q24 3 51 6T98 5"
              pathLength="1"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="2.5"
            />
          </svg>
        </div>
      )}
      <ol>
        {items.map((item) => (
          <li key={item.key} data-action={item.key}>
            {item.label}
          </li>
        ))}
      </ol>
    </section>
  )
}

export function WetlandLead({ frame, motion, caughtUp, card }) {
  const { accent, paint } = frame
  return (
    <aside
      ref={card}
      className="story-cue"
      data-story-transient
      data-cue="wetland"
      data-complete={caughtUp || undefined}
    >
      <div className="story-cue-grid">
        <NoteCard accent={accent} />
        <figure
          className="story-scene"
          data-subject="wetland"
          data-revisit={!!frame.origin || undefined}
          data-stage={paint.phase}
          data-signal={paint.signal}
          data-also-water={accent.items?.some((i) => i.key === 'survive-water') || undefined}
          data-accent={accent.kind}
          data-action={accent.action}
          data-canopy={accent.canopy}
          data-target={accent.impact}
          data-layers={accent.layers}
        >
          <div className="story-drawing">
            <Art
              subject="wetland"
              water={paint.water}
              trees={paint.trees}
              site={paint.site}
              signal={paint.signal}
              impact={paint.impact}
              plan={paint.plan}
              motion={motion}
              enter={!frame.origin}
            />
          </div>
          <figcaption>
            <span className="story-index" data-story-transient>
              示意
            </span>
            <span className="story-live-legend" key={accent.canopy ? 'canopy' : accent.action}>
              {previewLegend(accent, 'wetland')}
            </span>
          </figcaption>
        </figure>
      </div>
    </aside>
  )
}
export const StoryScene = memo(function StoryScene({ frame, channel, motion, seen, incoming, townLabel, railLead }) {
  const { story: s, side, gutter } = frame
  const accent = useAccent(channel, s, townLabel, railLead)
  const artKey = s.artKey || s.key
  const [origin] = useState(s.key)
  const [handoff] = useState(() => incoming?.current === s.subject)
  const [enter, setEnter] = useState(() => !seen.has(artKey) && !handoff)
  // Returning before the departure has finished keeps this very same SVG
  // mounted. Resume without a second entrance or a second opacity ramp.
  const [resumed, setResumed] = useState(false)
  useLayoutEffect(() => {
    seen.add(artKey)
    if (frame.departing || origin !== s.key) setResumed(true)
    if (origin !== s.key) setEnter(false)
  }, [seen, artKey, origin, s.key, frame.departing])
  const title = storyLegend(s)
  const paint = s.subject === 'wetland' ? previewWetland(s, accent) : previewCity(s, accent)
  const preview = accent && previewLegend(accent, s.subject)
  const width = Math.round(Math.min(gutter.w * 0.955, (gutter.h - (side ? 72 : 32)) * 1.48))
  const font = Math.min(26, Math.max(14, width / 25))
  const name = storyNoun[s.subject]
  const showNotes =
    frame.reading && (!!accent?.items?.length || ['agenda', 'inventory'].includes(accent?.kind))
  return (
    <>
      {showNotes && <LiveNotes reading={frame.reading} accent={accent} />}
      <figure
        className="story-scene"
        data-subject={s.subject}
        data-stage={s.phase}
        data-revisit={!enter || resumed || undefined}
        data-resumed={resumed || undefined}
        data-handoff={handoff || undefined}
        data-node={frame.departing ? undefined : frame.id}
        data-departing={frame.departing || undefined}
        data-story-transient={frame.departing || undefined}
        aria-hidden={frame.departing || undefined}
        data-signal={s.signal}
        data-also-water={(accent ? accent.items?.some((i) => i.key === 'survive-water') : s.alsoWater) || undefined}
        data-accent={accent?.kind}
        data-target={accent?.impact}
        data-layers={accent?.layers}
        data-action={accent?.action}
        data-canopy={accent?.canopy}
        style={{ left: gutter.x, top: gutter.y, width, fontSize: font }}
        aria-label={name + '示意图 · ' + title}
      >
        <div className="story-drawing">
          <Art
            subject={s.subject}
            phase={s.phase}
            water={paint.water}
            trees={paint.trees}
            site={paint.site}
            signal={paint.signal}
            impact={paint.impact}
            plan={paint.plan}
            motion={motion}
            route={paint.route}
            protection={paint.protection}
            enter={enter}
          />
        </div>
        <figcaption>
          <span className="story-index">示意</span>
          {accent && (
            <span className="story-index" data-story-transient>
              {showNotes ? '示意' : '听写预览'}
            </span>
          )}
          <svg viewBox="0 0 42 10" fill="none" aria-hidden="true">
            <path
              d="M1 5h30"
              stroke="currentColor"
              strokeDasharray="1 4"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <circle cx="37" cy="5" r="3" fill="currentColor" />
          </svg>
          <span key={'published-' + title} className="story-legend">
            {title}
          </span>
          {accent && (
            <span className="story-live-legend" key={'live-' + preview} data-story-transient>
              {preview}
            </span>
          )}
        </figcaption>
      </figure>
    </>
  )
})

function previewLegend({ kind, impact, action, canopy }, subject) {
  if (canopy) return '沿岸红树'
  if (kind === 'route') return '线路规划'
  if (subject === 'town' && action === 'keep') return '拟保留建筑'
  if (kind === 'agenda') return '湿地现状'
  if (kind === 'inventory') return '原有生态'
  if (kind === 'survey') return impact === 'water' ? '原有河涌' : '沿岸红树'
  if (kind === 'plant') return '补种计划'
  if (action === 'keep')
    return impact === 'water' ? '拟原地保留水道' : impact === 'trees' ? '拟保留林木' : '保留计划'
  if (kind === 'plan') return '规划中'
  if (kind === 'risk') return '可能受损'
  if (kind === 'survivor') return impact === 'water' ? '尚存的水道' : '留存部分'
  if (kind === 'repairing') return '修复中'
  if (kind === 'restored') return '讲到恢复'
  if (subject === 'town') return '街区受损'
  if (action === 'trace') return '河道变化'
  if (action === 'grade') return '岸地被推平'
  if (action === 'fill') return '河道被填埋'
  if (action === 'cut') return '林木被砍伐'
  if (impact === 'both') return '湿地受损'
  if (impact === 'trees') return '林木受损'
  return impact === 'water' ? '水道受损' : '岸地受损'
}

// A slice can be exported during a draft or between the final ASR event
// and approval. Recover every illustrated layer from the public point.
export function freezeStory(copy, world) {
  copy.querySelectorAll('[data-story-transient]').forEach((el) => el.remove())
  const figure = copy.querySelector('.story-scene')
  if (!figure) return
  const story = world.stories?.get(figure.dataset.node)
  if (!story) {
    figure.remove()
    return
  }
  for (const attr of ['accent', 'target', 'layers', 'action', 'canopy']) delete figure.dataset[attr]
  if (story.alsoWater) figure.dataset.alsoWater = 'true'
  else delete figure.dataset.alsoWater
  const district = figure.querySelector('.city-grove')
  if (district) {
    district.dataset.sceneMotion = 'false'
    for (const [attr, value] of Object.entries(cityMarks(story))) {
      if (value === undefined) district.removeAttribute(attr)
      else district.setAttribute(attr, String(value))
    }
  }
  const plate = figure.querySelector('.wet-plate')
  if (!plate) return
  for (const attr of ['water', 'trees', 'site', 'impact', 'signal', 'plan']) {
    if (story[attr]) plate.dataset[attr] = story[attr]
    else delete plate.dataset[attr]
  }
  plate.dataset.disturbed = String(story.water === 'damaged' || story.trees === 'damaged')
  plate.dataset.motion = 'false'
  delete plate.dataset.departing
  delete plate.dataset.filling
}

// html-to-image deep-clones an SVG without its descendant styles. Resolve
// the still drawing *after* attaching the confirmed clone to the document.
// Retain local paint servers, clip paths and <use> references inside the SVG.
export function freezeDrawingStyles(copy) {
  const nodes = copy.querySelectorAll('.story-drawing svg :is([class],[fill*="var("],[stroke*="var("])')
  const properties = [
    'opacity',
    'visibility',
    'transform',
    'transformOrigin',
    'transformBox',
    'clipPath',
    'color',
    'stroke',
    'strokeWidth',
    'strokeDasharray',
    'strokeDashoffset',
    'fill',
  ]
  const paints = Array.from(nodes, (node) => {
    const computed = getComputedStyle(node)
    const values = {}
    for (const prop of properties) {
      const paint = computed[prop]
      if (paint && !paint.includes('url(')) values[prop] = paint
    }
    return [node, values]
  })
  for (const [node, values] of paints) Object.assign(node.style, values)
}
