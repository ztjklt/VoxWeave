import React, { useState } from 'react'
import { BookOpen, Images, ChevronRight } from 'lucide-react'
import { routeDefaults } from './ai.js'
import { Illustrate } from './Illustrate.jsx'
import { launchArt } from './presentation.js'
import './artModes.css'

// The choice belongs to this form. Sample and archive launchers bypass it.
export function useArtChoice(status, visuals) {
  const [tab, select] = useState('')
  const [library, setLibrary] = useState()
  const [doc, setDoc] = useState()
  const [prepared, activate] = useState(false)
  const art = routeDefaults(status || {}).art
  const canDraw = !!status?.openai && art !== 'local'
  const options = launchArt(prepared ? { presentation: doc } : library, canDraw)
  const buttons = (
    <div className="art-modes" role="group" aria-label="配图方式">
      <button type="button" aria-pressed={!prepared} onClick={() => select('library')}>
        <Images size={16} /> 即兴配图 <ChevronRight size={13} />
      </button>
      <button type="button" aria-pressed={prepared} onClick={() => select('presentation')}>
        <BookOpen size={16} /> 备用文档 <ChevronRight size={13} />
      </button>
      <small>
        {prepared
          ? doc.cards.length + ' 张原图 · 本机匹配'
          : options.startArtLimit
            ? '素材优先 · GPT 最多 ' + options.startArtLimit + ' 次，按量计费'
            : options.autoArt === false
              ? '自动配图已关闭'
              : '素材库 · GPT 补图未开启'}
      </small>
    </div>
  )
  const dialog = tab && (
    <Illustrate
      preparing
      initialTab={tab}
      visuals={visuals}
      session={{ ...library, outline: [], records: [], title: '' }}
      services={art === 'local' ? [] : ['openai', 'gemini'].filter((id) => status?.[id])}
      presentation={doc}
      saveDoc={(value) => {
        setDoc(value)
        activate(true)
        // Returning to spontaneous illustration requires a fresh opt-in.
        setLibrary((old) => old && { ...old, artLimit: 0 })
        select('')
      }}
      setLibrary={(library, autoArt, artLimit) => {
        setLibrary({ library, autoArt, artLimit })
        activate(false)
        select('')
      }}
      close={() => select('')}
    />
  )
  return { options, prepared, buttons, dialog }
}
