import React, { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, FilePlus2, Plus, Undo2, AlertCircle, ArrowUp, X } from 'lucide-react'
import { materialHint } from './materialHint.js'
import { currentNotices, imageContext, noticeTarget } from './materialIssues.js'
import { checkSummary } from './imageReview.js'
import { readImage } from './Media.jsx'
import { recognizeScan } from './presentationOcr.js'
import { indexPdf } from './presentationPdf.js'
import { textMaterial, receivedFiles } from './materialIntake.js'
import { fileOutcome, finishImport, imageNoticeText, readMaterials, undoReceipt, warningImage } from './materialReceipt.js'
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
  checks,
  reviewImages,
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
  const files = recent?.files || []
  const positions = new Map(files.map((f, i) => [f.slot, i + 1]))
  const showFiles = files.length > 1 || files.some(f => (!f.sections && !f.images) || f.skipped || f.duplicates)
  const available = files.filter(f => f.sections || f.images).length
  const unresolved = warnings.filter(w => w.label && !w.removed).length
  const removed = warnings.filter(w => w.removed).length
  const singleImage = checks.size === 1 ? doc.cards.findIndex(card => checks.has(card)) : -1
  const noticeId = React.useId()
  const undo = recent?.history[0]
  const [expanded, expand] = useState(false)
  const full = !empty || details
  const hasScan = doc.sections.some((s) => s.ocrConfidence !== undefined)
  const quick = useRef(null)
  const focusNext = useRef(false)
  const returnTo = useRef()
  React.useLayoutEffect(() => {
    if (!focusNext.current || busy || status || batch || !quick.current) return
    focusNext.current = false
    const serial = returnTo.current
    returnTo.current = undefined
    const target = serial && (box.current.querySelector('[data-issue="' + serial + '"] button') ||
      box.current.querySelector('.pd-warnings summary'))
    if (target) target.focus()
    else quick.current.focus({ preventScroll: true })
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

  function cancelImport() {
    const job = active.current
    if (!job) return
    // A local decoder can complete after abort. Release the controls now.
    // Late completion and cleanup must still belong to that original job.
    active.current = null
    job.all.abort()
    job.scan.abort()
    if (batch) clearPreview()
    progress(undefined)
    wait('')
    say(job.queued ? '本批及排队的资料已取消，原有资料未改动。' : '已取消，原有资料未改动。')
  }

  async function add(files, choose = false, selection, typed = false, retry) {
    if (!files.length && !selection) return
    const current = active.current
    if (current?.queue && !current.all.signal.aborted && !choose && !selection && current.queue.length < 12) {
      current.queue.push(files)
      current.queued = true
      say('已排队，取消本批会一并取消排队的资料。')
      return
    }
    if (current || busy || (batch && !selection)) {
      if (current) current.declined = (current.declined || 0) + files.length
      say('请在本次整理结束后再添加。')
      return
    }
    const job = {
      queue: choose || selection ? null : [],
      all: new AbortController(),
      scan: new AbortController(),
    }
    active.current = job
    focusNext.current = true
    returnTo.current = retry?.serial
    if (!retry) box.current.closest('.presentation-body').scrollTop = 0
    wait('正在整理资料')
    say('')
    skip(false)
    try {
      const options = {
        readImage, pdf: indexPdf, recognize: recognizeScan, yieldFrame: paint,
        signal: job.all.signal, scanSignal: job.scan.signal,
        progress: value => { if (active.current === job) progress(value) },
      }
      const first = await readMaterials(doc, files, {
        ...options, batch, link: retry?.link, selection, preview: choose,
      })
      if (active.current !== job || job.all.signal.aborted) {
        first.preview?.dispose()
        return
      }
      if (first.preview) {
        preview(first.preview)
        onPending(true)
      } else {
        const results = [first]
        while (job.queue?.length)
          results.push(await readMaterials(results.at(-1).doc, job.queue.shift(), options))
        job.all.signal.throwIfAborted()
        const next = finishImport(report, doc, results, retry, typed ? draft : undefined)
        if (typed && first.added) setDraft('')
        let message = ''
        if (retry) {
          expand(true)
          if (!first.added) message = '这项还未补入，可重新选择或移除。'
          else message = first.notices.some(n => n.label) ? '已补入可用部分，还有项目待处理。' : '已补入这一项。'
        }
        if (job.declined) message += '另有 ' + job.declined + ' 份未排入，请重新添加。'
        say(message)
        update(next)
        if (next.after !== doc) change(next.after)
      }
    } catch (e) {
      if (active.current === job)
        say(job.all.signal.aborted ? '已取消，原有资料未改动。' : materialHint(e))
    } finally {
      if (active.current === job) {
        active.current = null
        if (selection) clearPreview()
        progress(undefined)
        wait('')
      }
    }
  }
  function toggleFailure(item) {
    update({ ...report, notices: report.notices.map(n => n === item ? { ...n, removed: !n.removed } : n) })
    say(item.removed ? '已恢复这一项，可重新选择文件。' : '已从待处理项移除，可在原位恢复。')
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
      <input type="file" hidden ref={replacement} aria-label="替换无法导入的文件"
        onCancel={() => { replacing.current = null }} onChange={e => {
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
            <button type="button" onClick={cancelImport}>取消</button>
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
                <strong>{files.length === 1 && !showFiles && !warnings.length && available ? '本次导入 1 份' : '本场资料'}</strong>
                <small>{summary}</small>
                {hasScan && <small className="pd-scan-tip">图片识别的文字可在详情中核对</small>}
              </div>
              {undo && (
                <button
                  type="button"
                  className="pd-undo"
                  disabled={!!busy}
                  onClick={() => {
                    if (undo.draft && draft) return say('请先处理输入框中的文字，再撤销以恢复原稿。')
                    const restored = undoReceipt(recent, doc)
                    if (!restored) return
                    change(restored.after)
                    if (undo.draft) setDraft(undo.draft)
                    update(restored)
                    say(restored.after === undo.before ? '已撤销上次添加。' : '已撤销添加，冲突图仍需核对。')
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
              {checks.size > 0 && (
                <button type="button" className="pd-review-images" disabled={!!busy}
                  onClick={() => reviewImages(singleImage >= 0 ? singleImage : undefined)}>
                  <AlertCircle size={16} aria-hidden="true" />
                  <span aria-live="polite" aria-atomic="true">
                    {singleImage >= 0 ? '第 ' + (singleImage + 1) : checks.size} 张图不参与本次一键授权
                    <small>{checkSummary(checks)}</small>
                  </span>
                  <span>核对原图</span>
                </button>
              )}
            </div>
          )}
          {(showFiles || !!warnings.length) && (
            <details className="pd-warnings" data-pending={!!unresolved} open={expanded}
              onToggle={e => expand(e.currentTarget.open)}>
              <summary>
                {unresolved ? <AlertCircle size={15} /> : <Check size={15} />}
                <span aria-live="polite" aria-atomic="true">{[
                  files.length && '本次可用 ' + available + ' / ' + files.length + ' 份',
                  unresolved && unresolved + ' 项待处理',
                  removed && removed + ' 项已移除',
                  warnings.length > unresolved + removed && '查看说明',
                ].filter(Boolean).join(' · ')}</span>
              </summary>
              <div className="pd-errors">
                {warnings.map((w, i) => {
                  const position = files.length > 1 && positions.get(w.slot)
                  const { name, target, label } = noticeTarget(w, position, doc.sections)
                  const image = warningImage(w, doc, checks)
                  const context = image === undefined ? '' : imageContext(w, position, doc.cards[image], doc.sections)
                  const description = noticeId + '-' + i
                  return (
                    <div key={w.serial ?? 'note' + i} className="pd-notice" data-issue={w.serial} data-removed={!!w.removed}>
                      <span id={description}>
                        {w.label && target + ' · '}
                        {context && context + ' · '}
                        {w.removed ? name + ' · 已移除' : imageNoticeText(w, image)}
                        {!w.removed && w.detail && <small>{w.detail}</small>}
                      </span>
                      {image !== undefined && <div>
                        <button type="button" disabled={!!busy} aria-describedby={description}
                          onClick={() => reviewImages(image)}>
                          核对第 {image + 1} 张图
                        </button>
                      </div>}
                      {w.label && <div>
                        {!w.removed && <>
                          {w.retry && <button type="button" disabled={!!busy} aria-label={'重试 ' + label}
                            onClick={() => add([w.retry], false, undefined, false, w)}>重试</button>}
                          <button type="button" disabled={!!busy} aria-label={'重新选择 ' + label}
                            onClick={() => { replacing.current = w; replacement.current.click() }}>重新选择</button>
                        </>}
                        <button type="button" disabled={!!busy} aria-label={(w.removed ? '恢复 ' : '移除 ') + label}
                          onClick={() => toggleFailure(w)}>{w.removed ? '恢复' : '移除'}</button>
                      </div>}
                    </div>
                  )
                })}
                {!!files.length && <ol className="pd-outcomes" aria-label="本次文件去向">
                  {files.map((file, i) => <li key={i}>{file.name} · {fileOutcome(file)}</li>)}
                </ol>}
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
