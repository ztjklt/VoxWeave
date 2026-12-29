import React, { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, GalleryVerticalEnd, Radio, Search, X } from 'lucide-react'
import { ModalLayer } from '../ModalLayer.jsx'
import { recoverSectionBookmark } from '../fieldBookmark.js'
import { heldSection, sectionGraph, sectionIndex, sectionSelection } from './longSession.js'
import { AtlasDialog, SourceButton } from './SessionAtlas.jsx'
import './sessionSections.css'

// Keep only structural addresses between renders, never a previous graph or
// slide contents. Even a held selection is reconstructed after redaction.
export function useSessionSections({ graph, projection, shadow, bookmark, paused, pinned, enabled }) {
  const id = projection?.sessionId
  const [selection, select] = useState()
  const last = useRef()
  const index = useMemo(
    () => enabled && id ? sectionIndex(graph, projection, shadow.current?.rows) : undefined,
    [graph, projection, shadow, enabled, id],
  )
  const before = id && last.current?.id === id ? last.current : null
  const scope = useMemo(() => ({}), [graph, id, index?.partition])
  const selected = sectionSelection(selection, id, scope)
  const recovered = !selected && recoverSectionBookmark(
    bookmark, index, projection, (number) => sectionGraph(graph, index, number),
  )
  const target = selected ? selected.anchor : recovered?.section || (bookmark?.id === id && bookmark?.section)
  const requested = index?.byAnchor.get(target)
  const manual = requested != null || selected?.number != null && !target && !!index?.pages[selected.number]
  const frozen = paused && (!before || selected === before.selection)
  const old = index?.byAnchor.get(before?.anchor)
  const number = manual ? (requested ?? selected.number)
    : frozen ? heldSection(graph, index, before, pinned)
    : index?.latest
  const page = index?.pages[number]
  const back = index?.byAnchor.get(old != null && old !== number ? before.anchor : before?.back)
  const prior = back !== number ? index?.pages[back]?.anchor : undefined
  // Protecting a selection rebuilds the private source index. Its fresh
  // addresses still drive navigation above. Rebuilding an identical public
  // section on Escape would re-pack the sheet around the old viewport.
  // A grant, edit, new image or new order replaces the graph or partition.
  const part = useMemo(() => sectionGraph(graph, index, number), [graph, id, index?.partition, number])
  useLayoutEffect(() => {
    last.current = page && { id, anchor: page.anchor, number, back: prior, selection: selected }
    if (selection && (!id || !selected || !page || (target && requested == null))) select(undefined)
    else if (page && target && requested != null && !selected) select({ id, anchor: target })
  }, [id, page, number, prior, selected, selection, target, requested])
  if (!page) return { graph }
  const go = (next) => {
    const item = index.pages[next]
    if (item) select({ id, anchor: item.anchor, number: item.index, ...(!item.anchor && { scope }) })
  }
  const section = {
    index: number, total: index.pages.length, latest: index.latest,
    live: !manual && !paused && number === index.latest, manual,
    anchor: page.anchor, pages: index.overview, back: prior ? back : undefined,
    ...(recovered && { recovered }),
    go, previous: () => go(number - 1), next: () => go(number + 1),
    follow: () => select({ id }),
  }
  return { graph: part, section }
}

function PageStrip({ counts }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 192 25" preserveAspectRatio="none" className="session-strip">
      {counts.map((n, i) => {
        const h = Math.min(23, 4 + n * 3)
        return <rect key={i} x={i * 4} y={24 - h} width="2.5" height={h} rx="1.25" />
      })}
    </svg>
  )
}

function Directory({ section, close, blocked, access }) {
  const [query, type] = useState('')
  const current = useRef()
  const { index, total, latest, back } = section
  const value = query.normalize('NFKC').trim().toLowerCase()
  const visible = section.pages.filter((page) =>
    !value || page.text.normalize('NFKC').toLowerCase().includes(value))
  useLayoutEffect(() => {
    if (!value) current.current?.scrollIntoView({ block: 'nearest' })
  }, [value, index])
  const choose = (fn) => {
    if (blocked) return
    close()
    fn()
  }
  return (
    <ModalLayer label="整场目录" close={close} className="veil session-sections">
      <section className="session-directory" onKeyDown={(event) => event.stopPropagation()}>
        <header>
          <h2>整场目录</h2>
          <span>共 {total} 段 · 仅讲者可见</span>
          <button type="button" aria-label="关闭全场分段" onClick={close}><X size={20} /></button>
        </header>
        <label className="session-find">
          <Search size={16} aria-hidden />
          <input data-initial-focus="" type="search" aria-label="查找已公开的内容"
            placeholder="查找已公开的内容" maxLength={96} value={query} onChange={(e) => type(e.target.value)} />
        </label>
        <p>选段会切换投影画面，后续发言继续记录。按 [ 或 ] 换段，0 看本段全图，G 回现场。</p>
        <div className="session-grid">
          {visible.map((page) => {
            const active = index === page.index
            const match = value && page.text.split('\n').find((s) => s.normalize('NFKC').toLowerCase().includes(value))
            return <button type="button" key={page.anchor ?? page.index} ref={active ? current : undefined}
              aria-current={active ? 'page' : undefined} disabled={blocked} onClick={() => choose(() => section.go(page.index))}>
              <span>第 {page.index + 1} 段
                {active && <b>当前</b>}
                {back === page.index && <b>上次</b>}
                {latest === page.index && <b>现场</b>}
              </span>
              <strong>{match || page.title}</strong>
              <PageStrip counts={page.preview} />
              <small>{page.preview.length} 个话题 · {page.count} 个要点</small>
              {page.related.length > 0 && <small>关联第 {page.related.map((i) => i + 1).join('、')} 段</small>}
            </button>
          })}
          {!visible.length && <p role="status">没有找到匹配的已公开内容。</p>}
        </div>
        <footer>
          <button type="button" aria-label="上一段" disabled={blocked || index === 0}
            onClick={() => choose(section.previous)}><ChevronLeft size={18} /></button>
          <button type="button" aria-label="下一段" disabled={blocked || index + 1 === total}
            onClick={() => choose(section.next)}><ChevronRight size={18} /></button>
          {back != null && <button type="button" disabled={blocked} onClick={() => choose(() => section.go(back))}>
            回第 {back + 1} 段
          </button>}
          {access?.enabled && (
            <button className="session-preview" type="button" disabled={blocked || access.locked}
              onClick={() => access.open('preview')}>预览整场概览</button>
          )}
          <button className="session-now" type="button" disabled={blocked} onClick={() => choose(section.follow)}>
            <Radio size={16} />跟随现场
          </button>
        </footer>
      </section>
    </ModalLayer>
  )
}

export function SessionSections({ section, blocked = false, access }) {
  const [local, setOpen] = useState(false)
  useLayoutEffect(() => { if (!section && local) setOpen(false) }, [section, local])
  const open = access ? access.mode === 'directory' : local
  const show = () => access ? access.open('directory') : setOpen(true)
  const close = access ? access.close : () => setOpen(false)
  if (!section) return null
  const label = '全场分段，当前第 ' + (section.index + 1) + ' 段，共 ' + section.total + ' 段'
  return (
    <>
      <button type="button" className="dock session-select" aria-haspopup="dialog" aria-expanded={open}
        aria-label={label} title={access ? '整场目录 · O' : label} onClick={show}
        aria-keyshortcuts={access ? 'O' : undefined} data-away={!section.live}>
        <GalleryVerticalEnd size={16} aria-hidden />
        <span>{section.manual ? '回看' : '整场'} {section.index + 1}/{section.total}</span>
      </button>
      {access?.enabled && <SourceButton access={access} />}
      {access && <AtlasDialog access={access} />}
      {open && createPortal(
        <Directory section={section} blocked={blocked} close={close} access={access} />, document.body,
      )}
    </>
  )
}
