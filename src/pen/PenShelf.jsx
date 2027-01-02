import React, { useState, useLayoutEffect } from 'react'
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react'
import { collections, penCatalog } from './library.js'
import { penImage } from './manual.js'
import { PenStamp } from './PenStamp.jsx'
import { InkPlayback } from './InkPlayback.jsx'
import './penShelf.css'

export const penCount = collections.reduce((total,[,pack])=>total+pack.length,0)

export function PenShelf({query, select, choice, disabled, motion, onPreview}) {
  const perPage = onPreview ? 12 : 6
  const [category, filter] = useState('')
  const [offset, move] = useState(0)
  useLayoutEffect(() => { move(0) }, [query])
  const [picked, pick] = useState(null)
  const [generation, redraw] = useState(0)
  const [error, report] = useState('')
  const found = penCatalog.search(query,category)
  const page = Math.min(offset,Math.max(0,Math.ceil(found.length/perPage)-1))
  const visible = found.slice(page * perPage, (page+1) * perPage)
  const entry = (visible.find(row => row.entry[0] === picked?.id) || visible[0])?.entry
  const choose = row => {
    try {
      const [id,name] = row
      const src = penImage(row)
      if (!src) throw new Error()
      report('')
      pick({id,src})
      redraw(v=>v+1)
      // The enclosing image picker still owns the final confirmation.
      select({src, caption:Array.from(name).slice(0,12).join('')})
    } catch {
      report('这幅画暂时无法转为图片，请重试。')
    }
  }
  useLayoutEffect(()=>{
    if (!onPreview) return
    onPreview(entry ? {entry, generation, src:picked?.id===entry[0] ? picked.src : null} : null)
    return ()=>onPreview(null)
  },[onPreview,entry,picked,generation])
  return <section className="pen-gallery" data-expanded={!!onPreview || undefined} aria-label="逐笔手绘素材">
    <div className="pen-controls">
      <select aria-label="手绘分类" value={category} onChange={e=>{ filter(e.target.value); move(0) }}>
        <option value="">全部手绘</option>
        {collections.map(([name,items])=>items.length>0 &&
          <option key={name} value={name}>{name} · {items.length}</option>)}
      </select>
      <span aria-live="polite">{found.length} 幅</span>
      <span className="pen-pager">
        <button type="button" disabled={!page} aria-label="上一页手绘" onClick={()=>move(page-1)}>
          <ChevronLeft size={15}/></button>
        {found.length > 0 && <small>{page+1} / {Math.ceil(found.length/perPage)}</small>}
        <button type="button" disabled={(page+1)*perPage>=found.length} aria-label="下一页手绘" onClick={()=>move(page+1)}>
          <ChevronRight size={15}/></button>
      </span>
    </div>
    {entry ? <div className="pen-pages">
      {!onPreview && <PenSample key={entry[0]+'-'+generation} entry={entry} motion={motion}/>}
      <div className="pen-grid">
        {visible.map(({entry:row,caption,all})=>
          <button type="button" key={row[0]} title={row[1]+' · '+all.join(' ')}
            aria-label={caption} onClick={()=>choose(row)}
            aria-pressed={row[0]===picked?.id && !!choice && choice===picked.src} disabled={disabled}>
            <PenStamp id={row[0]}/><span>{query.trim() ? caption : row[1]}</span>
          </button>)}
      </div>
    </div> : <p>没有匹配的手绘，换个分类或关键词试试。</p>}
    {error && <p role="alert">{error}</p>}
  </section>
}

export function PenSample({entry, motion, large, generation}) {
  const [replay, again] = useState(0)
  const words = <>
    <b>{entry[1]}</b>
    <small>可搜索　{entry[2].split(' ').slice(0,3).join(' · ')}</small>
  </>
  if (large) return (
    <div className="img-preview pen-sample pen-gallery pen-large">
      <InkPlayback entry={entry} motion={motion !== false} replay={generation}>{words}</InkPlayback>
    </div>
  )
  return (
      <div className="pen-sample">
        <div className="pen-paper" key={entry[0]+'-'+replay} data-playing={motion !== false || undefined}>
          <PenStamp id={entry[0]} />
        </div>
        {words}
        {motion !== false && <button type="button" className="pen-replay" onClick={()=>again(v=>v+1)}>
          <RotateCcw size={13}/>再画一次</button>}
      </div>
  )
}
