import React, { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Scissors, Search, Pencil, ChevronUp, ChevronDown, ArrowRight, ListTree } from 'lucide-react'
import { splitAt, reviewMatches } from './corrections.js'
import { outlineCorrection } from './outlineCorrection.js'
import { speakerCheckFrom, speakerReviewLabel } from './listen.js'
import './corrections.css'

function OutlinePreview({ plan, draft, update, priorReview }) {
  const [editing, edit] = useState(false)
  if (!plan.entries.length) return <small>提纲要点未变，保留原有节点。</small>
  return (
    <section className="correction-outline" aria-label="提纲预览">
      <div className="correction-heading">
        <ListTree size={16} aria-hidden="true" />
        <span role="status">
          {plan.review ? '请核对关联内容' : '同步到提纲 · ' + plan.entries.length + ' 处'}
        </span>
        <button onClick={() => edit(!editing)}>{editing ? '收起编辑' : '调整'}</button>
      </div>
      {plan.entries.map(({ key, topic, heading, limit, before, value }) => {
        const next = draft.overrides?.[key] ?? value ?? before
        return (
          <div className="correction-point" key={key}>
            <small>
              {heading ? '分支标题' : topic}
              {!value && ' · 待核对'}
            </small>
            {editing || !value ? (
              <input
                aria-label={(heading ? '校对标题 · ' : '校对要点 · ') + topic}
                maxLength={limit}
                value={next}
                onChange={(e) =>
                  update({ overrides: { ...draft.overrides, [key]: e.target.value }, checked: false })
                }
              />
            ) : (
              <div className="correction-diff">
                {next !== before && (
                  <>
                    <del>{before}</del>
                    <ArrowRight size={14} aria-hidden="true" />
                  </>
                )}
                <ins>{next}</ins>
              </div>
            )}
          </div>
        )
      })}
      {plan.review ? (
        <label className="correction-review">
          <input
            type="checkbox"
            checked={!!draft.checked}
            onChange={(e) => update({ checked: e.target.checked })}
          />
          <span>我已核对标为「待核对」的内容</span>
        </label>
      ) : (
        !priorReview && <small>仅自己可见，确认后一起更新原文和画布。</small>
      )}
      {priorReview && <small>保存后仍需核对之前的提纲，完成后再展示。</small>}
    </section>
  )
}

export function Corrections({ rows, session, draft, change, save, blocked, highlight, compact = false }) {
  const input = useRef()
  const [notice, setNotice] = useState('')
  const original = rows[draft.index]
  const names = [...new Set(rows.map((r) => r.speaker).filter(Boolean))]
  const count = rows.filter((r) => r.speaker === original.speaker).length
  const split = typeof draft.second === 'string'
  const plan = session && outlineCorrection(session, draft)
  const awaiting = plan?.review && !draft.checked
  const update = (patch) => {
    setNotice('')
    // An approval and its local text overrides belong to this exact revision.
    const reset = 'text' in patch || 'second' in patch
    change({ ...draft, ...(reset && { checked: false, overrides: undefined }), ...patch })
  }
  useEffect(() => {
    if (highlight) {
      input.current.focus({ preventScroll: true })
      input.current.setSelectionRange(...highlight)
    }
  }, [highlight])
  useEffect(() => {
    input.current?.closest('.correct-row')?.scrollIntoView({ block: 'nearest' })
  }, [split])
  function divide() {
    const parts = splitAt(draft.text, input.current.selectionStart)
    if (!parts) {
      setNotice('请先把光标放到两位发言人交接的位置。')
      input.current.focus()
      return
    }
    update({ ...parts, nextSpeaker: '' })
  }
  const changed = split || draft.speaker.trim() !== (original.speaker || '') || draft.text !== original.text
  function commit() {
    if (blocked || !changed) return
    if (awaiting) return setNotice('请先核对提纲中的要点。')
    try {
      save()
    } catch (e) {
      setNotice(e.message)
    }
  }
  return (
    <div
      className="correct-row transcript-correction"
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return event.stopPropagation()
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
          event.preventDefault()
          commit()
        }
        if (event.key === 'Escape') {
          event.stopPropagation()
          if (!changed) change(null)
          else setNotice('校对尚未保存，可点取消放弃修改。')
        }
      }}
    >
      <header>
        校对第 {draft.index + 1} 段{' '}
        <time>
          {original.at}
          {original.to && ' – ' + original.to}
        </time>
      </header>
      {!compact && (
        <>
          <datalist id="transcript-speakers">
            {names.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <input
            aria-label="发言人"
            list="transcript-speakers"
            maxLength={24}
            placeholder="发言人"
            value={draft.speaker}
            onChange={(e) => update({ speaker: e.target.value })}
          />
          {!!original.speaker && count > 1 && (
            <label className="rename-all">
              <input
                type="checkbox"
                checked={!!draft.all}
                onChange={(e) => update({ all: e.target.checked })}
              />
              整场改名 · {original.speaker} 的 {count} 段
            </label>
          )}
        </>
      )}
      <textarea
        data-initial-focus={compact || undefined}
        ref={input}
        aria-label="校对发言"
        rows={compact || split || plan ? 3 : 5}
        value={draft.text}
        onChange={(e) => update({ text: e.target.value })}
      />
      {compact ? null : split ? (
        <>
          <input
            aria-label="第二位发言人"
            list="transcript-speakers"
            autoFocus
            maxLength={24}
            placeholder="第二位发言人"
            value={draft.nextSpeaker}
            onChange={(e) => update({ nextSpeaker: e.target.value })}
          />
          <textarea
            aria-label="第二段发言"
            rows={3}
            value={draft.second}
            onChange={(e) => update({ second: e.target.value })}
          />
          <div className="edit-row">
            <small>{original.at ? '两段沿用原时间' : '两段保留原文顺序'}</small>
            <button onClick={() => update({ text: draft.text + draft.second, second: undefined })}>
              合回一段
            </button>
          </div>
        </>
      ) : (
        <button className="split-record" onClick={divide}>
          <Scissors size={14} />
          从光标拆成两段
        </button>
      )}
      {plan && <OutlinePreview plan={plan} draft={draft} update={update} priorReview={session.needsReview} />}
      {!plan &&
        session?.outline.length > 0 &&
        draft.text !== original.text &&
        !split &&
        (session.writer !== 'excerpt' || session.corrected) && (
          <small>没有可直接同步的要点。保存后请核对提纲，相关内容可能暂时隐藏。</small>
        )}
      {notice && <small role="alert">{notice}</small>}
      <div className="edit-row correction-actions">
        <button onClick={() => change(null)}>取消</button>
        <button
          className="confirm"
          disabled={blocked || !changed || awaiting}
          onClick={commit}
          title="⌘ / Ctrl + Enter 保存"
        >
          {compact ? '保存并核对' : plan?.entries.length && !session.needsReview ? '保存并更新画布' : '保存校对'}
        </button>
      </div>
    </div>
  )
}

function HitText({ text, ranges }) {
  if (!ranges.length) return text
  return (
    <>
      {ranges.map(([from, to], i) => (
        <React.Fragment key={from}>
          {text.slice(ranges[i - 1]?.[1] ?? 0, from)}
          <mark>{text.slice(from, to)}</mark>
        </React.Fragment>
      ))}
      {text.slice(ranges.at(-1)[1])}
    </>
  )
}

export function TranscriptReview({
  ref,
  rows,
  session,
  draft,
  change,
  save,
  blocked,
  open,
  related,
  checks,
  openSpeakerCheck,
  notes,
  unpublished,
  selectRevision,
  retryRecord,
  canRetryLive = false,
}) {
  const [query, search] = useState('')
  const [speaker, choose] = useState(null)
  const [pending, filterPending] = useState(false)
  const [missed, filterMissed] = useState(false)
  const missing = useMemo(
    () => (unpublished?.size ? rows.filter((r) => unpublished.has(r)).length : 0),
    [rows, unpublished],
  )
  const [current, select] = useState(0)
  const names = useMemo(() => [...new Set(rows.map((row) => row.speaker || ''))], [rows])
  const matches = useMemo(
    () =>
      reviewMatches(rows, { query, speaker, pending }).filter(
        (hit) => !missed || !unpublished || unpublished.has(rows[hit.index]),
      ),
    [rows, query, speaker, pending, missed, unpublished],
  )
  const filtered = !!query.trim() || speaker !== null || pending || !!(missed && unpublished)
  const position = Math.max(
    0,
    matches.findIndex((m) => m.index >= current),
  )
  const selected = matches[position]?.index
  const buttons = useRef([])
  const top = useRef(null)
  const target = useRef(null)
  const continueChecks = useRef(false)
  // If an external source link opens a hidden row, show that source when
  // returning to the list. Search results always retain their real row ids.
  useLayoutEffect(() => {
    if (draft && !matches.some((m) => m.index === draft.index)) reset()
    if (speaker !== null && !names.includes(speaker)) choose(null)
  }, [draft, matches, names, speaker])
  useEffect(() => {
    if (draft || !continueChecks.current) return
    const next = continueChecks.current
    continueChecks.current = false
    if (blocked) return
    if (next === true) {
      if (selected != null) open(selected)
    } else openSpeakerCheck(next)
  }, [draft, selected, blocked, open, openSpeakerCheck])
  function reset() {
    search('')
    choose(null)
    filterPending(false)
    filterMissed(false)
    select(0)
  }
  function jump(index, reveal = false) {
    if (draft) return
    if (reveal && !buttons.current[index]) reset()
    select(index)
    if (buttons.current[index]) buttons.current[index].scrollIntoView({ block: 'center' })
    else if (reveal) target.current = index
    else {
      const nearest = matches.find((hit) => hit.index >= index) || matches[0]
      buttons.current[nearest?.index]?.scrollIntoView({ block: 'center' })
    }
  }
  useImperativeHandle(ref, () => ({ jump, filtered }))
  useLayoutEffect(() => {
    if (draft || target.current == null) return
    const button = buttons.current[target.current] || buttons.current[selected]
    button?.scrollIntoView({ block: 'center' })
    target.current = null
  })
  function restart() {
    select(0)
    if (top.current) top.current.parentElement.scrollTop = 0
  }
  function next(step) {
    if (!matches.length) return
    jump(matches[(position + step + matches.length) % matches.length].index)
  }
  function onSearchKey(event) {
    if (event.nativeEvent.isComposing) return event.stopPropagation()
    if (event.key === 'Enter') {
      event.preventDefault()
      if (event.metaKey || event.ctrlKey) {
        if (!blocked && selected != null) open(selected)
      } else next(event.shiftKey ? -1 : 1)
    }
    if (event.key === 'Escape') {
      event.stopPropagation()
      event.preventDefault()
      reset()
      restart()
    }
  }
  if (draft) {
    const reason = checks.includes(draft.index) && speakerReviewLabel(draft.original.speakerReview, notes)
    const nextCheck = draft.speakerQueue ? speakerCheckFrom(session, draft.index + 1) : null
    const another = draft.speakerQueue ? !!nextCheck : pending && matches.length > 1
    function closeEditor(next) {
      if (!next) {
        target.current = draft.index
        select(draft.index)
      }
      change(next)
    }
    function commit() {
      save()
      if (draft.all && speaker === draft.original.speaker) choose(draft.speaker.trim())
    }
    return (
      <>
        {reason && (
          <div className="review-notice">
            <span>{reason}</span>
            {draft.text === draft.original.text &&
              draft.speaker === (draft.original.speaker || '') &&
              draft.second == null && (
                <button
                  disabled={blocked}
                  onClick={() => {
                    save(true)
                    continueChecks.current = nextCheck || another
                  }}
                >
                  {draft.speaker ? '署名无误' : '保留未署名'}
                  {another && '，下一段'}
                </button>
              )}
          </div>
        )}
        <Corrections
          key={draft.index}
          rows={rows}
          session={session}
          draft={draft}
          change={closeEditor}
          save={commit}
          blocked={blocked}
          highlight={matches.find((m) => m.index === draft.index)?.ranges[0]}
        />
      </>
    )
  }
  return (
    <>
      <div className="review-tools" ref={top}>
        <div className="review-filters" role="search" aria-label="查找发言">
          <label>
            <Search size={15} />
            <input
              type="search"
              aria-label="查找原文"
              placeholder="查找原文"
              title="Enter 下一段，Shift + Enter 上一段，⌘ / Ctrl + Enter 校对"
              value={query}
              onChange={(e) => {
                search(e.target.value)
                restart()
              }}
              onKeyDown={onSearchKey}
            />
          </label>
          {(names.length > 1 || speaker !== null) && (
            <select
              aria-label="筛选发言人"
              value={speaker === null ? '' : 's' + speaker}
              onChange={(e) => {
                choose(e.target.value ? e.target.value.slice(1) : null)
                restart()
              }}
            >
              <option value="">全部发言人</option>
              {names.map((name) => (
                <option value={'s' + name} key={name}>
                  {name || '未署名'}
                </option>
              ))}
            </select>
          )}
          {(checks.length > 0 || pending) && (
            <button
              aria-pressed={pending}
              onClick={() => {
                filterPending(!pending)
                restart()
              }}
            >
              待核对 {checks.length}
            </button>
          )}
        </div>
        {unpublished && (missing > 0 || missed) && (
          <div className="outline-recovery">
            <button
              aria-pressed={missed}
              onClick={() => {
                filterMissed(!missed)
                restart()
              }}
            >
              {rows.some(r => unpublished.get(r)?.choices || unpublished.get(r)?.reviewOnly)
                ? '待处理' : '未提炼'} {missing}
            </button>
            {missed && selected != null && retryRecord &&
              !unpublished.get(rows[selected])?.choices && !unpublished.get(rows[selected])?.reviewOnly && (
              <button
                disabled={blocked && !canRetryLive}
                title="只重新提交当前段和话题索引，可能产生费用"
                onClick={() => retryRecord(selected)}
              >
                重试第 {selected + 1} 段 · DeepSeek 计费
              </button>
            )}
          </div>
        )}
        {filtered && (
          <div className="review-nav">
            <span role="status">
              {matches.length
                ? position + 1 + ' / ' + matches.length + ' 段'
                : pending && !checks.length
                  ? '已全部核对'
                  : '没有匹配的发言'}
            </span>
            {matches.length > 0 && (
              <button disabled={blocked} onClick={() => open(selected)}>
                {pending ? '逐段核对' : '校对这段'}
              </button>
            )}
            <button aria-label="上一条匹配" disabled={matches.length < 2} onClick={() => next(-1)}>
              <ChevronUp size={15} />
            </button>
            <button aria-label="下一条匹配" disabled={matches.length < 2} onClick={() => next(1)}>
              <ChevronDown size={15} />
            </button>
            <button
              onClick={() => {
                reset()
                restart()
              }}
            >
              清除筛选
            </button>
          </div>
        )}
      </div>
      {matches.map(({ index, ranges }) => {
        const r = rows[index]
        const pending = unpublished?.get(r)
        const notice = pending?.reason || pending
        return (
          <React.Fragment key={index}>
            <button
              ref={(el) => {
                buttons.current[index] = el
              }}
              className={'record-item' + (related?.includes(index) ? ' related' : '')}
              title={blocked ? '收音和整理完成后可校对' : '校对这段发言'}
              aria-current={filtered && index === selected ? 'true' : undefined}
              disabled={blocked}
              onClick={() => {
                select(index)
                open(index)
              }}
            >
              <span>
                <small>#{index + 1}</small>
                {r.speaker || '未署名'}　{r.at}
                {r.to && ' – ' + r.to}
                <Pencil size={13} />
              </span>
              {checks.length > 0 && r.speakerReview && (
                <span className="check-speaker">待核对 · {speakerReviewLabel(r.speakerReview, notes)}</span>
              )}
              {notice && (
                <span className="check-speaker">
                  {pending.localChoice ? '本场已选 · ' : pending.reviewOnly ? '待核对 · ' : pending.choices ? '待确认 · ' :
                    notice.startsWith('部分已整理') ? '' : '未提炼 · '}
                  {notice}
                </span>
              )}
              <HitText text={r.text} ranges={ranges} />
            </button>
            {pending?.choices && selectRevision && (
              <div className="outline-recovery" role="group" aria-label={'第 ' + (index+1) + ' 段的更正对象'}>
                {pending.choices.map(({ label, token }, i) => (
                  <button
                    key={i}
                    type="button"
                    disabled={blocked}
                    title={blocked ? '收音和整理完成后可选择' : '只更正这一项，原话仍可查看'}
                    onClick={() => selectRevision(index, token)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </React.Fragment>
        )
      })}
    </>
  )
}
