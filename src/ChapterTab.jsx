import React from 'react'
import './chapterTab.css'

// Loose brush outline, two fine tails and a single dry stroke. The outline
// meets the actual end of the connector, even in a mirrored column.
export function ChapterTab({ tab: { number, head, size, reverse } }) {
  return (
    <span className="chapter-tab" data-reverse={reverse || undefined} data-plain={!head || undefined}
      aria-hidden="true">
      <span className="chapter-seal">
        <svg viewBox="0 0 72 72" fill="none">
          <path d="M10 19Q20 3 35 5C57 4 69 15 69 36C68 58 54 67 36 67Q4 65 5 38Q4 29 11 17Z"
            fill="currentColor" opacity=".069"/>
          <path d="M10 20C19 2 47 2 60 15C78 36 61 63 41 66Q17 69 8 49C2 36 5 21 20 12Q28 7 40 7"
            className="heading-stroke" pathLength="1" stroke="currentColor" strokeLinecap="round" strokeWidth="1.6"/>
          <path d="M28 68C12 64 3 48 4 35M37 4Q56 3 65 18M67 46Q65 57 53 63"
            className="heading-stroke" pathLength="1" stroke="currentColor" strokeWidth=".8"/>
          <path d="M7 25Q13 5 40 5Q15 10 7 31Z" fill="currentColor"/>
        </svg>
        <span style={{ fontSize: (number.length > 3 ? 19 : number.length === 3 ? 24 : 32) + 'px' }}>
          {number}
        </span>
      </span>
      {head ? <span className="chapter-ink" style={{ fontSize: size }}>{head}</span> : (
        <svg className="chapter-ridge" viewBox="0 0 102 50" fill="none">
          <path d="M1 27Q9 30 21 23L37 14Q42 10 46 15L57 22Q66 28 72 24L83 20L96 26H1Z"
            fill="currentColor" opacity=".1" />
          <path d="M1 27Q12 29 31 24L44 20Q47 19 52 21Q62 27 71 25L85 24L102 26"
            className="heading-stroke" pathLength="1" stroke="currentColor" strokeWidth="1.4"/>
          <path d="M7 31L59 30M36 34L86 32M45 38L70 36M25 11q3-2 6 2q1-4 5-4"
            className="heading-stroke" pathLength="1" stroke="currentColor" opacity=".7"/>
          <circle cx="67" cy="12" r="6" fill="#b75131" opacity=".8"/>
        </svg>
      )}
    </span>
  )
}
