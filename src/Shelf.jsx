import React, { useState } from 'react'
import { PenShelf, penCount } from './pen/PenShelf.jsx'
import { Check, Brush } from 'lucide-react'
import { houseArt } from './editorial.js'
import { Artwork, isGif } from './Media.jsx'
import { searchShelf } from './assetSearch.js'
import { usageFor } from './assetMemory.js'

export function Shelf({ visuals, choice, select, library = [], disabled, session, placement, topicId, onPreview }) {
  const [pen, showPen] = useState(false)
  const [search, filter] = useState('')
  const items = searchShelf([...library, ...houseArt], search, {
    theme: visuals?.theme,
    placement,
    topicId,
    history: session?.artHistory,
  })
  return (
    <div className="local-shelf">
      <div className="shelf-tools">
        <button type="button" aria-pressed={!pen} onClick={()=>showPen(false)}>
          本地素材<small>{library.length + houseArt.length}</small>
        </button>
        <button type="button" aria-pressed={pen} onClick={()=>showPen(true)}>
          <Brush size={14}/>手绘<small>{penCount}</small>
        </button>
        <input
          type="search"
          placeholder={pen ? '搜索手绘或情绪' : '按主题查找'}
          aria-label="搜索本地素材"
          value={search}
          onChange={(e) => filter(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault()
          }}
        />
      </div>
      {pen ? <PenShelf query={search} select={select} choice={choice}
        disabled={disabled} motion={visuals?.motion} onPreview={onPreview}/> : <div className="shelf-grid">
        {items.map((a, i) => {
          const uses = usageFor(session, a.src).length
          return (
            <button
              key={i}
              type="button"
              disabled={disabled}
              aria-pressed={a.src === choice}
              title={[a.style, ...a.tags, uses && '本场用过 ' + uses + ' 处'].filter(Boolean).join(' · ')}
              onClick={() => select({ src: a.src, caption: a.caption })}
            >
              <Artwork visuals={visuals} alt="" src={a.src} />
              {isGif(a.src) || uses ? (
                <small>{[isGif(a.src) && 'GIF', uses && '本场已用'].filter(Boolean).join(' · ')}</small>
              ) : null}
              <span>{a.caption}</span>
              {a.src === choice && <Check size={15} />}
            </button>
          )
        })}
        {!items.length && <p>没有匹配的图片，试试「河岸」或「骑行」。</p>}
      </div>}
    </div>
  )
}
