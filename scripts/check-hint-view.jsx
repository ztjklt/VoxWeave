// 02c. Render the real presenter components to static markup.
// Synthetic terms only. No browser, microphone, model or live connection.
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { LiveTerms } from '../src/LaunchReview.jsx'
import { TermReview } from '../src/PresentationPrep.jsx'
import { TermField } from '../src/TermTools.jsx'

const render = (node) =>
  renderToStaticMarkup(node)
    .replace(/<[^>]*>/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
const connected = (terms = [], hotwords = [], sentTerms = terms) => ({
  connected: true,
  terms,
  hotwords,
  sentTerms,
})
const live = (hints, run, more) => render(<LiveTerms {...{ hints, run, ...more }} />)
const long = '星'.repeat(16)
const longOnly = connected([long])
const measured = [
  ['text-count', live(long, longOnly), (v) => v.startsWith('百炼 · 仅作文字提示 1 项') && !v.includes('热词 0')],
  [
    'text-compact',
    live(long, longOnly, { compact: true }),
    (v) => v.includes('文字提示') && !v.includes('热词 0'),
  ],
  ['text-in-flight', live(long, connected()), (v) => v.startsWith('百炼 · 文字提示待发 1 项')],
  [
    'new-term',
    live('轻舟', connected([], [], ['轻舟'])),
    (v) => v.includes('文字提示已送，热词待更新') && !v.includes('热词 0'),
  ],
  [
    'new-term-pending',
    live('轻舟', connected()),
    (v) => v.includes('文字提示待发，热词待更新') && !v.includes('热词 0'),
  ],
  [
    'old-withdrawn',
    live('轻舟', connected(['旧词'], ['旧词'], ['轻舟'])),
    (v) => v.includes('已撤下 1 项') && !v.includes('旧词'),
  ],
  [
    'approved',
    live('轻舟', connected(['轻舟'], ['轻舟'])),
    (v) => v.includes('已送即时热词 1 项') && v.includes('轻舟'),
  ],
  [
    'withheld',
    live('', connected(), { withheld: 1 }),
    (v) => v.includes('当前没有可发送的专名') && v.includes('已排除 1 项受限内容'),
  ],
  [
    'exceeded',
    live('', connected(), { exceeded: ['轻舟'] }),
    (v) => v.includes('当前没有可发送的专名') && v.includes('轻舟') && v.includes('600'),
  ],
  [
    'redact',
    live('', connected(), { exceeded: ['轻舟=禁止发送', '飞鸟=本地读法'] }),
    (v) => v.includes('已隐藏') && v.includes('飞鸟') && !/轻舟|禁止发送|本地读法/u.test(v),
  ],
  [
    'mixed',
    live('轻舟,' + long, connected(['轻舟', long], ['轻舟'])),
    (v) => v.includes('已送即时热词 1 项') && v.includes('仅作文字提示') && v.includes(long),
  ],
  ['no-receipt', live('轻舟', { connected: false }), (v) => !v],
  [
    'name-collision',
    live('已隐藏,请勿外发', connected(['已隐藏'], ['已隐藏'])),
    (v) => v.includes('未送入专名列表') && !v.includes('请勿外发'),
  ],
  [
    'preparation',
    render(<TermReview doc={{ sections: [], terms: [] }} manualHints="禁止发送,轻舟" />),
    (v) => v.includes('已排除 1 项受限内容') && !v.includes('禁止发送') && v.includes('轻舟'),
  ],
  [
    'preparation-long',
    render(<TermReview doc={{ sections: [], terms: [] }} manualHints={long} />),
    (v) => /仅(?:用)?作(?:文字|文本)提示/u.test(v) && v.includes(long),
  ],
  ['empty', live(' ,， ', connected()), (v) => !v],
  [
    'field',
    render(<TermField value="禁止外发,轻舟" onChange={() => {}} />),
    (v) => v.includes('本场检查') && !v.includes('禁止外发'),
  ],
  ['field-long', render(<TermField value={long} onChange={() => {}} />), (v) => !v.includes('未列入识别提示')],
  [
    'field-bound',
    render(<TermField value={'西渡=' + '河'.repeat(597)} onChange={() => {}} />),
    (v) => v.includes('已达到 600 字上限。'),
  ],
  ['tone-help', live('míng tiān', connected()), (v) => v.includes('拼音') && v.includes('无声调')],
]
const failures = measured.filter(([, text, test]) => !test(text)).map(([id]) => id)
console.log(
  JSON.stringify({
    version: 2,
    input: 'synthetic',
    render: 'static',
    cases: measured.map(([id]) => id),
    failures,
  }),
)
if (failures.length) process.exitCode = 1
