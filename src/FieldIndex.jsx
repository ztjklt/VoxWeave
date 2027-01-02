import React, { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  branchPoints, canExpandIndex, indexColumns, indexDestination, indexDetailLink, indexFocusLine, indexHeading, indexPage, indexPinDirections, indexPins, indexReading,
  indexPairedRow, indexTarget, laterIndexPoint, locationPins, mountedIndexQuotes,
} from './fieldIndex.js'
import { PenStamp } from './pen/PenStamp.jsx'
import { directoryWords, directoryTabs, directoryBadges, bookmarkTarget, detailDrawings } from './pen/directoryWords.js'
import { compactDirectory, directoryMarks } from './pen/directoryMarks.js'
import { branchNotebook, notebookLabels } from './pen/branchNotebook.js'
import './fieldIndex.css'
import './pen/directoryInk.css'

const serial = row => String(row.chapterNumber ?? row.number).padStart(2, '0')
const location = row => row.chapterNumber ? '片段 ' + serial(row) : '第' + row.number + '项'
// Keep signs, separators and units attached. This only changes line-break
// opportunities; the displayed characters are exactly those in the source.
function titleRuns(text) {
  return text.split(/([+$¥￥€£−-]*\p{N}+(?:[,.:\/-]\p{N}+)*(?:[%％‰]|[A-Za-z]+)?|[A-Za-z][A-Za-z0-9_.-]*)/gu)
    .map((s,i) => i % 2 ? <span key={i} className="index-token">{s}</span> : s)
}
const places = { current: '当前', previous: '上项', recent: '新要点' }
function ReadingLine({ label, drawing, place }) {
  const at = drawing ? label.indexOf(drawing.word) : -1
  return (
    <>
      <span className="index-words">
        {place && <b aria-hidden="true">{places[place]}</b>}
        {at < 0 ? titleRuns(label) : <>{titleRuns(label.slice(0, at))}<em>{drawing.word}</em>{titleRuns(label.slice(at + drawing.word.length))}</>}
      </span>
      {at >= 0 && <PenStamp id={drawing.key} miniature />}
    </>
  )
}

const mark = (item) => item.current ? 'current' : item.previous ? 'previous' : undefined

function pageKeys(e) {
  if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key) || e.altKey || e.metaKey || e.ctrlKey) return
  // The topic grid is still mounted but inert beneath an open detail page.
  const region = e.target.closest('.field-index-points') || e.currentTarget
  const fields = [...region.querySelectorAll('button[data-index-heading]:enabled, button[data-index-item]:enabled')]
  const i = fields.indexOf(e.target)
  if (i < 0) return
  const j = e.key === 'Home' ? 0 : e.key === 'End' ? fields.length - 1 :
    Math.min(fields.length - 1, Math.max(0, i + (e.key === 'ArrowUp' ? -1 : 1)))
  e.preventDefault()
  e.stopPropagation()
  fields[j]?.focus()
}

// Observe the optional, stationary badge, not the moving layer or a QR
// image's contents. It may appear or disappear while an overview is open.
function useJoinInset(panel, layout, lane) {
  const [inset, setInset] = useState(0)
  useLayoutEffect(() => {
    const area = panel.current
    const parent = area?.parentElement
    if (!parent) return
    let badge
    const measure = () => {
      if (!badge?.isConnected) return setInset(0)
      const bounds = area.getBoundingClientRect()
      const box = badge.getBoundingClientRect()
      const inside = box.width && box.height && box.right > bounds.right - layout.room &&
        box.left < bounds.right && box.bottom > bounds.top && box.top < bounds.bottom
      setInset(inside ? Math.ceil(bounds.bottom - box.top) + 12 : 0)
    }
    const resize = new ResizeObserver(measure)
    const sync = () => {
      const next = parent.querySelector(':scope > .map-join')
      if (next !== badge) {
        if (badge) resize.unobserve(badge)
        badge = next
        if (badge) resize.observe(badge)
      }
      measure()
    }
    const watch = new MutationObserver(sync)
    watch.observe(parent, { childList: true })
    resize.observe(parent)
    sync()
    return () => {
      watch.disconnect()
      resize.disconnect()
    }
  }, [panel, layout.width, layout.height, layout.room, lane])
  return inset
}

export function FieldIndex({ world, frame, layout: full, orientation, api, dark, interactive }) {
  const panel = useRef(null)
  const inset = useJoinInset(panel, full, frame.lane)
  const layout = useMemo(() => inset ? indexPage(full, inset) : full, [full, inset])
  // Keep no text in the temporary preview. A new map, including a redaction
  // that reuses a public id, invalidates it immediately.
  const scope = useMemo(() => ({}), [layout, world])
  const [requested, request] = useState(null)
  const pressed = useRef(null)
  function accept(e) {
    // During a pointer press a replacement may reuse the same anonymous
    // number. Never transfer that press to the replacement.
    if (pressed.current && pressed.current !== pressScope) {
      e.preventDefault()
      e.stopPropagation()
    }
    pressed.current = null
  }
  const compact = useMemo(() => compactDirectory(world,layout), [world,layout])
  const marks = useMemo(() => world.simpleMotion && !world.bridge
    ? directoryMarks(world, full, compact) : [], [world,full,compact])
  const locators = useMemo(() => locationPins(world, layout, orientation), [world,layout,orientation])
  const current = interactive && requested?.scope === scope ? requested : null
  const page = current?.page ?? layout.page
  const rows = layout.hidden ? [] : layout.rows.slice(page * layout.count, (page + 1) * layout.count)
  const readings = new Map(rows.map(row => [row, indexFocusLine(world, row, orientation)]))
  const pins = useMemo(() => indexPins(world, layout, rows, orientation), [world, layout, page, orientation])
  const captions = useMemo(() => marks.length ? directoryWords(world, layout, rows, pins, locators) : [],
    [marks, world, layout, page, pins, locators])
  const tabs = useMemo(() => marks.length ? directoryTabs(world,layout,rows,pins,locators,captions,compact,orientation) : [],
    [marks, world, layout, page, pins, locators, captions, compact, orientation])
  const across = indexColumns(layout, rows)
  const badges = useMemo(() => marks.length ? directoryBadges(world,{ ...layout, across },rows,pins,tabs,captions) : new Map(),
    [marks, world, layout, across, page, pins, tabs, captions])
  const expanded = current?.number && rows.find((n) => n.number === current.number)
  const later = useMemo(() => interactive && laterIndexPoint(world, layout), [interactive, world, layout])
  const pressScope = useMemo(() => ({}), [scope, world, page, expanded, interactive])
  const directions = useMemo(() => marks.length && (compact || across === 1)
    ? indexPinDirections(layout, pins) : null, [marks, compact, across, layout, pins])
  const [pointing, pointAt] = useState(null)
  const [focused, focusAt] = useState(null)
  // A page can have pins without a single bookmark. Moving the pointer
  // away restores the keyboard choice; a detail sheet keeps its own pin.
  // Neither a label nor a node survives a change of page or public map.
  const pairedMap = interactive && (compact || marks.length > 0)
  const branch = pairedMap && indexPairedRow(world, layout, pins, { scope: pressScope, pointing, focused, expanded })
  const accent = useMemo(() => branch && marks.length
    ? directoryMarks(world, { ...layout, rows: [branch] }, compact)[0] : null,
    [branch, marks, world, layout, compact])
  const pairing = (row) => {
    if (!pairedMap) return
    const echo = { 'data-echo': branch === row || undefined }
    if (expanded) return echo
    const { number } = row
    return {
      ...echo,
      onPointerEnter: () => pointAt({ scope: pressScope, number }),
      onPointerLeave: () => pointAt(null),
      onFocus: () => {
        pointAt(null)
        focusAt({ scope: pressScope, number })
      },
      onBlur: () => focusAt(null),
    }
  }
  const book = useMemo(() => marks.length
    ? branchNotebook(world, layout, orientation, inset) : undefined,
    [marks, world, layout, orientation, inset])
  const miniatures = notebookLabels(world, layout, book, captions, pins, locators, tabs)
  const items = expanded ? branchPoints(world, expanded) : []
  const illustrations = expanded ? detailDrawings(world, layout, expanded) : null
  const section = expanded && layout.height - inset >= Math.max(152, layout.type * 8)
    ? indexHeading(world, expanded, orientation) : null
  const onSection = section?.id === orientation.current.id
  const headingAction = section && world.byId.get(section.id)?.kind === 'group' ? '定位小节' : '定位话题'
  const firstInSection = onSection && section.id !== expanded.mark
    ? items.find(p => world.byId.get(p.id)?.inside === section.id)?.id : undefined
  const popover = useRef(null)
  const list = useRef(null)
  // On opening, place the exact point in view. Never chase scrolling or
  // change the camera; opening a preview is not a visit to that point.
  useLayoutEffect(() => {
    const sheet = popover.current
    if (!expanded || !sheet) return
    const lane = sheet.querySelector('ol')
    if (!current.recent && onSection) {
      const first = lane.querySelector('[data-section-start]')
      lane.scrollTop = first
        ? lane.scrollTop + first.getBoundingClientRect().top - lane.getBoundingClientRect().top : 0
      sheet.querySelector('[data-index-heading]')?.focus({ preventScroll: true })
      return
    }
    const target = (!current.recent && lane.querySelector('[data-recall="current"]')) ||
      lane.querySelector('[data-recall="recent"]') || lane.querySelector('[data-recall="previous"]')
    if (!target) {
      sheet.querySelector('button')?.focus({ preventScroll: true })
      return
    }
    const bounds = lane.getBoundingClientRect()
    const markers = [...lane.querySelectorAll('[data-recall]')]
    const start = markers[0].getBoundingClientRect().top
    const end = markers.at(-1).getBoundingClientRect().bottom
    const box = target.getBoundingClientRect()
    const centre = end - start <= bounds.height ? (start + end) / 2 : (box.top + box.bottom) / 2
    lane.scrollTop += (box.height > bounds.height ? box.top : centre - bounds.height / 2) - bounds.top
    target.focus({ preventScroll: true })
  }, [expanded, current, onSection, firstInSection])
  const heading = layout.rows.every((r) => r.quote) ? '原文索引' : '话题索引'
  const activate = (row) => {
    if (!row || !interactive) return
    const id = indexDestination(api.current, world, row)
    if (id) api.current.focus(id)
  }
  const detailClick = (point, text) => {
    const target = indexDetailLink(world, expanded, point, current.printed, text)
    return () => {
      if (api.current?.current?.mode?.overview !== 'complete') activate(target())
    }
  }
  const visit = (number) => {
    if (!interactive || number < 0 || number >= layout.pages) return
    request({ scope, page: number })
  }
  const inspect = (row, recent = false) => {
    if (!interactive || !indexTarget(api.current, world, row)) return
    request({ scope, number: row.number, page: Math.floor((row.number - 1) / layout.count), recent, from: page,
      printed: mountedIndexQuotes(api.current, world, row) })
  }
  const close = () => {
    if (!expanded) return
    request({ scope, page: current.from })
    const control = list.current?.querySelector(current.recent ? '[data-new-point]' : '[data-open="' + expanded.number + '"]')
    requestAnimationFrame(() => control?.isConnected && control.focus({ preventScroll: true }))
  }
  function keys(e) {
    if (!interactive) return
    if (e.key === 'Escape' && expanded) {
      e.stopPropagation()
      e.preventDefault()
      close()
    } else pageKeys(e)
  }
  const { map, height, room, type, header, line, down } = layout
  return (
    <div ref={panel} className="field-reading-index" data-ink-list={!!marks.length || undefined} data-night={dark || undefined} data-local={interactive || undefined}
      data-compact-map={compact || undefined}
      onPointerDownCapture={() => { pressed.current = pressScope }}
      onPointerCancelCapture={() => { pressed.current = null }}
      onKeyDownCapture={(e) => {
        if (expanded && e.key === 'Enter' && e.repeat) return e.preventDefault()
        if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) pressed.current = pressScope
      }}
      onClickCapture={accept}
      style={{ width: frame.width, height, bottom: frame.lane, '--index-type': type + 'px' }} onKeyDown={keys}>
      <div className="field-index-pins" style={{ width: map }}>
        <svg aria-hidden="true" width={map} height={height}>
          {marks.map(({tone,body,edge,fibre,dabs}) => (
            <g key={tone} className="directory-wash" data-ink-tone={tone}>
              {body && <path d={body} fill="currentColor" opacity=".116"/>}
              {dabs && <path d={dabs} fill="currentColor" opacity=".56"/>}
              {edge && <path d={edge} stroke="currentColor" fill="none" opacity=".78"/>}
              {fibre && <path d={fibre} stroke="currentColor" fill="none" opacity=".32"/>}
            </g>
          ))}
          {accent && <g className="directory-wash index-branch" data-ink-tone={accent.tone}>
            {accent.edge && <path d={accent.edge} />}
            {accent.dabs && <path d={accent.dabs} />}
          </g>}
          {locators.map((p) => <line key={p.kind} data-place={p.kind}
            x1={p.origin.x} y1={p.origin.y} x2={p.x} y2={p.y} />)}
          {pins.map(({row, origin, x, y}) => origin.x === x && origin.y === y ? null :
            <g key={row.number} data-ink-tone={(row.number - 1) % 4} data-paired={branch === row || undefined}>
              <line x1={origin.x} y1={origin.y} x2={x} y2={y} />
              {branch === row && !!marks.length && <circle cx={origin.x} cy={origin.y} r="2.5" />}
            </g>)}
        </svg>
        {[...captions, ...miniatures].map(({ id, word, x, y, size, w, h, tone }) => (
          <span key={id} className="directory-word" aria-hidden="true" data-ink-tone={tone}
            style={{ left: x, top: y, fontSize: size, width: w, height: h }}>{word}</span>
        ))}
        {locators.map((p) => <i key={p.kind} data-index-location={p.kind} aria-hidden="true"
          style={{ left: p.x, top: p.y, width: p.size, height: p.size }} />)}
        {pins.map(({ x, y, w, h, row }) => (
          <button type="button" key={row.number} tabIndex={-1} disabled={!interactive} {...pairing(row)}
            aria-label={row.locatorLabel || readings.get(row).label} data-index-pin={row.number} data-ink-tone={(row.number-1)%4} data-place={mark(row)} title={row.locatorLabel || readings.get(row).label}
            style={{ left: x, top: y, width: w, height: h }}
            onClick={() => activate(readings.get(row))}>{serial(row)}</button>
        ))}
      </div>
      {tabs.length > 0 && <div className="directory-tabs" style={{width:map}} inert={!!expanded}>
        {tabs.map(tab => {
          const {id,word,ink,row,x,y,w,h,size,shape,label} = tab
          return (
            <button key={id} type="button" className="directory-tab" data-ink-tone={(row.number-1)%4}
              data-waypoint={compact ? tab.guide : shape ? mark(row) : undefined}
              data-bookmark={row.number} data-stamped={!!ink || undefined} data-shape={shape} {...pairing(row)}
              tabIndex={-1} disabled={!interactive} title={label} aria-label={'回到'+location(row)+' · '+label}
              style={{left:x,top:y,width:w,height:h,fontSize:size}}
              onClick={() => !expanded && activate(bookmarkTarget(world,layout,rows,tab))}>
              {ink && <PenStamp id={ink} miniature />}
              <span><small>{serial(row)}</small>{tab.lines
                ? tab.lines.map((line,i) => <b key={i}>{line}</b>)
                : shape === 'stamp' ? null : word}</span>
            </button>
          )
        })}
      </div>}
      <nav className="field-index-box" hidden={layout.hidden} style={{ width: room, bottom: inset }} aria-label={heading} ref={list}>
        <header style={{ height: header }} inert={!!expanded} data-later={!!later || undefined}>
          <span>{heading}</span>
          <small>{layout.rows.length} 项</small>
          {later && <button type="button" data-new-point=""
            aria-label={'查看新要点，' + location(later.row)} onClick={() => inspect(later.row, true)}>
            新要点{room >= type * 23 && ' · ' + serial(later.row)}
          </button>}
          {layout.pages > 1 && (
            <div className="field-index-pages">
              {interactive && <button type="button" aria-label="上一页" disabled={!page}
                onClick={() => visit(page - 1)}>‹</button>}
              <span>{page + 1} / {layout.pages}</span>
              {interactive && <button type="button" aria-label="下一页" disabled={page + 1 >= layout.pages}
                onClick={() => visit(page + 1)}>›</button>}
            </div>
          )}
        </header>
        <div className="field-index-entries" inert={!!expanded}
          style={{ gridTemplateColumns: 'repeat(' + across + ', minmax(0, 1fr))',
            gridTemplateRows: book?.template || 'repeat(' + down + ', ' + line + 'px)' }}>
          {rows.map((row) => {
            const reading = readings.get(row)
            const title = row.locatorLabel || reading.label
            const direction = directions?.get(row)
            const additional = book?.notes.get(row)
            const details = interactive && canExpandIndex(world, row, orientation)
            const points = row.examples > 1 ? row.examples + ' 条' : ''
            const hint = [row.current && '当前', !row.current && row.previous && '上项', row.evidence && '有图或资料', points]
              .filter(Boolean).join('，')
            return (
              <React.Fragment key={row.number}>
              <div className="field-index-entry" data-ink-tone={(row.number-1)%4} data-place={mark(row)}
                {...pairing(row)}>
                <button type="button" data-index-item={row.number} disabled={!interactive} title={title}
                  aria-label={serial(row) + ' ' + title + (hint ? '，' + hint : '')}
                  aria-description={direction && '图中' + direction}
                  aria-current={row.current || undefined} onClick={() => activate(reading)}>
                  <span>
                    <span className="index-serial">{serial(row)}</span>
                    {mark(row) && line >= Math.max(42, type * 2.8) &&
                      <small aria-hidden="true" className="index-place">{places[mark(row)]}</small>}
                    {direction && <small aria-hidden="true" className="index-direction">{direction}</small>}
                  </span>
                  <strong className={line >= type * 2.65 ? 'two-lines' : undefined}>{titleRuns(title)}</strong>
                  {reading === row && badges.has(row) && <PenStamp id={badges.get(row)} miniature />}
                  {row.evidence && <i aria-hidden="true" title="含配图或补充资料">▧</i>}
                </button>
                {details && <button type="button" data-open={row.number}
                  aria-label={'查看' + location(row) + '的' + row.examples + '条内容'}
                  onClick={() => inspect(row)}>{row.examples} ›</button>}
              </div>
              {additional && <div className="index-branches" data-ink-tone={(row.number-1)%4}
                style={{ '--branch-step': book.size + 'px' }} {...pairing(row)}>
                {additional.map(({point, target, drawing}, i) => (
                  <button type="button" data-index-branch={point.id} key={point.id} disabled={!interactive}
                    aria-label={serial(row) + ' · ' + point.label}
                    onClick={() => {
                      if (api.current?.current?.mode?.overview !== 'complete') activate(target())
                    }}>
                    <svg aria-hidden="true" viewBox="0 0 44 60" preserveAspectRatio="none" fill="none">
                      <path d={i % 2 ? 'M9 -2 Q8 17 10 26 C12 34 25 29 35 31' :
                        'M9 -2 Q10 18 9 22 C9 35 19 29 35 30'} pathLength="1" />
                      {i + 1 < additional.length && <path d="M9 18 Q8 43 9 61" pathLength="1" />}
                      <circle cx="35" cy={i % 2 ? 31 : 30} r="2.3" fill="currentColor"/>
                    </svg>
                    <ReadingLine label={point.label} drawing={drawing} />
                  </button>
                ))}
              </div>}
              </React.Fragment>
            )
          })}
        </div>
        {expanded && (
          <section className="field-index-points" aria-label="本项内容" ref={popover}>
            <button type="button" onClick={close} aria-label="返回索引">
              ‹ 返回索引
              <small>{location(expanded)}　{items.length} 条</small>
            </button>
            {section && (
              <button type="button" data-index-heading={section.id} data-recall={onSection ? 'current' : undefined}
                aria-current={onSection ? 'location' : undefined}
                aria-label={(onSection ? '当前，' : '') + headingAction + '，' + section.label}
                onClick={detailClick(section)}>
                <ReadingLine label={section.label} place={onSection ? 'current' : undefined} />
                <small aria-hidden="true">{headingAction}</small>
              </button>
            )}
            <ol>
              {items.map((point) => {
                const place = point.id === orientation.current.id ? 'current' :
                  point.id === later?.id ? 'recent' : point.id === orientation.previous?.id ? 'previous' : undefined
                const text = indexReading(world, expanded, point, current.printed)
                return (
                  <li key={point.id}><button type="button" data-index-item={point.id} title={text}
                    data-section-start={point.id === firstInSection || undefined}
                    className={illustrations.has(point.id) ? 'index-illustrated' : undefined}
                    data-recall={place} aria-current={place === 'current' ? 'location' : undefined}
                    aria-label={place ? places[place] + '，' + text : text}
                    onClick={detailClick(point, text)}>
                    <ReadingLine label={text} drawing={illustrations.get(point.id)} place={place} />
                  </button></li>
                )
              })}
            </ol>
          </section>
        )}
      </nav>
    </div>
  )
}
