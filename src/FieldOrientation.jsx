import React from 'react'
import './fieldOrientation.css'

export function FieldOrientation({ orientation, rows, api, interactive, dark, mode, style }) {
  const reading = mode === 'reading'
  const target = reading ? '完整画布' : '分栏阅读'
  return (
    <div className="field-orientation" aria-label="全图定位" data-night={dark || undefined} style={style}>
      {['current', 'previous'].map((key) => {
        const part = orientation[key]
        if (!part) return null
        const current = key === 'current'
        // Titles in the directory remain stable. A later point in the same
        // chapter can have different wording, so link both by chapter.
        const row = rows?.find((entry) => entry[key])
        const title = row?.locatorLabel && row.label === part.title ? row.locatorLabel : part.title
        const number = row?.chapterNumber ?? row?.number
        const origin = row?.[key + 'Excerpt']
        const excerpt = Number(origin) === number ? undefined : origin
        const label = (current ? '当前话题' : '上一论点') + (number ? ' · ' + String(number).padStart(2, '0') : '')
        return (
          <button key={key} type="button" data-guide={part.id} data-mark={key} data-guide-number={number}
            title={excerpt ? label + ' · 片段 ' + excerpt + ' · ' + part.label : part.label} tabIndex={interactive ? 0 : -1} disabled={!interactive}
            onClick={() => interactive && api.current?.focus(part.id)}>
            <span>
              <span>{label}{excerpt && <small className="guide-excerpt">片段 {excerpt}</small>}</span>
            </span>
            <strong>{title}</strong>
          </button>
        )
      })}
      {mode && (
        <button type="button" className="field-map-switch" aria-label={target} aria-keyshortcuts="M"
          title={reading ? '完整画布 · 保留所有正文，可继续缩放 · M' : '分栏阅读 · 内容密集时显示话题索引 · M'}
          onClick={() => api.current?.switchOverview()}>
          <small>{reading ? '分栏阅读' : '完整画布'}</small>
          <b>{target} ↔</b>
        </button>
      )}
    </div>
  )
}
