import React from 'react'
import './measurePair.css'

// One accessible button and one verbatim utterance in the document.
// The column break stands for the comma. Never display a hanging comma
// as an otherwise empty third line. Keep the units on the figure.
export function MeasurePair({shot}) {
  const { cells, amountSize, labelSize, compactLead } = shot.measures
  const entries = cells.map(c => {
    const rest = c.after.replace(/[。.!！,，；;、]$/u,'')
    return { ...c, rest, stop: c.after.slice(rest.length) }
  })
  const header = !compactLead && entries.some(c => c.before.trim())
  const footer = entries.some(c => c.rest)
  return <span className="ms-score ms-ledger" data-labels={shot.measures.labelsOnly || undefined} data-spot={shot.node.id} data-origin={shot.parent.id}
    aria-hidden="true" style={{ '--amount-size': amountSize + 'px', '--label-size': labelSize + 'px' }}>
    {entries.map(({before, digits, space, unit, rest, stop}, index) => (
      <span className="ms-entry" key={index}>
        {header && <span className="ms-entry-lead">{before}</span>}
        <span className="ms-entry-value">
          {compactLead && <span className="ms-counter">{before}</span>}
          {digits}<span>{space}{unit}{compactLead && '的'}</span>
        </span>
        {footer && <span className="ms-entry-rest">{compactLead ? rest.slice(1) : rest}</span>}
        {stop && <span hidden>{stop}</span>}
      </span>
    ))}
    <svg viewBox="0 0 640 300" className="ms-letter-strokes" fill="none" aria-hidden="true">
      <path d="M320 42 Q319 152 321 258" stroke="#426956" strokeWidth="1.5" strokeDasharray="2 7" opacity=".58"/>
      <path d="m320 12 3 9 -3 8 -3 -8z M320 271l3 8 -3 9 -3 -9z" fill="#aa5a3e"/>
      <g strokeLinecap="round">
        <path className="ms-rule" d="M77 263 Q137 258 241 262" pathLength="1" stroke="#396858" strokeWidth="3.1"/>
        <path className="ms-rule" d="M402 264 Q510 258 565 262" pathLength="1" stroke="#ab4e2f" strokeWidth="3.1"/>
      </g>
    </svg>
  </span>
}
