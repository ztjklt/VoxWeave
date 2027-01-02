import React, { useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, Mic, Images, X, Undo2, ZoomIn, LockKeyhole } from 'lucide-react'
import { routes } from './ai.js'
import { Artwork } from './Media.jsx'
import { ModalLayer } from './ModalLayer.jsx'
import './presentationGrant.css'

export function Preview({ item, close }) {
  const title = item.title || '原图'
  const [large, zoom] = useState(false)
  return (
    <ModalLayer label={'本机预览 ' + title} className="veil pd-image-view" close={close}>
      <div className="pd-view-sheet" onPaste={(e) => e.stopPropagation()}
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => e.preventDefault()}>
        <div className="pd-view-head">
          <strong>{title}</strong>
          <button type="button" aria-pressed={large} onClick={() => zoom(!large)}>
            <ZoomIn size={16} /> {large ? '适应窗口' : '放大'}
          </button>
          <button type="button" aria-label="关闭原图预览" data-initial-focus="" onClick={close}>
            <X size={20} />
          </button>
        </div>
        <div className="pd-view-image" tabIndex={0} data-large={large}>
          <Artwork src={item.src} fieldClass="pd-original" alt={title} visuals={{ motion: false }} />
        </div>
        <p><LockKeyhole size={14} /> 仅在本机预览，未改变上屏权限。</p>
      </div>
    </ModalLayer>
  )
}

function Choice({ group, name, inactive, off, toggle, description }) {
  const label = (off ? '恢复' : '排除') + group + ' ' + name
  // The count and cue text can wrap differently after an exclusion. Keep
  // this same control under the pointer, without moving focus or the page.
  const anchor = useRef(null)
  function choose(event) {
    const button = event.currentTarget
    anchor.current = { button, top: button.getBoundingClientRect().top }
    toggle()
  }
  useLayoutEffect(() => {
    const saved = anchor.current
    anchor.current = null
    if (!saved?.button.isConnected) return
    const pane = saved.button.closest('.presentation-body')
    if (pane) pane.scrollTop += saved.button.getBoundingClientRect().top - saved.top
  }, [off])
  return (
    <button type="button" className="pd-choice" onClick={choose} disabled={inactive}
      aria-label={label} aria-description={description} title={label}>
      {off ? <Undo2 size={15} /> : <X size={15} />}
    </button>
  )
}

export function PresentationGrant({ id, doc, plan, active, review, toggleOne, reset, inactive, preparing, speech }) {
  const [preview, show] = useState(null)
  const { terms, cards } = plan
  const next = !!(terms.size || cards.size)
  const counts = [
    terms.size && terms.size + (speech === 'local' ? ' 个本场专名' : ' 个专名用于语音识别'),
    cards.size && cards.size + ' 张原图随讲述展示',
  ].filter(Boolean).join(' · ')
  const present = preview?.doc === doc && doc.cards.includes(preview.card)
  if (preview && !present) show(null)
  const accepted = doc.terms.filter(t => t.quickGranted)
  const allowed = doc.cards.filter(c => c.quickGranted)
  // Exclusion replaces the live card. The original in the proposal is only
  // for restoring that choice, never for opening a preview in a later draft.
  const rows = review.doc === doc ? [...review.cards.keys()].map(i => {
    const card = doc.cards[i]
    return { card, i, hints: cards.get(card) }
  }) : []
  const pending = review.terms.size + review.cards.size > 0
  const state = active ? (pending ? '待追加授权' : '已授权') : '待授权'
  const summary = pending ? counts || '没有待授权项' :
    [accepted.length && accepted.length + ' 个专名', allowed.length && allowed.length + ' 张原图'].filter(Boolean).join(' · ')
  const excluded = review.omitted.size ? ' · 已排除 ' + review.omitted.size + ' 项' : ''
  const termUse = speech === 'local' ? '本场专名' :
    speech?.startsWith('whisper') ? '用于本机听写的专名' : '交给语音识别服务的专名'
  function status(off, skipped) {
    return off ? '已排除' : skipped ? '暂不授权' : '待授权'
  }
  function cardRow({ card, i, hints }, current = false) {
    const name = card.title || '原图 ' + (i + 1)
    const off = review.omitted.has('cards' + i)
    const skipped = !current && !off && !cards.has(card)
    const words = [card.keywords, hints].filter(Boolean).join('，').replace(/[,，、;；\n]+/gu, '」「')
    const scope = current ? '本场已授权，允许自动上屏' :
      status(off, skipped) + '，授权后可自动上屏'
    return (
      <div className="pd-card-choice" key={card.id} data-off={off || skipped}>
        <button type="button" className="pd-enlarge" disabled={inactive} aria-label={'预览原图 ' + name}
          aria-description={scope + '。仅在本机预览。' + (!skipped && !off && words ? '也可说「' + words + '」' : '')}
          aria-haspopup="dialog" onClick={() => show({ doc, card })}>
          <Artwork src={card.src} fieldClass="pd-grant-thumb" alt="" visuals={{ motion: false }} />
          <span>
            {name}
            <small>{off ? '已排除' : skipped ? '触发语已变化，暂不授权' : words ? '也可说「' + words + '」' : '点开看大图'}</small>
          </span>
        </button>
        {!current && <Choice group="原图" name={name} off={off}
          description={scope}
          inactive={inactive || skipped} toggle={() => toggleOne('cards', i)} />}
      </div>
    )
  }
  return (
    <section className="pd-grant-summary" aria-label="本场授权">
      {active && (
        <div className="pd-granted">
          <strong>本场已一键授权</strong>
          <button type="button" className="pd-grant-reset" aria-describedby={id + '-revoke'} disabled={inactive} onClick={reset}>
            撤销一键授权
          </button>
        </div>
      )}
      {(pending || active) && (
        <details className="pd-grant-preview">
          <summary aria-label={state + ' ' + summary + excluded + ' 查看'}>
            <span>
              {state}
              <strong id={id + '-count'} role="status" aria-live="polite" aria-atomic="true">
                {summary}{excluded}
              </strong>
            </span>
            <span>查看<ChevronDown size={14} /></span>
          </summary>
          <div className="pd-proposed">
            {!!review.terms.size && (
              <>
                <strong><Mic size={14} /> {termUse}</strong>
                <div className="pd-suggested-terms">
                  {[...review.terms].map(([i, t]) => {
                    const off = review.omitted.has('terms' + i)
                    const skipped = !off && !terms.has(t)
                    return (
                      <div className="pd-word-choice" key={i} data-off={off || skipped}>
                        <span>{t.name}{t.reading && ' · ' + t.reading}{off ? '（已排除）' : skipped ? '（暂不授权）' : ''}</span>
                        <Choice group="专名" name={t.name} inactive={inactive || skipped} off={off}
                          description={status(off, skipped) + '，' + termUse}
                          toggle={() => toggleOne('terms', i)} />
                      </div>
                    )
                  })}
                </div>
              </>
            )}
            {!!rows.length && (
              <>
                <div className="pd-grant-batch">
                  <strong><Images size={15} /> 待授权原图</strong>
                  {rows.length > 1 && <button type="button" disabled={inactive || (!review.batch?.size && !cards.size)}
                    aria-describedby={id + '-batch-note'} onClick={() => toggleOne('batch')}>
                    {review.batch?.size ? '撤销批量排除' : '排除本批原图'}
                  </button>}
                </div>
                {rows.length > 1 && <small id={id + '-batch-note'}>
                  排除后仍可授权专名。手选和已授权的图不变。
                </small>}
                <div className="pd-suggested-cards">{rows.map(row => cardRow(row))}</div>
              </>
            )}
            {pending && <small>点图片预览。点 × 排除，点回转箭头恢复。</small>}
            {active && (
              <>
                <strong>本场已授权的内容</strong>
                {!!accepted.length && <p>{accepted.map(t => [t.name,t.reading].filter(Boolean).join(' · ')).join('、')}</p>}
                {!!allowed.length && <div className="pd-suggested-cards">
                  {allowed.map(card => cardRow({ card, i: doc.cards.indexOf(card), hints: card.cueHints }, true))}
                </div>}
              </>
            )}
          </div>
        </details>
      )}
      {next && <p id={id + '-scope'}>
        {active ? '追加授权后，' : '授权后，'}
        {!!terms.size && (speech === 'local' ? '文字输入模式不会启动收音。' : speech?.startsWith('whisper')
          ? '专名用于本机听写。' : '收音时专名会发给' + (routes.speech.options[speech] || '所选的语音识别服务') + '。')}
        {!!cards.size && '讲到相关内容时，原图可能自动上屏。保密标记可能漏检，请排除不能公开的图。'}
        {!preparing && !!cards.size && '也会匹配已有发言。'}
      </p>}
      {active && <p id={id + '-revoke'}>撤销后保留手选项，已发送的内容无法收回。</p>}
      {!preparing && speech === 'aliyun' && (!!terms.size || active) && (
        <p>收音中修改用词会更新文字提示，百炼即时热词可点「热词待更新」切换，也可等下次收音。</p>
      )}
      {present && <Preview item={preview.card} close={() => show(null)} />}
    </section>
  )
}
