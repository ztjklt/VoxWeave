import React, { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Scissors, Search, Pencil, ChevronUp, ChevronDown, ArrowRight, ListTree } from 'lucide-react'
import { splitAt, reviewMatches, recoveryQueue } from './corrections.js'
import { outlineCorrection, pendingNameHeading } from './outlineCorrection.js'
import { speakerCheckFrom, speakerReviewLabel } from './listen.js'
import './corrections.css'

function OutlinePreview({ plan, draft, update, priorReview, pending }) {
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
      {plan.entries.map(({ key, topic, heading, limit, before, value, suggestion }) => {
        const next = draft.overrides?.[key] ?? value ?? before
        return (
          <div className="correction-point" key={key}>
            <small>
              {heading ? '分支标题' : topic}
              {!value && ' · 待核对'}
            </small>
            {pending?.key === key && (
              <small role="status">
                {suggestion && !draft.overrides?.[key]
                  ? '请确认新标题。其他段落的原话保持不变。'
                  : '请填写新的、未占用的公开标题。'}
              </small>
            )}
            {editing || !value ? (
              <input
                aria-label={(heading ? '校对标题 · ' : '校对要点 · ') + topic}
                aria-invalid={pending?.key === key || undefined}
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
            {suggestion && next !== suggestion && (
              <button
                type="button"
                className="correction-heading-choice"
                onClick={(e) => {
                  // Keep keyboard users at the field when the choice goes away.
                  e.currentTarget.parentElement?.querySelector('input')?.focus()
                  update({ overrides: { ...draft.overrides, [key]: suggestion }, checked: false })
                }}
              >
                标题用「{suggestion}」
              </button>
            )}
            {suggestion && next === suggestion && (
              <small role="status">已填入新标题。其他段落的原话保持不变。</small>
            )}
          </div>
        )
      })}
      {plan.review ? (
        <label className="correction-review">
          <input
            type="checkbox"
            disabled={!!pending}
            checked={!!draft.checked && !pending}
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

export function Corrections({ rows, session, draft, change, save, blocked, highlight, spelling, trySpelling, compact = false }) {
  const input = useRef()
  const [notice, setNotice] = useState('')
  const original = rows[draft.index]
  const names = [...new Set(rows.map((r) => r.speaker).filter(Boolean))]
  const count = rows.filter((r) => r.speaker === original.speaker).length
  const split = typeof draft.second === 'string'
  const plan = session && outlineCorrection(session, draft)
  const pending = pendingNameHeading(session, plan, draft)
  const awaiting = !!pending || (plan?.review && !draft.checked)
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
    if (pending) return setNotice('请先填写新的公开标题。')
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
      {spelling && !changed && !blocked && (
        <div className="spelling-clue">
          <span>
            <small>本场第 {spelling.index + 1}{spelling.support ? '、' + (spelling.support.index + 1) : ''} 段有近音写法</small>
            {spelling.heard}<ArrowRight size={14} aria-hidden="true" /><strong>{spelling.spelling}</strong>
          </span>
          <button
            type="button"
            aria-label={'将“' + spelling.heard + '”改成“' + spelling.spelling + '”，仅修改校对草稿'}
            onClick={() => {
              const text = trySpelling?.()
              if (!text) return setNotice('原话已更新，请重新核对。')
              update({ text, nameRange: [spelling.start, spelling.start + spelling.spelling.length] })
            }}
          >
            改入草稿
          </button>
        </div>
      )}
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
      {plan && <OutlinePreview pending={pending} plan={plan} draft={draft} update={update} priorReview={session.needsReview} />}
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
  hearing,
  pinning,
  spelling,
  trySpelling,
  inspectName,
  related,
  checks,
  openSpeakerCheck,
  notes,
  unpublished,
  dismissNotice,
  choiceApplied,
  selectRevision,
  retryRecord,
  canRetryLive = false,
}) {
  const [query, search] = useState('')
  const [speaker, choose] = useState(null)
  const [pending, filterPending] = useState(false)
  const [missed, filterMissed] = useState(false)
  const recovery = useMemo(() => recoveryQueue(rows, unpublished), [rows, unpublished])
  const missing = recovery.waiting.size
  const checked = !missing && recovery.chosen.size > 0
  const queue = checked ? recovery.chosen : recovery.waiting
  const recoveryButton = useRef(null)
  useEffect(() => {
    if (missed && !missing && !checked) filterMissed(false)
  }, [missed, missing, checked])
  // A duplicate floating prompt can cover the very choices it refers to.
  // Dismiss just that message once the same instruction is in this panel.
  const shownPrompt = useRef(null)
  useEffect(() => {
    if (draft || !selectRevision || !recovery.choices) {
      shownPrompt.current = null
      return
    }
    const entry = recovery.prompt
    if (entry?.reason && entry !== shownPrompt.current) {
      shownPrompt.current = entry
      dismissNotice?.(entry.reason)
    }
  }, [dismissNotice, draft, recovery, selectRevision])
  const [current, select] = useState(0)
  const names = useMemo(() => [...new Set(rows.map((row) => row.speaker || ''))], [rows])
  const matches = useMemo(
    () =>
      reviewMatches(rows, { query, speaker, pending }).filter(
        (hit) => !missed || !unpublished || queue.has(hit.index),
      ),
    [rows, query, speaker, pending, missed, unpublished, queue],
  )
  const filtered = !!query.trim() || speaker !== null || pending || !!(missed && unpublished)
  const position = Math.max(
    0,
    matches.findIndex((m) => m.index >= current),
  )
  const selected = matches[position]?.index
  const revisionOptions = useRef(null)
  const showChoices = missed && !draft && selected != null && !!unpublished?.get(rows[selected])?.choices?.length
  useLayoutEffect(() => {
    if (showChoices) revisionOptions.current?.scrollIntoView({ block: 'nearest' })
  }, [selected, showChoices])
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
        else if (selected != null && pinning?.targets.get(rows[selected])?.index === selected)
          pinning.pinRow(rows[selected], selected)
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
          spelling={spelling}
          trySpelling={trySpelling}
          save={commit}
          blocked={blocked}
          highlight={draft.nameRange ?? matches.find((m) => m.index === draft.index)?.ranges[0]}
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
        {unpublished && (missing > 0 || missed || choiceApplied) && (
          <div className="outline-recovery">
            {(missing > 0 || missed) && <button
              ref={recoveryButton}
              className="recovery-toggle"
              aria-pressed={missed}
              onClick={() => {
                filterMissed(!missed)
                restart()
              }}
            >
              {checked
                ? '已选 ' + recovery.chosen.size
                : (recovery.choices || recovery.review ? '待处理 ' : '未提炼 ') + missing}
              {!!recovery.choices && (
                <span>{blocked ? '收音和整理结束后再选' : '选择更正对象'}</span>
              )}
            </button>}
            {choiceApplied && !blocked && (
              <span className="recovery-result" role="status">已更正，点「撤销」可重选</span>
            )}
            {missed && !checked && selected != null && retryRecord &&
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
        const introduction = hearing?.get(r)
        const canPin = pinning?.targets.get(r)?.index === index
        const marked = canPin && pinning.index === index
        const action = canPin && (marked ? '取消标记' : pinning.index != null ? '改标此句' : '标记')
        const pending = unpublished?.get(r)
        const notice = pending?.reason || pending
        return (
          <React.Fragment key={index}>
            {introduction && introduction.index === index && (
              <div className="lc-name-intro">
                <span>听写名称 <strong>{introduction.name}</strong></span>
                {canPin ? <small>点原文{action}</small> : blocked ? <small>停收并整理后可校对</small> :
                  <button type="button" onClick={() => inspectName(introduction)}>核对用字</button>}
              </div>
            )}
            <button
              ref={(el) => {
                buttons.current[index] = el
              }}
              className={'record-item' + (related?.includes(index) ? ' related' : '')}
              title={canPin ? marked ? action : '仅标记这一段，停收后核对' :
                blocked ? '收音和整理完成后可校对' : '校对这段发言'}
              aria-current={filtered && index === selected ? 'true' : undefined}
              aria-pressed={canPin ? marked : undefined}
              disabled={blocked && !canPin}
              onClick={() => {
                select(index)
                if (canPin) return pinning.pinRow(r, index)
                open(index)
              }}
            >
              <span>
                <small>#{index + 1}</small>
                {r.speaker || '未署名'}　{r.at}
                {r.to && ' – ' + r.to}
                {canPin ? <b className="record-pin">{action}</b> : <Pencil size={13} />}
              </span>
              {checks.length > 0 && r.speakerReview && (
                <span className="check-speaker">待核对 · {speakerReviewLabel(r.speakerReview, notes)}</span>
              )}
              {notice && !pending.verifiedConversion && (
                <span className="check-speaker">
                  {pending.localChoice ? '本场已选 · ' : pending.choices?.length ? '待确认 · ' : pending.reviewOnly ? '待核对 · ' :
                    notice.startsWith('部分已整理') ? '' : '未提炼 · '}
                  {notice}
                </span>
              )}
              <HitText text={r.text} ranges={ranges} />
            </button>
            {pending?.verifiedConversion && (
              <div className="outline-recovery verified-conversion">
                <span>{notice}</span>
                {rows[pending.origin] && (
                  <button
                    type="button"
                    aria-label={'查看换算前的原话，第 ' + (pending.origin + 1) + ' 段'}
                    onClick={() => {
                      jump(pending.origin, true)
                      buttons.current[pending.origin]?.focus({ preventScroll: true })
                    }}
                  >
                    查看原话 #{pending.origin + 1}
                  </button>
                )}
              </div>
            )}
            {pending?.choices?.length > 0 && selectRevision && (
              <div
                ref={index === selected ? revisionOptions : null}
                className="outline-recovery revision-options"
                role="group"
                aria-label={'第 ' + (index + 1) + ' 段的更正对象'}
              >
                {pending.choices.map(({ label, token }, i) => (
                  <button
                    key={i}
                    type="button"
                    disabled={blocked}
                    title={blocked ? '收音和整理完成后可选择' : '只更正这一项，原话仍可查看'}
                    onClick={() => {
                      // The choice buttons disappear on confirmation. Leave the
                      // keyboard on a stable control, never on the next choice.
                      const back = missed ? recoveryButton.current : buttons.current[index]
                      back?.focus({ preventScroll: true })
                      selectRevision(index, token)
                    }}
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
