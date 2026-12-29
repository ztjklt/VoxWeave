import React, { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { branchPoints, indexPage, indexPins, indexTarget, locationPins } from './fieldIndex.js'
import './fieldIndex.css'

const serial = (n) => String(n).padStart(2, '0')
// Keep signs, separators and units attached. This only changes line-break
// opportunities; the displayed characters are exactly those in the source.
function titleRuns(text) {
  return text.split(/([+$¥￥€£−-]*\p{N}+(?:[,.:\/-]\p{N}+)*(?:[%％‰]|[A-Za-z]+)?|[A-Za-z][A-Za-z0-9_.-]*)/gu)
    .map((s,i) => i % 2 ? <span key={i} className="index-token">{s}</span> : s)
}
const mark = (item) => item.current ? 'current' : item.previous ? 'previous' : undefined

function pageKeys(e) {
  if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key) || e.altKey || e.metaKey || e.ctrlKey) return
  const fields = [...e.currentTarget.querySelectorAll('button[data-index-item]:enabled')]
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
  // Keep only numbers in the presenter's temporary preview. Reordering or
  // redaction invalidates it immediately, even if the public id was reused.
  const scope = useMemo(() => ({}), [layout])
  const [requested, request] = useState(null)
  const pressed = useRef(null)
  function accept(e) {
    // During a pointer press a replacement may reuse the same anonymous
    // number. Never transfer that press to the replacement.
    if (pressed.current && pressed.current !== scope) {
      e.preventDefault()
      e.stopPropagation()
    }
    pressed.current = null
  }
  const locators = locationPins(world, layout, orientation)
  const current = interactive && requested?.scope === scope ? requested : null
  const page = current?.page ?? layout.page
  const rows = layout.hidden ? [] : layout.rows.slice(page * layout.count, (page + 1) * layout.count)
  const pins = useMemo(() => indexPins(world, layout, rows, orientation), [layout, page])
  const expanded = current?.number && rows.find((n) => n.number === current.number)
  const items = expanded ? branchPoints(world, expanded) : []
  const popover = useRef(null)
  const list = useRef(null)
  const heading = layout.rows.every((r) => r.quote) ? '原文索引' : '话题索引'
  const activate = (row) => {
    if (interactive && indexTarget(api.current, world, row)) api.current.focus(row.id)
  }
  const visit = (number) => {
    if (!interactive || number < 0 || number >= layout.pages) return
    request({ scope, page: number })
  }
  const inspect = (row) => {
    if (!interactive || !indexTarget(api.current, world, row)) return
    request({ scope, number: row.number, page })
    requestAnimationFrame(() => {
      if (indexTarget(api.current, world, row))
        popover.current?.querySelector('button')?.focus({ preventScroll: true })
    })
  }
  const close = () => {
    if (!expanded) return
    request({ scope, page })
    const control = list.current?.querySelector('[data-open="' + expanded.number + '"]')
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
  const { map, height, room, type, header, line, across, down } = layout
  return (
    <div ref={panel} className="field-reading-index" data-night={dark || undefined} data-local={interactive || undefined}
      onPointerDownCapture={() => { pressed.current = scope }}
      onPointerCancelCapture={() => { pressed.current = null }}
      onKeyDownCapture={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) pressed.current = scope
      }}
      onClickCapture={accept}
      style={{ width: frame.width, height, bottom: frame.lane, '--index-type': type + 'px' }} onKeyDown={keys}>
      <div className="field-index-pins" style={{ width: map }}>
        <svg aria-hidden="true" width={map} height={height}>
          {locators.map((p) => <line key={p.kind} data-place={p.kind}
            x1={p.origin.x} y1={p.origin.y} x2={p.x} y2={p.y} />)}
          {pins.map((p) => p.origin.x === p.x && p.origin.y === p.y ? null :
            <line key={p.row.number} x1={p.origin.x} y1={p.origin.y} x2={p.x} y2={p.y} />)}
        </svg>
        {locators.map((p) => <i key={p.kind} data-index-location={p.kind} aria-hidden="true"
          style={{ left: p.x, top: p.y, width: p.size, height: p.size }} />)}
        {pins.map(({ x, y, w, h, row }) => (
          <button type="button" key={row.number} tabIndex={-1} disabled={!interactive}
            aria-label={row.label} data-index-pin={row.number} data-place={mark(row)} title={row.label}
            style={{ left: x, top: y, width: w, height: h }}
            onClick={() => activate(row)}>{serial(row.number)}</button>
        ))}
      </div>
      <nav className="field-index-box" hidden={layout.hidden} style={{ width: room, bottom: inset }} aria-label={heading} ref={list}>
        <header style={{ height: header }} inert={!!expanded}>
          <span>{heading}</span>
          <small>{layout.rows.length} 项</small>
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
            gridTemplateRows: 'repeat(' + down + ', ' + line + 'px)' }}>
          {rows.map((row) => {
            const details = interactive && (row.examples > 1 || (row.subject && row.examples === 1))
            const points = row.examples > 1 ? row.examples + ' 条' : ''
            const hint = [row.current && '当前', row.previous && '上项', row.evidence && '有图或资料', points]
              .filter(Boolean).join('，')
            return (
              <div key={row.number} className="field-index-entry" data-place={mark(row)}>
                <button type="button" data-index-item={row.number} disabled={!interactive} title={row.label}
                  aria-label={serial(row.number) + ' ' + row.label + (hint ? '，' + hint : '')}
                  aria-current={row.current || undefined} onClick={() => activate(row)}>
                  <span>{serial(row.number)}</span>
                  <strong className={line >= type * 2.65 ? 'two-lines' : undefined}>{titleRuns(row.label)}</strong>
                  {row.evidence && <i aria-hidden="true" title="含配图或补充资料">▧</i>}
                </button>
                {details && <button type="button" data-open={row.number}
                  aria-label={'查看第' + row.number + '项的' + row.examples + '条内容'}
                  onClick={() => inspect(row)}>{row.examples} ›</button>}
              </div>
            )
          })}
        </div>
        {expanded && (
          <section className="field-index-points" aria-label="本项内容" ref={popover}>
            <button type="button" onClick={close}>‹ 返回索引</button>
            <ol>
              {items.map((point) => (
                <li key={point.id}><button type="button" data-index-item={point.id} title={point.label}
                  onClick={() => activate({ ...point, mark: expanded.mark })}>{titleRuns(point.label)}</button></li>
              ))}
            </ol>
          </section>
        )}
      </nav>
    </div>
  )
}
