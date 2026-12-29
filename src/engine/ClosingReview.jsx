import React, { useLayoutEffect, useMemo, useState } from 'react'
import {
  allowClosing,
  closingDisplay,
  closingSections,
  currentClosing,
  prepareClosing,
  revokeClosing,
} from './closingSummary.js'
import './closingReview.css'

// Do not store this grant in an outline, draft or archive. Selecting a page
// affects only the view. The first frame without the same authority drops
// the page synchronously, before effects run or a late picture can settle.
export function useClosingReview({ graph, projection, shadow, ready, canPresent, view }) {
  const [selected, setSelected] = useState()
  const pages = useMemo(
    () => (ready ? prepareClosing(projection, shadow.current?.rows) : null),
    [ready, projection, shadow],
  )
  const active =
    canPresent && selected && selected.view === view
      ? currentClosing(selected.ticket, pages, projection, shadow.current?.rows, graph)
      : undefined
  const display = useMemo(() => (active ? { ...graph, closing: active } : graph), [graph, active])
  useLayoutEffect(() => {
    if (selected && !active) {
      revokeClosing(selected.ticket)
      setSelected(undefined)
    }
  }, [selected, active])
  useLayoutEffect(() => () => revokeClosing(selected?.ticket), [selected])
  function select(index) {
    if (selected) revokeClosing(selected.ticket)
    const ticket = canPresent && allowClosing(pages, index)
    setSelected(ticket ? { ticket, view } : undefined)
  }
  return { graph: display, pages, active, select, canPresent }
}

export function ClosingPanel({ review, showRecord, mode }) {
  const [index, turn] = useState(0)
  const { pages, active, select, canPresent } = review
  const current = Math.min(index, pages.length - 1)
  const page = pages[current]
  const matches = active?.number === current + 1
  return (
    <details className="closing-review">
      <summary>
        本场回顾 · {pages.length} 页{active ? ' · 已选第 ' + active.number + ' 页' : ''}
      </summary>
      <p className="closing-info">来自已公开的画布。原话与修订记录只在讲者端查看。</p>
      <ol aria-label="本页内容">
        {page.map(({ id, section, text, links }) => (
          <li key={id} data-kind={section}>
            <span>{closingSections[section]}</span>
            <strong>{text}</strong>
            {links.map(({ index: i, role }) => (
              <button key={i} type="button" onClick={() => showRecord(i)}>
                {role} {i + 1}
              </button>
            ))}
          </li>
        ))}
      </ol>
      {pages.length > 1 && (
        <div className="closing-controls">
          <button type="button" disabled={!current} onClick={() => turn(current - 1)}>
            上一页
          </button>
          <span>
            预览 {current + 1} / {pages.length}
          </span>
          <button type="button" disabled={current === pages.length - 1} onClick={() => turn(current + 1)}>
            下一页
          </button>
        </div>
      )}
      {active && <p role="status">已选择第 {active.number} 页。投影重连后请重发本页。</p>}
      {canPresent ? (
        <div className="closing-controls">
          <button type="button" className="closing-present" onClick={() => select(current)}>
            {matches ? '重发本页' : '确认展示第 ' + (current + 1) + ' 页'}
          </button>
          {active && (
            <button type="button" onClick={() => select()}>
              回到画布
            </button>
          )}
        </div>
      ) : (
        <p>{mode === 'preview' ? '仅在讲者端预览。' : '投影已暂停，可在这里核对原话。'}</p>
      )}
    </details>
  )
}

export function ClosingPage({ page }) {
  const words = page.entries.reduce((n, p) => n + p.text.length, 0)
  return (
    <section
      className="closing-display"
      role="region"
      aria-label="本场回顾"
      data-compact={words > 90 || page.entries.some((e) => e.text.length > 50) || undefined}
    >
      <div className="closing-sheet">
        <header>
          <span className="closing-mark" aria-hidden="true">
            <svg
              width="36"
              height="36"
              viewBox="0 0 36 36"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            >
              <path d="M4 7c6-1 10 0 14 3 4-3 8-4 14-3v21c-5-1-10 0-14 2-4-2-8-3-14-2ZM18 10v20M8 13l5 1m-5 4 5 1m9-2 2 2 5-6" />
            </svg>
          </span>
          <h2>本场回顾</h2>
          <span className="closing-counter">
            {String(page.number).padStart(2, '0')} / {String(page.total).padStart(2, '0')}
          </span>
        </header>
        <ol>
          {page.entries.map(({ id, section, text }) => (
            <li key={id} data-kind={section}>
              <span>{closingSections[section]}</span>
              <strong>{text}</strong>
            </li>
          ))}
        </ol>
        <footer>摘自本场已公开的发言与更正</footer>
      </div>
    </section>
  )
}

export { closingDisplay }
