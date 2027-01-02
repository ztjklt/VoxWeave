import React, { useLayoutEffect, useRef, useState } from 'react'
import { fillText } from './gapFills.js'

const scopeNote = '仅本轮本机可见，不上屏、不保存、不随复制或导出带出。更新原文、继续收音或离场后清除。'

export function FillEditor({ choices, fill }) {
  const [edit, select] = useState()
  const [text, change] = useState('')
  const [stale, warn] = useState(false)
  const editor = useRef()
  const returning = useRef()
  useLayoutEffect(() => {
    select(undefined)
    change('')
    returning.current = undefined
    warn(false)
  }, [fill.visit])
  useLayoutEffect(() => {
    const panel = editor.current
    if (!panel || (!edit && returning.current == null)) return
    const list = panel.closest('.live-scroll')
    const focus = edit ? panel.querySelector('textarea') : panel.querySelectorAll('button')[returning.current]
    returning.current = undefined
    if (list) list.scrollTop += panel.getBoundingClientRect().top - list.getBoundingClientRect().top - 4
    focus?.focus({ preventScroll: true })
  }, [edit])
  function start(i) {
    const next = fill.open(i)
    if (!next) return warn(true)
    select(next)
    change(next.text)
  }
  function cancel() {
    returning.current = edit.which
    select(undefined)
    change('')
  }
  if (stale) return <small className="live-denial">原文或核对位置已变化，请重新定位。</small>
  const valid = fillText(text)
  return (
    <section ref={editor} className="review-readings review-local" aria-label="补写至逐句原文">
      <section>
        {edit ? (
          <>
            <small className="live-denial">仅本轮本机可见，不上屏、不保存。</small>
            <textarea
              rows={3}
              aria-label="补写内容"
              value={text}
              spellCheck={false}
              autoComplete="off"
              autoCorrect="off"
              onKeyDown={e => {
                e.stopPropagation()
                if (e.key === 'Escape' && !e.nativeEvent.isComposing) cancel()
              }}
              onChange={e => change(e.target.value)}
            />
            <header>
              <strong>{choices.length > 1 ? '读法 ' + (1 + edit.which) : '补写'}</strong>
              <button type="button" onClick={cancel}>取消</button>
              <button
                type="button" disabled={!valid}
                onClick={() => { if (!fill.commit(edit, text)) warn(true) }}
              >确认补入逐句原文</button>
            </header>
            {!valid && (
              <small className="live-denial" role="status">
                {text.length > 512 ? '超过长度限制，请缩短到 512 个字符以内。'
                  : '请填写一行非敏感原话，保留或撤回指令不能补入。'}
              </small>
            )}
            <small className="live-denial">复制、导出不含补写。更新原文、继续收音或离场后清除。</small>
          </>
        ) : (
          <>
            <header>
              {choices.map((_, i) => (
                <button key={i} type="button" onClick={() => start(i)}>
                  {choices.length > 1 ? '用读法 ' + (1 + i) + ' 补写' : '核对并补写'}
                </button>
              ))}
            </header>
            <small className="live-denial">仅本轮本机可见，不上屏、不保存。</small>
          </>
        )}
      </section>
    </section>
  )
}

export function FillNote({ note, undo }) {
  return (
    <article tabIndex={-1} data-local-fill={note.version}>
      <div>
        <time>{note.time}</time>
        <span>讲者补写 · 仅本机</span>
        <button type="button" className="live-pin" onClick={() => undo(note)}>
          撤销补写
        </button>
      </div>
      <small className="live-denial">{scopeNote}</small>
      <p>{note.text}</p>
    </article>
  )
}
