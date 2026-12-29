import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  FolderOpen,
  Save,
  Trash2,
  MonitorPlay,
  ChevronDown,
  LockKeyhole,
  Settings2,
  Pencil,
} from 'lucide-react'
import { Rehearsal } from './PresentationRehearsal.jsx'
import { PresentationDoc } from './PresentationDoc.jsx'
import { Artwork } from './Media.jsx'
import { PresentationGrant } from './PresentationGrant.jsx'
import { applyRecommendations, recheckGrants, releaseRecommendations, reviewProposal, reviewedPlan, toggleProposal } from './presentationGrant.js'
import { recommendedCards } from './recommendedCards.js'
import { recommendedTerms } from './recommendedTerms.js'
import { MaterialInbox } from './MaterialInbox.jsx'
import './materialInbox.css'
import { presentationCue, safePresentation } from './presentation.js'
import { preparePresentation, matchingSections } from './presentationMaterials.js'
import {
  presentationNames,
  loadPresentation,
  savePresentation,
  deletePresentation,
} from './presentationLibrary.js'
import { archiveMessage } from './sessions.js'

export { SpeakerNotes } from './SpeakerNotes.jsx'

export function PosterShelf({ cards, show, locked }) {
  const shown = cards.filter((c) => !c.visibility || c.visibility === 'manual' || c.visibility === 'auto')
  if (!shown.length) return null
  return (
    <div className="poster-shelf">
      <p>
        <MonitorPlay size={15} /> {locked ? '投影已锁定，点图仅在本机预览' : '手动展示 · 点图立即上屏'}
      </p>
      <div>
        {shown.map(({ id, src, title, quickGranted }, i) => (
          <button
            key={id}
            type="button"
            onClick={() => show(src)}
            data-auto-preview={quickGranted || undefined}
            aria-label={(locked ? '预览原图 ' : '展示原图 ') + (title || i + 1)}
          >
            {quickGranted && (
              <span className="poster-cover" aria-hidden="true">
                <LockKeyhole size={16} />
                <span>自动配图</span>
                <small>移入查看</small>
              </span>
            )}
            <Artwork fieldClass="poster-thumb" src={src} alt="" visuals={{ motion: false }} />
            <span>{title || '图片 ' + (i + 1)}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

export function PresentationPanel({
  doc: raw,
  manualHints,
  speech,
  rehearsalServices,
  canSummarize,
  supplements,
  fillSummary,
  resetAccess,
  onLibraryLoad,
  draft,
  setDraft,
  change,
  save,
  preparing,
  prepared,
  busy,
  wait,
  showPoster,
  locked,
}) {
  const doc = useMemo(() => (raw.version === 2 ? raw : preparePresentation(raw)), [raw])
  const grantId = useId()
  const suggestions = useMemo(
    () => ({
      terms: recommendedTerms(doc, manualHints),
      cards: recommendedCards(doc),
    }),
    [doc, manualHints],
  )
  const [selection, setSelection] = useState()
  const review = useMemo(
    () => selection?.doc === doc && selection.manual === manualHints
      ? selection
      : { ...reviewProposal(doc, suggestions), manual: manualHints },
    [doc, selection, suggestions, manualHints],
  )
  const plan = reviewedPlan(review, suggestions)
  function toggleOne(group, index) {
    const updated = toggleProposal(review, group, index)
    setSelection(updated)
    edit(updated.doc)
  }
  const canGrant = !!(plan.terms.size || plan.cards.size)
  const granted = doc.cards.some((c) => c.quickGranted) || doc.terms.some((t) => t.quickGranted)
  const [inboxId, replaceInbox] = useState(0)
  const [pending, setPending] = useState(false)
  const picker = useRef(null)
  const [details, showDetails] = useState(false)
  const [view, setView] = useState('sections')
  const [library, openLibrary] = useState(false)
  const [extra, showExtra] = useState(false)
  const [problem, setProblem] = useState('')
  const selected = doc.terms.filter((t) => t.selected && t.name.trim()).length
  const shared = doc.sections.filter((s) => s.share && !s.private && s.text.trim()).length
  const automatic = doc.cards.filter((c) => !c.visibility || c.visibility === 'auto').length
  const manual = doc.cards.filter((c) => c.visibility === 'manual').length
  const permissions = [
    selected && '已选 ' + selected + ' 个词',
    shared && shared + ' 节供模型参考',
    automatic && automatic + ' 张图可自动展示',
    manual && manual + ' 张图仅手动',
  ]
    .filter(Boolean)
    .join(' · ')
  function toggle() {
    if (!details)
      setView(
        doc.sections.length
          ? 'sections'
          : doc.cards.length
            ? 'images'
            : doc.terms.length
              ? 'terms'
              : 'sections',
      )
    showDetails(!details)
  }
  function chooseView(event, key) {
    const nav = event.currentTarget.parentElement
    const body = nav.closest('.presentation-body')
    setView(key)
    // An expanded grant list can fill the entire dialog above these controls.
    // Keep the chosen button and its first fields together, even on reselect.
    requestAnimationFrame(() => {
      if (!body?.isConnected || !nav.isConnected) return
      const bounds = body.getBoundingClientRect()
      const row = nav.getBoundingClientRect()
      if (row.top < bounds.top || bounds.bottom - row.bottom < Math.min(340, bounds.height - row.height)) {
        body.scrollTop += row.top - bounds.top - 5
      }
    })
  }
  function edit(value) {
    setProblem('')
    note('')
    change(recheckGrants(value))
  }
  function apply(value = doc) {
    if (!empty && !safePresentation(value)) {
      setProblem('资料有误，请检查文字长度或图片格式。原有资料未变动。')
      return
    }
    save(empty ? undefined : value)
  }
  const [names, setNames] = useState([])
  const [name, rename] = useState('')
  const [message, note] = useState('')
  const [test, rehearse] = useState('')
  const [saved, mark] = useState(raw)
  const hit = presentationCue(test, doc.cards)
  const [section] = matchingSections(doc, test, false, hit)
  const empty =
    !doc.outline.trim() &&
    !doc.cards.length &&
    !doc.terms.some((t) => t.name.trim() && (t.selected || t.kind === '手填'))
  const importing = busy === '正在整理资料'
  const inactive = !!busy || pending || !!draft.trim()
  const key = name.trim()
  useEffect(() => {
    presentationNames()
      .then(setNames)
      .catch((e) => note(archiveMessage(e)))
  }, [])
  async function run(action) {
    wait('读写中')
    note('')
    try {
      await action()
      setNames(await presentationNames())
    } catch (e) {
      note(e.name === 'Error' ? e.message : archiveMessage(e))
    } finally {
      wait('')
    }
  }
  function store() {
    const replace = names.includes(key)
    if (replace && !window.confirm('更新本机备用文档「' + key + '」？已存画布中的副本不会改变。')) return
    run(async () => {
      await savePresentation(key, doc, replace)
      mark(raw)
      note('已保存「' + key + '」，新建画布时可从本机载入。')
    })
  }
  function load(next) {
    if (!next || (raw !== saved && !empty && !window.confirm('载入文档将替换当前编辑内容。继续吗？'))) return
    run(async () => {
      const value = await loadPresentation(next)
      // Replacing a draft from the independent library does not carry the
      // previous document's paid illustration choices. Leave the active
      // presentation unchanged until the speaker applies this one.
      onLibraryLoad?.()
      replaceInbox(id => id + 1)
      edit(value)
      showDetails(false)
      openLibrary(false)
      mark(value)
      rename(next)
      rehearse('')
      note('已载入「' + next + '」，应用后本场生效。' +
        (preparing ? '请核对本场的原位补图设置。' : '若需云端补图，请重新选择。'))
    })
  }
  function remove() {
    if (!window.confirm('删除本机备用文档「' + key + '」？当前编辑内容和已存画布仍然保留。')) return
    run(async () => {
      await deletePresentation(key)
      rename('')
      note('已删除本机文档')
    })
  }
  return (
    <>
      <div className="presentation-body">
        {showPoster && <PosterShelf cards={doc.cards} show={showPoster} locked={locked} />}
        <MaterialInbox
          key={inboxId}
          doc={doc}
          empty={empty}
          change={edit}
          wait={wait}
          busy={busy}
          details={details}
          toggle={toggle}
          onPending={setPending}
          picker={picker}
          draft={draft}
          setDraft={setDraft}
        />
        {message && (
          <p className="pd-status" role="status">
            {message}
          </p>
        )}
        {!pending && !importing && resetAccess && !granted && (
          <div className="pd-granted">
            <strong>原一键授权仍有效，应用后才会更新</strong>
            <button type="button" className="pd-grant-reset" disabled={inactive} onClick={resetAccess}>撤销一键授权</button>
          </div>
        )}
        {!pending && !importing && !empty && (granted || canGrant || !!review.omitted.size) && (
          <PresentationGrant
            id={grantId}
            speech={speech}
            doc={doc}
            plan={plan}
            active={granted}
            review={review}
            toggleOne={toggleOne}
            inactive={inactive}
            reset={resetAccess || (() => edit(releaseRecommendations(doc)))}
            preparing={preparing}
          />
        )}
        {!pending && !importing && details && (
          <div className="pd-review">
            <div className="pd-review-nav" role="group" aria-label="整理详情">
              {[
                ['sections', '章节', doc.sections.length],
                ['terms', '重点词', doc.terms.length],
                ['images', '原图', doc.cards.length],
                ['try', '试一句', 0],
              ].map(([key, label, count]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={key === view}
                  disabled={!!busy || (key === 'try' && empty)}
                  onClick={(event) => chooseView(event, key)}
                >
                  {label}
                  {!!count && <small>{count}</small>}
                </button>
              ))}
            </div>
            {view !== 'try' && (
              <PresentationDoc
                value={doc}
                onChange={edit}
                busy={busy}
                wait={wait}
                manualHints={manualHints}
                canSummarize={canSummarize}
                addImages={() => picker.current.click()}
                view={view}
              />
            )}
            {view === 'try' && !empty && (
              <div className="pd-test">
                <Rehearsal
                  doc={doc}
                  manualHints={manualHints}
                  services={rehearsalServices}
                  busy={busy}
                  wait={wait}
                  value={test}
                  change={rehearse}
                >
                  {test.trim() && (
                    <div role="status">
                      {doc.sections.length > 0 && (
                        <span>{section ? '关联「' + section.title + '」' : '暂未归组'}</span>
                      )}
                      {doc.cards.length > 0 &&
                        (hit ? (
                          <>
                            <Artwork
                              src={hit.src}
                              fieldClass="poster-thumb"
                              alt=""
                              visuals={{ motion: false }}
                            />
                            {'会展示「' + (hit.title || '图片 ' + (doc.cards.indexOf(hit) + 1)) + '」'}
                          </>
                        ) : (
                          '暂不出图，请试试更明确的说法。'
                        ))}
                    </div>
                  )}
                </Rehearsal>
              </div>
            )}
          </div>
        )}
        {!pending && !busy && (
          <div className="pd-options">
            {empty && (
              <button type="button" className="pd-details-toggle" aria-expanded={details} onClick={toggle}>
                <Pencil size={15} />
                {details ? '收起详情' : '手动编辑'}
                <ChevronDown size={13} />
              </button>
            )}
            <button type="button" aria-expanded={library} onClick={() => openLibrary(!library)}>
              <FolderOpen size={16} />
              {empty && names.length ? '载入本机资料' : '本机资料'}
              <ChevronDown size={13} />
            </button>
            {!empty && (
              <button type="button" aria-expanded={extra} onClick={() => showExtra(!extra)}>
                <Settings2 size={15} />
                原位补图{fillSummary && <small>{fillSummary}</small>}
                <ChevronDown size={13} />
              </button>
            )}
          </div>
        )}
        {!pending && !importing && library && (
          <div className="pd-library">
            <input
              value={name}
              aria-label="备用文档名称"
              maxLength={60}
              placeholder="资料名称"
              onChange={(e) => {
                rename(e.target.value)
                note('')
              }}
              disabled={inactive}
            />
            <button type="button" onClick={store} disabled={inactive || !key || empty}>
              <Save size={15} /> {names.includes(key) ? '更新本机文档' : '保存到本机'}
            </button>
            {!!names.length && (
              <label>
                <FolderOpen size={15} />
                <select
                  aria-label="载入本机备用文档"
                  value=""
                  disabled={inactive}
                  onChange={(e) => load(e.target.value)}
                >
                  <option value="" disabled>
                    从本机载入
                  </option>
                  {names.map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
            )}
            {names.includes(key) && (
              <button type="button" disabled={inactive} aria-label="删除本机备用文档" onClick={remove}>
                <Trash2 size={16} />
              </button>
            )}
          </div>
        )}
        {!pending && !importing && !empty && extra && supplements}
      </div>
      {problem && (
        <div className="pd-status" role="alert">
          {problem}
        </div>
      )}
      <div className="cta pd-apply pd-grant-actions">
        <p id={grantId + '-current'}>
          <LockKeyhole size={13} />
          {draft.trim()
            ? '按回车添加文字，换行请按 Shift + 回车。'
            : permissions ||
              (empty
                ? '本机整理，不上传文件。'
                : canGrant
                  ? '仅限本场画布，不授权发送全文。'
                  : '可直接提词，也可在详情中选用专名和原图。')}
        </p>
        {prepared && !empty && (
          <button type="button" className="pd-remove-doc" disabled={inactive} onClick={() => save(undefined)}>
            从本场移除
          </button>
        )}
        <button
          type="button"
          className={'pd-regular-use' + (canGrant && !empty ? '' : ' confirm')}
          aria-describedby={grantId + '-current'}
          disabled={inactive || (empty && !prepared)}
          onClick={() => apply()}
        >
          {empty && prepared
            ? '从本场移除'
            : canGrant && !empty
              ? permissions || fillSummary
                ? '按当前设置使用'
                : '仅作提词'
              : preparing
                ? '本场使用'
                : '应用到画布'}
        </button>
        {canGrant && !empty && !pending && !importing && (
          <button
            type="button"
            className="confirm pd-grant-use"
            aria-describedby={grantId + '-current ' + grantId + '-count ' + grantId + '-scope'}
            disabled={inactive}
            onClick={() => apply(applyRecommendations(doc, plan))}
          >
            {granted ? '授权新增并使用' : '一键授权并使用'}
          </button>
        )}
      </div>
    </>
  )
}
