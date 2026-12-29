import React, { useMemo } from 'react'
import { MonitorPlay } from 'lucide-react'
import { localSpeakerCue, speakerCueIndex } from './localSpeakerCue.js'
import './speakerNotes.css'

// Only the presenter sees this hint. The folded summary deliberately omits
// document text. Expanding it does not change the canvas or scroll the notes.
export function SpeakerNotes({ doc, row, previous, open }) {
  const index = useMemo(() => speakerCueIndex(doc), [doc])
  const cue = useMemo(() => localSpeakerCue(index, row, previous), [index, row, previous])
  const content = (
    <>
      {doc.outline && <p>{doc.outline}</p>}
      {!!doc.cards.length && (
        <ol>
          {doc.cards.map(({ id, title, keywords }, i) => (
            <li key={id}>
              {title || '图片 ' + (i + 1)}
              {keywords && <small> · {keywords}</small>}
            </li>
          ))}
        </ol>
      )}
    </>
  )
  return (
    <details className="pd-cues">
      <summary>
        讲者提词 · 仅自己可见
        {cue && (
          <span className="pd-related">
            相关 · 第 {cue.page || cue.number} {cue.page ? '页' : '节'}
          </span>
        )}
      </summary>
      {cue && (
        <aside className="pd-related-note" aria-label="相关资料">
          <strong>{cue.title}</strong>
          {cue.text && <span>{cue.text}</span>}
        </aside>
      )}
      <div>
        {cue ? (
          <details>
            <summary>查看全部提词</summary>
            {content}
          </details>
        ) : (
          content
        )}
      </div>
      <button type="button" onClick={open}>
        <MonitorPlay size={14} />
        {doc.cards.length ? '选择原图或编辑提词' : '编辑备用文档'}
      </button>
    </details>
  )
}
