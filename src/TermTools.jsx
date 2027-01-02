import React from 'react'
import { termBudget } from './terms.js'
import { importHintReport, mergeHintReport, pasteHints, presetCatalog, presetTerms } from './termPresets.js'

const presets = presetCatalog()

export function TermField({ label, value = '', onChange, ...props }) {
  const hintId = React.useId()
  const [message, tell] = React.useState('')
  const cursor = React.useRef(null)
  const input = React.useRef(null)
  React.useLayoutEffect(() => {
    const pos = cursor.current
    cursor.current = null
    if (pos != null && input.current === document.activeElement) input.current.setSelectionRange(pos, pos)
  }, [value])
  function paste(event) {
    const text = event.clipboardData?.getData('text/plain')
    if (!text) return
    const el = event.currentTarget
    const { selectionStart: start, selectionEnd: end } = el
    if (value.length - (end - start) + text.length <= 600 && !/[\r\n\t\u2028\u2029\uFEFF]/u.test(text)) return
    event.preventDefault()
    const result = pasteHints(value, start, end, text)
    tell(result.warning || '')
    if (result.hints !== value) {
      cursor.current = result.cursor
      onChange(result.hints)
    }
  }
  const field = <input {...props} ref={input} value={value} maxLength={600}
    aria-describedby={hintId} onPaste={paste}
    onChange={e => { tell(''); onChange(e.target.value) }} />
  const ignored = React.useMemo(() => termBudget(value).excluded.some(item => !item.textOnly), [value])
  const status = <span id={hintId} className="term-result" role="status" aria-live="polite">
    {message || (value.length === 600 ? '已达到 600 字上限。' : '')}
    {ignored && '部分手填词未列入识别提示，可在「本场检查」查看原因。'}
  </span>
  return (
    <>
      {label ? <label>{label}{field}{status}</label> : <span className="term-entry">{field}{status}</span>}
      <TermTools value={value} onChange={onChange} notice={tell} />
    </>
  )
}

// Newer choices always win. Never let a slow file read repopulate a
// cleared vocabulary or overwrite a subsequent edit or scene change.
export function TermTools({ value = '', onChange, notice }) {
  const file = React.useRef(null)
  const revision = React.useRef(0)
  React.useLayoutEffect(() => () => { revision.current++ }, [value])
  function apply({ hints, added, skipped }) {
    if (added) onChange(hints)
    notice?.(skipped ? '加入 ' + added + ' 项。另有 ' + skipped + ' 项格式不完整或超过 600 字，未加入。'
      : added ? '已加入 ' + added + ' 项。' : '没有可追加的新词。')
  }
  const pick = async (e) => {
    const chosen = e.target.files?.[0]
    e.target.value = ''
    if (!chosen) return
    const version = ++revision.current
    try {
      const text = await chosen.text()
      if (revision.current === version) apply(importHintReport(value, text))
    } catch {
      if (revision.current === version) notice?.('文件读取失败，原词表未变。')
    }
  }
  return (
    <span className="term-tools">
      <select
        aria-label="场景词表"
        value=""
        onChange={(e) => {
          if (!e.target.value) return
          revision.current++
          apply(mergeHintReport(value, presetTerms(e.target.value)))
        }}
      >
        <option value="">场景词表</option>
        {presets.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>
      <button type="button" onClick={() => file.current?.click()} title="导入 CSV / TXT 词表">
        导入
      </button>
      <input ref={file} type="file" accept=".csv,.txt,text/csv,text/plain" onChange={pick} hidden />
    </span>
  )
}
