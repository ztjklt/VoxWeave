import React from 'react'
import { ChevronLeft, ChevronRight, Layers, Rotate3d, Undo2 } from 'lucide-react'
import { partRows, subjectView } from './partScore.js'

export function SubjectTools({ shot, change }) {
  const rows = partRows(shot)
  const print = shot.kind === 'print'
  if (!print && !rows.length && !shot.manual) return null
  const choose = (patch) => change(subjectView(shot, patch))
  const total = shot.items?.length || 0
  const previous = rows[0]?.index - 1, next = rows.at(-1)?.index + 1
  return (
    <span className="subject-tools" role="group" aria-label="查看细节" data-guide="">
      {rows.map(({ id, item, y, height, index, selected }) => (
        <button
          key={id}
          type="button"
          className="subject-hotspot"
          aria-pressed={selected}
          data-part={index}
          aria-label={'突出第' + (index + 1) + '项 ' + [item.role, item.value + (item.unit || ''),
            item.label !== item.value && item.label].filter(Boolean).join(' ')}
          onClick={() => choose({ partIndex: selected ? null : index })}
          style={{ top: ((y - height / 2) / 4.24) + '%', height: height / 4.24 + '%' }}
        />
      ))}
      <span className="subject-actions">
        {total > 3 && (
          <>
            <button type="button" disabled={previous < 0} onClick={() => choose({ partIndex: previous })}>
              <ChevronLeft size={16} /> 前面
            </button>
            <button type="button" disabled={next >= total} onClick={() => choose({ partIndex: next })}>
              后面 <ChevronRight size={16} />
            </button>
          </>
        )}
        {print && (
          <>
            <button type="button" onClick={() => choose({ partSide: shot.flip ? 0 : 1, partSplit: false })}>
              <Rotate3d size={17} /> {shot.flip ? '看正面' : '看背面'}
            </button>
            {total > 1 && (
              <button type="button" onClick={() => choose({ partSide: 0, partSplit: !shot.separated })}>
                <Layers size={17} /> {shot.separated ? '收拢' : '分层'}
              </button>
            )}
          </>
        )}
        {shot.manual && (
          <button type="button" onClick={() => change(null)}>
            <Undo2 size={16} /> 跟随
          </button>
        )}
      </span>
    </span>
  )
}
