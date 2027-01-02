import React, { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BookOpenText, ChevronLeft, ChevronRight, GalleryVerticalEnd, Radio, Search, X } from 'lucide-react'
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

const titlePreview = (value = '') => {
  const letters = Array.from(value)
  return letters.length > 36 ? letters.slice(0, 35).join('') + '…' : value
}

function Citations({ result, offset, turn }) {
  const { total, entries, previous, next } = result
  if (!total) return <p role="status">暂时没有可逐字核对的公开原话。</p>
  return (
    <section className="session-citations" aria-label="公开原话">
      <div>
        <span role="status">第 {offset + 1}–{offset + entries.length} 处，共 {total} 处</span>
        {(previous != null || next != null) && <>
          <button type="button" disabled={previous == null} onClick={() => turn(previous)}
            aria-label="上一组原话"><ChevronLeft size={16} /></button>
          <button type="button" disabled={next == null} onClick={() => turn(next)}
            aria-label="下一组原话"><ChevronRight size={16} /></button>
        </>}
      </div>
      <ol>
        {entries.map(({ page, number, whole, text, correction }, i) => (
          <li key={offset + i}>
            {correction && <strong>更正结果 · {correction}</strong>}
            <small>第 {page} 段 · 第 {number} 条发言 · {whole ? '原句' : '已公开片段'}</small>
            <blockquote>{text}</blockquote>
          </li>
        ))}
      </ol>
    </section>
  )
}

function Directory({ section, close, blocked, access }) {
  const [query, type] = useState('')
  const [choice, pick] = useState(null)
  const current = useRef()
  const search = useRef()
  const list = useRef()
  const { index, total, latest, back } = section
  const directory = blocked ? null : access?.directory
  // Only a page number and the user's filter survive between clicks. A
  // revision, source replacement or revoked grant clears the old address.
  const active = directory && choice?.stamp === directory.stamp ? choice : null
  const page = active?.page
  const offset = active?.offset ?? 0
  const local = page != null
  const filter = local ? active.query : query
  const value = filter.normalize('NFKC').trim().toLowerCase()
  const result = (local || value) && directory
    ? directory.find({ page, query: filter, offset })
    : null
  const visible = local || blocked ? [] : section.pages.filter((part) =>
    !value || part.text.normalize('NFKC').toLowerCase().includes(value))
  useLayoutEffect(() => {
    if (!value && !local) current.current?.scrollIntoView({ block: 'nearest' })
    else if (list.current) list.current.scrollTop = 0
  }, [value, index, page, offset])
  useLayoutEffect(() => {
    if (choice && !active) pick(null)
    if (blocked && query) type('')
  }, [active, choice, blocked, query])
  useLayoutEffect(() => {
    search.current?.focus({ preventScroll: true })
  }, [page])
  const choose = (fn) => {
    if (blocked) return
    close()
    fn()
  }
  const edit = (next) => {
    if (local) pick({ ...active, query: next, offset: 0 })
    else {
      type(next)
      pick(null)
    }
  }
  const switchLabel = number => (access?.connected ? '切换投影至第 ' : '本机查看第 ') + (number + 1) + ' 段'
  const placeholder = local ? '查找第 ' + (page + 1) + ' 段原话' : '查找已公开的内容'
  return (
    <ModalLayer label="整场目录" close={close} className="veil session-sections">
      <section className="session-directory" onKeyDown={(event) => event.stopPropagation()}>
        <header>
          <h2>{local ? '第 ' + (page + 1) + ' 段原话' : '整场目录'}</h2>
          <span>当前第 {index + 1} 段 · 共 {total} 段 · 仅讲者可见</span>
          <button type="button" aria-label="关闭全场分段" onClick={close}><X size={20} /></button>
        </header>
        <label className="session-find">
          <Search size={16} aria-hidden />
          <input ref={search} data-initial-focus="" type="search" aria-label={placeholder}
            placeholder={placeholder} maxLength={96} value={blocked ? '' : filter}
            disabled={blocked} onChange={(e) => edit(e.target.value)} />
        </label>
        <p>
          {local ? '只列出可核对的公开原话。查阅和翻页不会切换投影。'
            : access?.connected ? '查原话不会切换投影。点段卡或跟随现场将切换投影。'
            : '查原话只在这里显示，点段卡可切换本机画布。'}
          {!local && <span className="session-keys"> 关闭目录后按 [ 或 ] 换段，0 看本段全图，G 回现场。</span>}
        </p>
        <div className="session-list" ref={list}>
          {result && (local || result.total > 0) &&
            <Citations result={result} offset={offset}
              turn={next => pick({ ...active, stamp: directory.stamp, offset: next })} />}
          {local && !result && <p role="status">内容已变化，请返回目录重新查找。</p>}
          {!local && <div className="session-grid">
            {visible.map((part) => {
              const here = index === part.index
              return <div className="session-entry" key={part.anchor ?? part.index}>
                <button type="button" ref={here ? current : undefined}
                  aria-current={here ? 'page' : undefined} disabled={blocked}
                  title={switchLabel(part.index)}
                  onClick={() => choose(() => section.go(part.index))}>
                  <span>第 {part.index + 1} 段
                    {here && <b>当前</b>}
                    {back === part.index && <b>上次</b>}
                    {latest === part.index && <b>现场</b>}
                  </span>
                  <strong>{titlePreview(part.title)}</strong>
                  <PageStrip counts={part.preview} />
                  <small>{part.preview.length} 个话题 · {part.count} 个要点</small>
                  {part.related.length > 0 && <small>关联第 {part.related.map((i) => i + 1).join('、')} 段</small>}
                </button>
                {directory && <button type="button" className="session-lookup"
                  aria-label={'查第 ' + (part.index + 1) + ' 段原话'}
                  onClick={() => pick({ stamp: directory.stamp, page: part.index, query: '' })}>
                  <BookOpenText size={15} aria-hidden />查原话
                </button>}
              </div>
            })}
            {!visible.length && <p role="status">{blocked
              ? '暂时无法查阅。请先恢复画布显示。' : '没有找到匹配的已公开内容。'}</p>}
          </div>}
        </div>
        <footer>
          {local ? <>
            <button type="button" onClick={() => pick(null)}>返回整场目录</button>
            <button type="button" disabled={blocked} onClick={() => choose(() => section.go(page))}>
              {switchLabel(page)}
            </button>
          </> : <>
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
          </>}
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
  const close = access ? access.dismiss : () => setOpen(false)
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
