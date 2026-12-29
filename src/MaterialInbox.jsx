import React, { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, FilePlus2, Plus, Undo2, AlertCircle, ArrowUp, X } from 'lucide-react'
import { importNotices, currentNotices } from './materialIssues.js'
import { readImage } from './Media.jsx'
import { recognizeScan } from './presentationOcr.js'
import { indexPdf } from './presentationPdf.js'
import { organizeMaterials, textMaterial, receivedFiles } from './materialIntake.js'
import { ImportIndex } from './PresentationDoc.jsx'

function FileSketch() {
  return (
    <svg
      className="pd-sketch"
      width="112"
      height="74"
      viewBox="0 0 112 74"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M16 64Q48 60 98 63" strokeWidth="5" opacity=".08" />
      <path d="M25 57 21 20Q21 17 24 17H41L46 22H85Q89 22 88 27L85 57Z" fill="#bed0bd" />
      <g transform="rotate(-10 49 39)">
        <rect x="32" y="9" width="36" height="46" rx="3" fill="#fffdf6" />
        <path d="M38 18H52M38 23H59M38 28H56M38 33H51" opacity=".64" />
      </g>
      <g transform="rotate(9 68 36)">
        <rect x="52" y="15" width="38" height="37" rx="3" fill="#fffcf2" />
        <circle cx="78" cy="24" r="3.5" fill="#c95940" stroke="none" />
        <path d="m56 36 9-10 6 6 4-3 11 10H56Z" fill="#99b4a1" strokeWidth="1" />
      </g>
      <path d="M24 59 19 35Q18 32 22 32L90 32Q94 32 93 36L87 59Q86 62 82 62H29Q25 62 24 59" fill="#e7eee1" />
      <path d="M23 37 90 37" opacity=".32" />
      <path d="M51 48H61M56 43V53" strokeWidth="2" />
      <path d="M14 22 10 21M18 13 15 9M96 15 99 11M100 21 105 20" stroke="#be573a" />
    </svg>
  )
}

const paint = () => new Promise((resolve) => setTimeout(resolve, 16))

export function MaterialInbox({
  doc,
  empty,
  change,
  wait,
  busy,
  details,
  toggle,
  onPending,
  picker,
  draft,
  setDraft,
}) {
  const box = useRef()
  const manual = useRef()
  const replacement = useRef()
  const replacing = useRef()
  const active = useRef()
  const [drag, dragging] = useState(false)
  const [status, progress] = useState()
  const [batch, preview] = useState()
  const [report, update] = useState()
  const [notice, say] = useState('')
  const [skipping, skip] = useState(false)
  const recent = report?.after === doc ? report : null
  const warnings = React.useMemo(() => currentNotices(report, doc), [report, doc])
  const full = !empty || details
  const hasScan = doc.sections.some((s) => s.ocrConfidence !== undefined)
  const quick = useRef(null)
  const focusNext = useRef(false)
  React.useLayoutEffect(() => {
    if (!focusNext.current || busy || status || batch || !quick.current) return
    focusNext.current = false
    quick.current.focus({ preventScroll: true })
  }, [busy, status, batch])
  useEffect(
    () => () => {
      active.current?.all.abort()
      active.current?.scan.abort()
      active.current = null
    },
    [],
  )
  useEffect(() => () => batch?.dispose(), [batch])
  function clearPreview() {
    preview(undefined)
    onPending(false)
  }

  async function add(files, choose = false, selection, typed = false, retry) {
    if (!files.length && !selection) return
    const current = active.current
    if (current?.queue && !current.all.signal.aborted && !choose && !selection && current.queue.length < 12) {
      current.queue.push(files)
      say('已加入队列，当前资料整理完成后继续。')
      return
    }
    if (current || busy || (batch && !selection)) {
      say('请在本次整理结束后再添加。')
      return
    }
    const issues = []
    const onIssue = item => issues.push(item)
    const job = {
      queue: choose || selection ? null : [],
      all: new AbortController(),
      scan: new AbortController(),
    }
    active.current = job
    focusNext.current = true
    box.current.closest('.presentation-body').scrollTop = 0
    wait('正在整理资料')
    say('')
    skip(false)
    try {
      let result = await organizeMaterials(doc, files, {
        batch,
        onIssue,
        link: retry?.link,
        selection,
        preview: choose,
        readImage,
        pdf: indexPdf,
        recognize: recognizeScan,
        yieldFrame: paint,
        signal: job.all.signal,
        scanSignal: job.scan.signal,
        progress,
      })
      if (active.current !== job || job.all.signal.aborted) {
        result.preview?.dispose()
        return
      }
      if (result.preview) {
        preview(result.preview)
        onPending(true)
      } else {
        const addedText = typed && result.doc !== doc
        while (job.queue?.length) {
          const next = await organizeMaterials(result.doc, job.queue.shift(), {
            readImage,
            onIssue,
            pdf: indexPdf,
            recognize: recognizeScan,
            yieldFrame: paint,
            signal: job.all.signal,
            scanSignal: job.scan.signal,
            progress,
          })
          result = { doc: next.doc, warnings: [...result.warnings, ...next.warnings] }
        }
        job.all.signal.throwIfAborted()
        if (addedText) setDraft('')
        const notices = [...warnings.filter(w => w !== retry), ...importNotices(result.warnings, issues)]
        say(retry && result.doc !== doc ? '已补入这一项，其他内容保持不变。' : '')
        update({ before: doc, after: result.doc, notices, previous: recent && { ...recent, previous: undefined } })
        if (result.doc !== doc) change(result.doc)
      }
    } catch (e) {
      if (active.current === job)
        say(job.all.signal.aborted ? '已取消，原有资料未改动。' : e.message || '整理失败，请分批添加。')
    } finally {
      if (active.current === job) {
        active.current = null
        if (selection) clearPreview()
        progress(undefined)
        wait('')
      }
    }
  }
  function submitText() {
    if (draft.trim()) add([textMaterial(draft)], false, undefined, true)
  }
  // Capture paste even when the native dialog's close button has focus. Editing
  // in the chapter, rehearsal or library fields must keep native paste behaviour.
  useEffect(() => {
    const panel = box.current.closest('dialog')
    function paste(e) {
      if (e.defaultPrevented || !e.clipboardData) return
      const files = receivedFiles(e.clipboardData)
      const quick = e.target.closest('.pd-quick textarea')
      if (!quick && e.target.closest('input,textarea,select,[contenteditable=true]')) return
      if (quick && draft && !files.length) return
      const text = e.clipboardData.getData('text/plain')
      if (!files.length && !text.trim()) return
      e.preventDefault()
      add(files.length ? files : [textMaterial(text)])
    }
    function over(e) {
      if (!Array.from(e.dataTransfer.types).some((type) => type === 'Files' || type === 'text/plain')) return
      if (
        !e.dataTransfer.types.includes('Files') &&
        e.target.closest('input,textarea') &&
        !e.target.closest('.pd-quick')
      )
        return
      e.preventDefault()
      dragging(!busy && !batch)
    }
    function leave(e) {
      if (!panel.contains(e.relatedTarget)) dragging(false)
    }
    function drop(e) {
      dragging(false)
      const files = receivedFiles(e.dataTransfer)
      if (!files.length && e.target.closest('input,textarea') && !e.target.closest('.pd-quick')) return
      e.preventDefault()
      const text = e.dataTransfer.getData('text/plain')
      if (files.length || text.trim()) add(files.length ? files : [textMaterial(text)])
    }
    // The focused field is temporarily unmounted while a batch is being
    // processed. Native paste may then target the body instead of the modal.
    function whileReading(e) {
      if (active.current && e.target === document.body && panel.open) paste(e)
    }
    document.addEventListener('paste', whileReading)
    const handlers = { paste, dragover: over, dragleave: leave, drop }
    for (const [name, fn] of Object.entries(handlers)) panel.addEventListener(name, fn)
    return () => {
      document.removeEventListener('paste', whileReading)
      for (const [name, fn] of Object.entries(handlers)) panel.removeEventListener(name, fn)
    }
  })
  const input = (ref, choose) => (
    <input
      ref={ref}
      type="file"
      hidden
      multiple
      disabled={!!busy || !!batch}
      aria-label={choose ? '按页选择资料' : '选择文件'}
      onChange={(e) => {
        add([...e.target.files], choose)
        e.target.value = ''
      }}
    />
  )
  const summary = [
    doc.sections.length && doc.sections.length + ' 节',
    doc.terms.length && doc.terms.length + ' 个候选词',
    doc.cards.length && doc.cards.length + ' 张图',
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <div className="pd-inbox" ref={box} data-dragging={drag} data-compact={full}>
      {input(picker, false)}
      {input(manual, true)}
      <input type="file" hidden ref={replacement} aria-label="替换无法导入的文件" onChange={e => {
        const file = e.target.files?.[0]
        const target = replacing.current
        e.target.value = ''
        replacing.current = null
        if (file && target && warnings.includes(target)) add([file], false, undefined, false, target)
      }} />
      {status ? (
        <div className="pd-progress" role="status">
          <div>
            <strong>
              {status.label}
              {status.total > 1 && (
                <small>
                  {' '}
                  {status.done} / {status.total}
                </small>
              )}
            </strong>
            <span>{status.percent}%</span>
          </div>
          <div
            role="progressbar"
            aria-label="整理进度"
            aria-valuenow={status.percent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <span style={{ width: status.percent + '%' }} />
          </div>
          <div>
            <small>仅在本机处理</small>
            {status.scanning && (
              <button
                type="button"
                disabled={skipping}
                onClick={() => {
                  skip(true)
                  active.current?.scan.abort()
                }}
              >
                跳过识字
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                active.current?.all.abort()
                active.current?.scan.abort()
              }}
            >
              取消
            </button>
          </div>
        </div>
      ) : batch ? (
        <fieldset className="presentation-doc">
          <ImportIndex index={batch} accept={(selected) => add([], false, selected)} cancel={clearPreview} />
          {!!batch.warnings.length && (
            <div className="pd-errors" role="alert">
              {batch.warnings.map((s, i) => (
                <div key={i}>{s}</div>
              ))}
            </div>
          )}
        </fieldset>
      ) : (
        <>
          <div className="pd-collector">
            <button
              type="button"
              className="pd-drop"
              disabled={!!busy}
              onClick={() => picker.current.click()}
            >
              {full ? <Plus size={18} /> : <FileSketch />}
              <strong>{drag ? '松开即可添加' : full ? '添加文件' : '拖入资料，或点这里选文件'}</strong>
              {!full && <span>文档、图片、ZIP 压缩包都可以一起放进来</span>}
            </button>
            <div className="pd-quick">
              <textarea
                rows={1}
                ref={quick}
                aria-label="粘贴文字或图片"
                disabled={!!busy}
                data-initial-focus=""
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    submitText()
                  }
                }}
                placeholder={full ? '继续粘贴文字或图片' : '直接粘贴文字或截图，只有一句话也可以'}
              />
              {draft ? (
                <>
                  <button type="button" aria-label="清空输入" onClick={() => setDraft('')} disabled={!!busy}>
                    <X size={16} />
                  </button>
                  <button
                    type="button"
                    className="pd-enter"
                    aria-label="添加文字"
                    disabled={!!busy || !draft.trim()}
                    onClick={submitText}
                  >
                    <ArrowUp size={17} />
                  </button>
                </>
              ) : (
                <kbd aria-hidden="true">{/mac/i.test(navigator.platform) ? '⌘ V' : 'Ctrl V'}</kbd>
              )}
            </div>
          </div>
          {!empty && (
            <div className="pd-result">
              <span className="pd-ok">
                <Check size={17} />
              </span>
              <div role="status">
                <strong>{recent && recent.after !== recent.before ? '整理完成' : '本场资料'}</strong>
                <small>{summary}</small>
                {hasScan && <small className="pd-scan-tip">图片识别的文字可在详情中核对</small>}
              </div>
              {recent && recent.before !== recent.after && (
                <button
                  type="button"
                  className="pd-undo"
                  disabled={!!busy}
                  onClick={() => {
                    change(recent.before)
                    update(recent.previous)
                    say('已撤销上次添加。')
                  }}
                  title="撤销上次添加"
                  aria-label="撤销上次添加"
                >
                  <Undo2 size={15} />
                </button>
              )}
              <button
                type="button"
                className="pd-details-toggle"
                aria-expanded={details}
                disabled={!!busy}
                onClick={toggle}
              >
                {details ? '收起详情' : '查看整理详情'}
                <ChevronDown size={15} />
              </button>
            </div>
          )}
          {!!warnings.length && (
            <details className="pd-warnings">
              <summary>
                <AlertCircle size={15} />
                {recent && recent.before === recent.after ? '本次没有新增资料' : '部分内容未导入或需核对'} · 查看{' '}
                {warnings.length} 条说明
              </summary>
              <div className="pd-errors">
                {warnings.map((w, i) => (
                  <div key={i} className="pd-notice">
                    <span>{w.text}</span>
                    {w.label && <div>
                      {w.retry && <button type="button" disabled={!!busy} aria-label={'重试 ' + w.label}
                        onClick={() => add([w.retry], false, undefined, false, w)}>重试</button>}
                      <button type="button" disabled={!!busy} aria-label={'重新选择 ' + w.label}
                        onClick={() => { replacing.current = w; replacement.current.click() }}>重新选择</button>
                    </div>}
                  </div>
                ))}
              </div>
            </details>
          )}
          {details && (
            <button
              type="button"
              className="pd-manual-pick"
              disabled={!!busy}
              onClick={() => manual.current.click()}
            >
              <FilePlus2 size={15} />
              按页选择文件内容
            </button>
          )}
        </>
      )}
      {notice && (
        <div role="status" className="pd-status">
          {notice}
        </div>
      )}
    </div>
  )
}
