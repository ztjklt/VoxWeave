import React, { useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { BookOpenText, ChevronLeft, Radio, X } from 'lucide-react'
import { ModalLayer } from '../ModalLayer.jsx'
import './sessionAtlas.css'

const range = (from,to) => '第 ' + from + (to === from ? '' : '–' + to) + ' 段'
function Spot({ name, value }) {
  return (
    <div className="atlas-spot">
      <small>{name}</small>
      <strong>{value.title || '第 ' + value.topic + ' 个话题'}</strong>
      <span>第 {value.page} 段{value.title && ' · 段内话题 ' + value.topic}</span>
    </div>
  )
}
function Diagram({ card }) {
  const { here, prior, groups, live, total } = card
  const most = Math.max(...groups.map(g => g.topics))
  return (
    <article className="atlas-paper" aria-label="整场概览">
      <header>
        <h2>整场概览</h2>
        <span>共 {total} 段</span>
        <em><Radio aria-hidden size="1.1em" />现场 · 第 {live} 段</em>
      </header>
      <ol data-pages={groups.length}>
        {groups.map(g=>{
          const inside = p => p && p.page >= g.from && p.page <= g.to
          return (
            <li key={g.from} data-current={inside(here) || undefined} data-prior={inside(prior) || undefined}
              style={{ '--topic-share': (g.topics / most * 100) + '%' }}>
              <div>
                <b>{range(g.from,g.to)}</b>
                {inside(here) && <span>当前</span>}
                {inside(prior) && <span>上次</span>}
              </div>
              {g.title && <strong>{inside(here) || inside(prior) ? g.title : '含 ' + g.title}</strong>}
              <small>{g.topics} 个话题 · {g.notes} 个要点</small>
            </li>
          )
        })}
      </ol>
      <footer>
        <Spot value={here} name="当前" />
        {prior && <Spot value={prior} name="上次" />}
      </footer>
    </article>
  )
}

// The actual camera remains mounted beneath this temporary index. Neither
// hidden canvas controls nor the presenter dialog should receive pointer or
// keyboard input through it. The existing QR and caption layers stay separate.
export function ProjectedAtlas({ card, audience, close, follow, captions }) {
  const host = useRef()
  useLayoutEffect(() => {
    const panel=host.current
    const siblings=[...panel.parentElement.children].filter(node=>node!==panel&&
      !node.matches('.map-join,.voice-caption')&&!node.inert)
    for (const node of siblings) node.inert=true
    if (!audience) panel.querySelector('button')?.focus({preventScroll:true})
    // The speaker's floating controls can wrap when the window narrows or
    // zoom increases. Keep both return buttons above the actual last row.
    // Observe the dock separately so recording controls remain usable and
    // its size or position never goes to the audience.
    const dock = !audience && panel.closest('.viewport')?.querySelector('.stage-controls')
    let observer
    if (dock) {
      const measure = () => {
        const overlap = panel.getBoundingClientRect().bottom - dock.getBoundingClientRect().top
        panel.style.setProperty('--atlas-control-clearance', Math.max(0, Math.ceil(overlap) + 8) + 'px')
      }
      observer = new ResizeObserver(measure)
      observer.observe(dock)
      observer.observe(panel.parentElement)
      measure()
    }
    return () => {
      observer?.disconnect()
      panel.style.removeProperty('--atlas-control-clearance')
      for (const node of siblings) node.inert=false
    }
  }, [audience])
  return (
    <div ref={host} className="atlas-showing" data-captions={captions||undefined}
      data-local={!audience||undefined}>
      <div className="atlas-area"><Diagram card={card} /></div>
      {!audience && (
        <div className="atlas-actions">
          <button type="button" aria-keyshortcuts="Escape" onClick={close}>
            <ChevronLeft aria-hidden size={16}/>回到本段 <kbd>Esc</kbd>
          </button>
          <button type="button" aria-keyshortcuts="G" onClick={follow}>
            <Radio aria-hidden size={16}/>跟随现场 <kbd>G</kbd>
          </button>
        </div>
      )}
      {captions && <div className="atlas-voice-lane" />}
    </div>
  )
}

export function SourceButton({ access }) {
  return (
    <button type="button" className="session-origin dock" aria-label="查原话"
      aria-keyshortcuts="R" aria-haspopup="dialog" title="查原话 · R"
      disabled={access.locked} onClick={()=>access.open('evidence')}>
      <BookOpenText aria-hidden size={16}/><span>查原话</span>
    </button>
  )
}

export function AtlasDialog({ access }) {
  const { dismiss: close, mode, quote, connected, preview }=access
  if (mode !== 'preview' && mode !== 'evidence') return null
  const proof = mode==='evidence'
  const label = proof ? '查原话' : '预览整场概览'
  return createPortal(
    <ModalLayer label={label} close={close} className="veil atlas-modal">
      <section className={proof?'atlas-proof':'atlas-preview'}>
        <header>
          <h2>{label}</h2>
          <span>仅讲者可见</span>
          <button type="button" data-initial-focus="" aria-label="关闭" onClick={close}>
            <X aria-hidden size={20}/>
          </button>
        </header>
        {proof ? quote ? <>
          <div className="atlas-source">第 {quote.number} 条发言 · {quote.whole?'原句':'原句中已公开的部分'}</div>
          <blockquote>{quote.text}</blockquote>
          <p>按 Esc 回到刚才的位置。</p>
        </> : <p role="status">此处没有可核对的单条公开原话。可以回到本段，选择一条已有原文的要点。</p>
        : <>
          {preview ? <div className="atlas-area"><Diagram card={preview}/></div>
            : <p role="status">当前位置无法核实。请回到本段选择一个已公开的话题。</p>}
          {preview && <p>{connected?'确认后，投影显示上方的段落索引。':'当前未连接投影，可在本机展示。'}段落变化或撤下内容时会关闭概览。</p>}
          <footer className="atlas-actions">
            <button type="button" onClick={()=>access.open('directory')}>返回整场目录</button>
            <button type="button" className="atlas-send" disabled={!preview} onClick={access.publish}>
              {connected?'在投影展示整场概览':'在本机展示整场概览'}
            </button>
          </footer>
        </>}
      </section>
    </ModalLayer>,document.body,
  )
}
