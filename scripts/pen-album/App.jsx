import React, { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, ArrowRight, ChevronDown, Search, Shuffle, X } from 'lucide-react'
import { InkPlayback } from '../../src/pen/InkPlayback.jsx'
import { collections, penCatalog } from '../../src/pen/library.js'
import { drawPen } from '../../src/pen/drawing.js'
import './paper.css'

const first = [
  'marginSprinter', 'otterVotesTwice', 'chatterChest', 'tuningForkSplash', 'aquariumTunnel',
  'threadBoundVolume', 'lastSqueeze', 'applePeelCurl', 'giraffeDetour',
  'gustParting', 'tentPitch', 'polarAurora', 'zippedMic', 'dumplingPartners',
  'contextSpread', 'splashBoots', 'missingEvidence', 'clawHug',
  'classroom', 'mirrorPeriscope', 'schoolTrack', 'newtonCradle', 'cucumberRounds', 'gardenSundial',
  'foregoneBird', 'echoCocoon', 'socketTurn',
]
const order = new Map(first.map((id, i) => [id, i]))
const size = 9
const total = collections.reduce((n,[,entries])=>n+entries.length,0)

function name(entry) { return entry[2].split(' ')[0] || entry[1] }
function number(n) { return String(n).padStart(2,'0') }
const Mini = memo(function Mini({entry}) {
  const thumb = useRef(null)
  useLayoutEffect(() => {
    const ctx = thumb.current.getContext('2d')
    ctx.clearRect(0,0,240,210)
    drawPen(ctx,entry)
  },[entry])
  return <canvas ref={thumb} className="thumb" width={240} height={210} aria-hidden="true"/>
})

function Ribbon() {
  return <svg className="ribbon" width="58" height="64" viewBox="0 0 58 64" aria-hidden="true">
    <path fill="currentColor" d="M6 -1 Q8 16 5 61 L28 48 Q43 55 52 61 Q49 30 51 -1 Z"/>
    <g fill="none" stroke="var(--paper)" strokeWidth="1.8" strokeLinecap="round">
      <path d="M12 5 L44 5 M15 38 C19 15 41 12 43 14 C38 28 35 31 21 31 M17 37 L34 21 M32 26 L38 25 M25 32 C38 35 32 38 41 40"/>
    </g>
  </svg>
}

function PageIndex({page,pages,select}) {
  const [typed, setTyped] = useState(number(page+1))
  if (pages < 2) return <span aria-live="polite">{pages ? '01 / 01' : '0 幅画'}</span>
  function submit() {
    const value = Number(typed.normalize('NFKC'))
    if (Number.isInteger(value) && value>=1 && value<=pages && value!==page+1)
      select((value-1)*size)
    setTyped(number(page+1))
  }
  return <span className="page-index">
    <input aria-label="页码" title="输入页码，回车跳转" inputMode="numeric"
      value={typed} maxLength={String(pages).length+1}
      onFocus={e=>e.currentTarget.select()} onChange={e=>setTyped(e.target.value)}
      onKeyDown={e=>{
        if (e.key==='Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); submit() }
        if (e.key==='Escape') setTyped(number(page+1))
      }} onBlur={()=>setTyped(number(page+1))}/>
    <span aria-live="polite"> / {number(pages)}</span>
  </span>
}

function Album() {
  const [term, setTerm] = useState('')
  const [group, setGroup] = useState('')
  const [at, jump] = useState(0)
  const [replay, redraw] = useState(0)
  const input = useRef(null)
  const paper = useRef(null)
  const results = useMemo(() => {
    const list = penCatalog.search(term,group)
    if (!term.trim() && !group) list.sort((a,b)=>
      (order.get(a.entry[0]) ?? first.length) - (order.get(b.entry[0]) ?? first.length))
    return list
  },[term,group])
  const count = results.length
  const index = Math.max(0, Math.min(at,count-1))
  const page = Math.floor(index/size)
  const start = page * size
  const pages = Math.ceil(count / size)
  const active = results[index]
  const change = (query,category) => { setTerm(query); setGroup(category); jump(0) }
  function select(pos) {
    if (pos === index) redraw(n => n+1)
    else jump(pos)
    const sheet = paper.current
    if (sheet && sheet.getBoundingClientRect().top < -24) sheet.scrollIntoView({block:'start'})
  }
  function shuffle() {
    if (count < 2) return
    jump((index+1+Math.floor(Math.random()*(count-1)))%count)
  }
  function onKey(e) {
    if (!count || e.target.closest('input,select') || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return
    const next = ({ ArrowLeft: index-1, ArrowRight: index+1,
      ArrowUp: index-3, ArrowDown: index+3, Home: 0, End: count-1 })[e.key]
    if (!Number.isInteger(next) || next < 0 || next >= count) return
    e.preventDefault()
    jump(next)
    if (e.target.closest('.tiles')) requestAnimationFrame(() =>
      document.querySelector('.tiles [aria-pressed=true]')?.focus({preventScroll:true}))
  }

  return <main onKeyDown={onKey}>
    <header>
      <Ribbon/>
      <h1>织语<span className="separator">·</span>手绘本</h1>
      <small>{total} 幅画</small>
      <button type="button" className="mix" onClick={shuffle} disabled={count < 2}>
        <Shuffle size={16} aria-hidden="true"/> 随机翻一幅
      </button>
    </header>
    <div className="book">
      <section className="leaf large" aria-label="逐笔绘画" ref={paper}>
        {active ? <>
          <div className="legend"><span>{active.name}</span><span>{number(index+1)} / {number(count)}</span></div>
          <InkPlayback entry={active.entry} large replay={replay}>
            <div className="caption" aria-live="polite" aria-atomic="true">
              <h2>{name(active.entry)}</h2>
              <div>{active.entry[1]}</div>
            </div>
          </InkPlayback>
        </> : <div className="blank">
          <p>这一页还空着</p>
          <button type="button" onClick={()=>change('','')}>回到第一页</button>
        </div>}
      </section>
      <section className="leaf small" aria-label="画册目录">
        <div className="tools">
          <label className="search">
            <Search size={17} aria-hidden="true"/>
            <input ref={input} aria-label="搜索手绘" placeholder="搜一搜，像是极光、饺子…" type="text"
              autoComplete="off" maxLength={100} value={term} onChange={e=>change(e.target.value,group)}/>
            {term && <button type="button" aria-label="清空搜索" onClick={()=>{change('',group); input.current.focus()}}>
              <X size={17} aria-hidden="true"/></button>}
          </label>
          <label className="filter">
            <select value={group} onChange={e=>change(term,e.target.value)} aria-label="手绘分类">
              <option value="">全部分类</option>
              {collections.map(([name,rows])=><option key={name} value={name}>{name} · {rows.length}</option>)}
            </select>
            <ChevronDown size={16} aria-hidden="true"/>
          </label>
        </div>
        <div className="tiles">
          {results.slice(start,start+size).map(({entry},i) =>
            <button key={entry[0]} type="button" aria-pressed={start+i===index}
              title={entry[1]} onClick={()=>select(start+i)}>
              <Mini entry={entry}/><span>{name(entry)}</span>
            </button>)}
          {!count && <div className="empty" role="status">没有找到，换个词看看吧</div>}
        </div>
        <nav aria-label="翻页">
          <button type="button" aria-label="上一页" disabled={!page} onClick={()=>select(start-size)}><ArrowLeft size={19}/></button>
          <PageIndex key={page+'-'+pages} page={page} pages={pages} select={select}/>
          <button type="button" aria-label="下一页" disabled={page+1>=pages} onClick={()=>select(start+size)}><ArrowRight size={19}/></button>
        </nav>
      </section>
    </div>
  </main>
}

createRoot(document.getElementById('album')).render(<Album/>)
