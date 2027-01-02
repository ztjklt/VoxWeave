import React from 'react'
import './spokenType.css'

function TextRows({ block }) {
  return <span className="ms-type-row" style={{fontSize:block.font}}>
    {block.rows.map((line,i)=><span key={i}>{line}</span>)}
  </span>
}

function Query({ phrase, mark }) {
  return <>
    <TextRows block={phrase}/>
    <span className="ms-query-mark">{mark}
      <svg viewBox="0 0 112 148" aria-hidden="true" fill="none" className="ms-letter-strokes">
        <path d="M22 118C-7 92 5 36 33 15S95 13 105 48C116 93 83 133 49 136C30 137 18 122 19 109"
          pathLength="1" className="ms-rule" stroke="#6a957d" strokeWidth="2.2" strokeLinecap="round"/>
        <path d="M7 95C24 140 58 134 80 117" pathLength="1" className="ms-rule"
          stroke="#a04829" strokeWidth="2.2" strokeLinecap="round"/>
      </svg>
    </span>
  </>
}

function ClauseMarks({ kind }) {
  const two = kind === 'parallel' || kind === 'contrast'
  const run = kind === 'sequence'
  const turn = kind === 'turn'
  return <svg viewBox="0 0 74 164" preserveAspectRatio="none" fill="none"
    aria-hidden="true" className="ms-letter-strokes">
    <g strokeLinecap="round" strokeLinejoin="round" strokeWidth="3.25">
      {two ? <>
        <path d="M58 30 Q38 27 17 33 L18 49" stroke="#3a6a59" pathLength="1" className="ms-rule"/>
        <path d="M58 124 Q43 128 17 125 L16 139" stroke="#a84b30" pathLength="1" className="ms-rule"/>
      </> : <>
        <path d={turn ? 'M58 32 C7 26 6 71 33 80 S35 116 17 134 Q36 127 54 131' :
          run ? 'M24 39 Q21 119 29 128 L53 128' :
            'M38 32 C6 47 11 115 46 130'} pathLength="1" className="ms-rule" stroke="#487261"/>
        <path d={turn ? 'M45 122 L58 132 L41 138' : run ? 'M43 117 L56 128 L43 137' :
          'M39 114 L49 131 L30 134'} pathLength="1" className="ms-rule" stroke="#a74c2a"/>
        <circle cx={turn ? 58 : run ? 24 : 38} cy={run ? 39 : 32} r="4.4" fill="#3a6654"/>
      </>}
    </g>
  </svg>
}

export function SpokenType({shot, face}) {
  const question = face.kind === 'question'
  return <span className="ms-score ms-spoken-type" data-rhetoric={face.kind}
    data-spot={shot.node.id} data-origin={shot.parent.id} aria-hidden="true">
    {question ? <Query {...face}/> : <>
      <ClauseMarks kind={face.kind}/>
      <span className="ms-type-pair">
        <TextRows block={face.first}/>
        <TextRows block={face.last}/>
      </span>
    </>}
  </span>
}
