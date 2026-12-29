import React, { useState } from 'react'
import { imageProviderName, isImageProvider } from './artProvider.js'
import './fieldArtSlot.css'

export function slotCredit({ artSlot, image, generated, generatedBy }) {
  if (!image || artSlot?.state !== 'ready') return ''
  if (generated || artSlot.kind === 'illustration')
    return (isImageProvider(generatedBy) ? imageProviderName(generatedBy) : 'AI') + ' 示意图'
  return artSlot.credit || '实景照片'
}

// Each source starts behind its own sheet. A cached image, a decoder error
// and a late response all leave the parent button and text in place.
function SlotPaper({ src, credit, pending }) {
  const [decoded, setDecoded] = useState(false)
  const [failed, setFailed] = useState(false)
  return (
    <span className="field-slot-paper" data-loaded={decoded || undefined}>
      <span className="field-slot-wash" aria-hidden="true">
        <svg viewBox="0 0 208 128" fill="none">
          <circle cx="148" cy="37" r="13" fill="var(--f-rebut)" opacity=".42" />
          <g fill="currentColor">
            <path opacity=".09" d="M5 96Q24 94 54 72T91 56Q110 37 118 49L154 75Q164 85 203 87L203 97Z" />
            <path
              opacity=".16"
              d="M7 94Q37 95 63 81Q77 68 86 75T106 83Q130 88 150 73Q165 60 178 77L201 89L201 96Z"
            />
            <path opacity=".22" d="M12 95Q48 78 61 82T92 92Q105 94 122 95L39 98Z" />
          </g>
          <g stroke="currentColor" strokeLinecap="round" opacity=".53">
            <path d="M12 95Q43 79 56 82T96 94M75 81Q84 73 100 84T146 77Q161 65 166 69T194 87" />
            <path d="M26 103l56 -1m12 -2l90 -2m-129 12l54 -1m28 -6l19 1" />
            <path d="M62 39q5 -1 7 4q2 -5 7 -6m6 -9q5 -2 7 3q1 -3 5 -4" strokeWidth="1.6" />
          </g>
        </svg>
        {pending && <span>{pending}</span>}
      </span>
      {src && !failed && (
        <span className="field-slot-print">
          <img
            src={src}
            alt=""
            draggable={false}
            decoding="async"
            onLoad={() => setDecoded(true)}
            onError={() => setFailed(true)}
          />
          <span title={credit}>{credit}</span>
        </span>
      )}
    </span>
  )
}

export function FieldArtSlot({ node }) {
  const { kind, state } = node.artSlot
  const src = state === 'ready' ? node.image : null
  return (
    <span className="field-art-slot" data-art-slot={state} data-art-kind={kind}>
      <SlotPaper
        key={src || 'paper'}
        src={src}
        credit={slotCredit(node)}
        pending={state === 'pending' && (kind === 'photo' ? '选图中' : '绘制中')}
      />
    </span>
  )
}
