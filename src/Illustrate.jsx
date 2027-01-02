import { availablePlacement } from './pen/placement.js'
import { CanvasFill } from './CanvasFill.jsx'
import { ModalLayer } from './ModalLayer'
import React, { useState, useRef } from 'react'
import { X, ImagePlus, Search, Sparkles, Trash2, Bookmark } from 'lucide-react'
import { useMaterials } from './materials'
import { artInstruction, directionFor } from './artDirection'
import { tagsFor, houseArt } from './editorial'
import { Artwork, imageTypes, readImage, isGif } from './Media.jsx'
import { PenSample } from './pen/PenShelf.jsx'
import { Shelf } from './Shelf.jsx'
import { chartFor } from './live.js'
import { imageLimitLabel, unlimited, validImageLimit } from './imageLimits.js'
import {
  drawingOffer, grantedProvider, imageProviderName, isImageProvider, photoChoice, photoModeLabel,
} from './artProvider.js'
import { api, routeDefaults, serverAvailable } from './ai.js'
import { assetMetadata, usageFor } from './assetMemory.js'
import { canReview, imageAspect, reviewAsset } from './assetReview.js'
import './assetReview.css'
import { emptyPresentation } from './presentation.js'
import { hasQuickGrant, releaseRecommendations, revokedChoice } from './presentationGrant.js'
import { accountScope, requestAccounts } from './accountScope.js'
import { publicImageTerm } from './legacyPublication.js'
import { manualPhotoSearch, publicPhotoIntent } from './manualPhotoSearch.js'
import { unsupportedPhoto } from './publicMap.js'
import { PresentationPanel } from './PresentationPanel.jsx'
import { searchPublicImages } from './publicPhotoSearch.js'
export { searchPublicImages }

export function Illustrate({
  session: originalSession,
  approval,
  commit,
  draw,
  reserveManual,
  close,
  services,
  setLibrary,
  visuals,
  initialLabel,
  initialAnchor,
  initialTab = 'apply',
  preparing,
  rehearsalServices,
  photoReviewFiles = rehearsalServices?.photoReviewFiles,
  presentation,
  prepared,
  resumeCanvas,
  saveDoc,
  showPoster,
  spokenStop,
  locked,
}) {
  const visible = approval?.fallback
  const session = visible ? {
    ...originalSession,
    title: visible.title, outline: visible.outline, records: visible.records,
    photos: visible.photos, cover: visible.cover, coverSource: visible.coverSource, artPlan: visible.artPlan,
  } : originalSession
  const [doc, changeDoc] = useState(presentation || emptyPresentation)
  const [draft, setDraft] = useState('')
  const original = useRef(doc)
  const favorites = useMaterials()
  const selected = session.library || []
  const available = [...selected, ...favorites.items.filter((a) => !selected.some((s) => s.src === a.src))]
  const [library, changeLibrary] = useState(() =>
    (session.library || []).map((a) => ({ ...a, keywords: a.tags.join('，') })),
  )
  const [automatic, enable] = useState(prepared || session.autoArt !== false)
  const defaultPhotoMode = preparing ? 'auto' : 'manual'
  const [fill, setFill] = useState(() => ({
    photoMode: defaultPhotoMode,
    ...photoChoice(session.canvasFill),
    photoLimit: session.canvasFill?.photoLimit || unlimited,
    draw: grantedProvider(session),
    limit: session.artLimit || unlimited,
  }))
  const appliedFill = useRef(fill)
  const canSearch = !!(serverAvailable && services.includes('deepseek'))
  const offer = drawingOffer(services, routeDefaults)
  const access = {
    ...photoChoice(canSearch && fill),
    photoLimit: fill.photoLimit,
    grant: offer && fill.draw === offer.provider ? offer : null,
    limit: fill.limit,
  }
  const validLimits = (!access.photos || validImageLimit(fill.photoLimit)) &&
    (!access.grant || validImageLimit(fill.limit))
  const name = offer ? imageProviderName(offer.provider) : '云端服务'
  const offerReview =
    serverAvailable && services.includes('gemini') && routeDefaults({ gemini: true }).art !== 'local'
  const candidate = session.artPlan?.next
  const [tab, page] = useState(initialTab)
  const picker = useRef()
  const ready = library.every((a) => a.caption.trim() && tagsFor(a.keywords).length)
  function saveLibrary() {
    if (!ready || (automatic && !validLimits) || !canLeaveDoc()) return
    setLibrary(
      library.map(({ src, caption, keywords, ...metadata }) => ({
        src,
        caption: caption.trim(),
        tags: tagsFor(keywords),
        ...assetMetadata(metadata),
      })),
      automatic,
      automatic ? access : null,
    )
  }
  const [label, setLabel] = useState(initialLabel),
    [term, type] = useState(initialLabel || session.title),
    [gallery, results] = useState([])
  const old = label
    ? session.photos?.[label]
    : session.cover
      ? { src: session.cover, ...session.coverSource }
      : null
  const [penPreview, previewPen] = useState(null)
  const [choice, choose] = useState(old),
    [error, fail] = useState(''),
    [busy, wait] = useState('')
  const missingCredit = choice && unsupportedPhoto(choice)
  const [anchor, setAnchor] = useState(old?.anchor || initialAnchor || '')
  const placement = label ? 'point' : 'cover'
  const branch = session.outline.find((b) => b.label === label)
  const points = branch?.points || []
  const allowAnchor = !!label && !chartFor(points, label)
  const input = useRef()
  const updateAsset = (item, patch) =>
    changeLibrary((list) => list.map((a) => (a === item ? { ...a, ...patch } : a)))
  // A library review follows this panel and session, not the moving transcript.
  const reviewJob = useRef(null)
  React.useLayoutEffect(() => () => reviewJob.current?.abort(), [session.id, tab])
  function review(item) {
    if (busy || reviewJob.current) return
    const job = new AbortController()
    reviewJob.current = job
    run('Gemini 正在识别', async () => {
      try {
        const suggestion = await reviewAsset(item.src, api, undefined, { signal: job.signal })
        if (!job.signal.aborted) updateAsset(item, { suggestion })
      } catch (error) {
        if (!job.signal.aborted) throw error
      } finally {
        if (reviewJob.current === job) reviewJob.current = null
      }
    })
  }
  async function run(name, fn) {
    wait(name)
    fail('')
    try {
      await fn()
    } catch (e) {
      fail(e.message === 'Failed to fetch' ? '网络不可用，可改用本地图片' : e.message)
    } finally {
      wait('')
    }
  }
  const [retrieval, setRetrieval] = useState(null)
  const lostTarget = !!anchor && allowAnchor && points.filter(p=>p===anchor).length !== 1
  const unavailableTarget = () => !availablePlacement(approval, session, label, allowAnchor ? anchor : '')
  const missing = lostTarget || unavailableTarget()
  const blocked = !!(missing || locked || session.needsReview || session.summaryReview || session.showcase)
  const allowed = publicImageTerm(approval, term)
  const accountRevision = useRef(0)
  // A correction, turn, permission change or manual choice invalidates any late result.
  const scope = [
    accountRevision.current,
    session.id,
    session.records?.length,
    session.records?.at(-1)?.text,
    branch?.topicId,
    label,
    anchor,
    term,
    blocked,
    allowed,
    !!approval,
    tab,
    prepared,
    JSON.stringify(branch?.points),
  ].join('\n')
  const target = useRef(), latestApproval = useRef(approval)
  latestApproval.current = approval
  React.useLayoutEffect(() => {
    const controller = new AbortController()
    target.current = { scope, presentation, old: old?.src, controller }
    return () => controller.abort()
  }, [scope, presentation, old?.src])
  const applicable = (ticket) =>
    ticket && !ticket.controller.signal.aborted && target.current?.controller === ticket.controller &&
    scope === ticket.scope && presentation === ticket.presentation && old?.src === ticket.old &&
    (!ticket.intent || publicPhotoIntent(latestApproval.current, term, ticket.intent))
  const [photoTarget, setPhotoTarget] = useState()
  React.useLayoutEffect(() => accountScope.listen(changed => {
    accountRevision.current++
    if (changed.includes('gemini')) reviewJob.current?.abort()
    const writer = requestAccounts('outline', { provider: session.writer })
    if (changed.some(p => p === session.speech || writer.includes(p))) {
      original.current = releaseRecommendations(original.current)
      changeDoc(value => releaseRecommendations(value))
    }
    const reset = { ...fill, photos: false, photoMode: defaultPhotoMode, draw: null }
    appliedFill.current = reset
    setFill(reset)
    results([])
    setRetrieval(null)
    target.current?.controller.abort()
    fail('账号已切换，资料和手选项已保留。请重新确认云端补图与一键授权。')
  }))
  const stalePhoto = !!photoTarget && photoTarget.src === choice?.src && !applicable(photoTarget) &&
    choice?.src !== old?.src
  const offered = applicable(retrieval)
  function search(assisted = false) {
    const ticket = target.current
    if (blocked || !allowed || !applicable(ticket)) return
    results([])
    setRetrieval(null)
    run(assisted ? '正在辨认对象和核对来源' : '查找中', async () => {
      const photoLimit = assisted ? reserveManual('photo') : undefined
      const result = await manualPhotoSearch({
        term, sessionId: session.id, assisted, photoLimit, signal: ticket.controller.signal,
        approval: () => latestApproval.current,
      }, api)
      if (!result || !applicable(ticket)) return
      const { list, intent } = result
      setRetrieval({ ...ticket, intent })
      results(list)
      if (!list.length) fail('没有相关且来源可核对的公有领域或 CC0 图片，可改用本地原件')
    })
  }
  const savingDoc = tab === 'presentation' && !!busy
  function canLeaveDoc() {
    return !savingDoc && ((doc === original.current && !draft.trim()) ||
      window.confirm('资料尚未应用到本场。要放弃这些修改吗？'))
  }
  function dismiss() {
    if (!canLeaveDoc()) return
    reviewJob.current?.abort()
    target.current?.controller.abort()
    close()
  }
  return (
    <ModalLayer
      label={tab === 'presentation' ? '演讲资料' : '画布配图'}
      className={tab === 'presentation' && hasQuickGrant(original.current) ? 'veil grant-curtain' : 'veil'}
      close={dismiss}
      outside={false}
    >
      <section className="dialog image-picker" data-pane={tab}>
        <div className="side-title">
          <h2>{tab === 'presentation' ? '演讲资料' : '画布配图'}</h2>
          <button className="tool" aria-label="关闭" disabled={savingDoc} onClick={dismiss}>
            <X />
          </button>
        </div>
        <div className="tabs">
          <button
            hidden={preparing}
            aria-pressed={tab === 'apply'}
            className={tab === 'apply' ? 'chosen' : ''}
            disabled={!!busy}
            onClick={() => {
              page('apply')
              fail('')
            }}
          >
            本地素材
          </button>
          <button
            aria-pressed={tab === 'library'}
            className={tab === 'library' ? 'chosen' : ''}
            disabled={!!busy}
            onClick={() => {
              page('library')
              fail('')
            }}
          >
            {saveDoc ? '即兴配图' : '自动匹配'}
          </button>
          {saveDoc && (
            <button
              aria-pressed={tab === 'presentation'}
              className={tab === 'presentation' ? 'chosen' : ''}
              disabled={!!busy}
              onClick={() => {
                page('presentation')
                fail('')
              }}
            >
              备用文档
            </button>
          )}
          <button
            hidden={preparing}
            aria-pressed={tab === 'online'}
            className={tab === 'online' ? 'chosen' : ''}
            disabled={!!busy}
            onClick={() => {
              page('online')
              fail('')
            }}
          >
            搜图与生成
          </button>
        </div>
        {error && tab === 'presentation' && <p className="error" role="status">{error}</p>}
        {tab === 'presentation' ? (
          <PresentationPanel
            doc={doc}
            draft={draft}
            setDraft={setDraft}
            fillSummary={[
              access.photos && 'DeepSeek 搜实景' + imageLimitLabel(fill.photoLimit) + ' · ' + photoModeLabel(access.photoMode),
              access.grant && name + ' 生图' + imageLimitLabel(fill.limit),
            ].filter(Boolean).join(' · ')}
            resumeCanvas={resumeCanvas}
            speech={session.speech}
            manualHints={session.manualHints ?? session.hints ?? ''}
            canSummarize={serverAvailable && !!(rehearsalServices?.deepseek || services.includes('deepseek'))}
            rehearsalServices={preparing && serverAvailable ? rehearsalServices : undefined}
            change={changeDoc}
            onLibraryLoad={preparing ? undefined : () => setFill({ ...fill, photos: false, photoMode: 'manual', draw: null })}
            resetAccess={hasQuickGrant(original.current) ? () => {
              if ((doc !== original.current || appliedFill.current !== fill) &&
                  !window.confirm('撤销已生效的一键授权？保留上次应用的手选和补图设置，本次未应用的修改将丢弃。')) return
              const old = revokedChoice(original.current, appliedFill.current, offer, canSearch)
              // Revoking document recommendations must not apply a pending mode change.
              saveDoc(old.doc, { ...old.access, ...photoChoice(old.access.photos && appliedFill.current) })
            } : undefined}
            save={(doc, promptOnly) => {
              if (doc && !promptOnly && !validLimits) return fail('请打开「原位补图」，填写正整数或选择不限次数。')
              saveDoc(doc, doc && !promptOnly ? access : undefined)
            }}
            supplements={<CanvasFill documentMode offer={offer} canSearch={canSearch} photoReviewFiles={photoReviewFiles}
              value={fill} change={setFill} session={session} disabled={!!busy || locked} />}
            preparing={preparing}
            prepared={prepared}
            busy={busy}
            wait={wait}
            locked={locked}
            showPoster={doc === presentation ? showPoster : undefined}
            spokenStop={doc === presentation && appliedFill.current === fill && !draft.trim() &&
              !busy && !locked ? spokenStop : undefined}
          />
        ) : tab === 'library' ? (
          <div className="art-library">
            {prepared && <p className="hint">应用即兴配图后暂停备用文档，并从画布撤下原图。可随时切回。</p>}
            <label className="save-toggle">
              <input type="checkbox" checked={automatic} onChange={(e) => enable(e.target.checked)} />{' '}
              根据本场发言和提纲匹配图片
            </label>
            <p className="hint">
              保留手动选择，再按主题、画风和位置匹配本场素材与内置插画。关键词用逗号分开，每个至少两个字。
            </p>
            {automatic && <CanvasFill offer={offer} canSearch={canSearch} photoReviewFiles={photoReviewFiles}
              value={fill} change={setFill} session={session} disabled={!!busy || locked} />}
            {automatic && offer && (
              <div className="art-fallback">
                <details className="art-brief">
                  <summary>{directionFor(visuals.theme).name} · 查看补图依据与系统提示词</summary>
                  <p>
                    {session.structure?.preparation
                      ? '讲者正在预告下一段，本轮只预查本地素材。'
                      : candidate
                        ? '当前候选 · ' + candidate.subject + '。保存后按最新素材重新判断。'
                        : '当前无需补图。图表、疑问和待核对内容会跳过。'}
                  </p>
                  <p>{artInstruction(visuals.theme, candidate?.placement || 'point')}</p>
                </details>
              </div>
            )}
            {!!favorites.items.length && (
              <>
                <h3>本机收藏</h3>
                <p className="hint">点选后加入本场匹配。移除收藏不会影响已加入的素材。</p>
                <div className="favorites">
                  {favorites.items.map((a) => (
                    <div key={a.id}>
                      <button
                        disabled={library.length >= 8 || library.some((p) => p.src === a.src)}
                        onClick={() =>
                          changeLibrary((list) => [...list, { ...a, keywords: a.tags.join('，') }])
                        }
                      >
                        <Artwork visuals={visuals} src={a.src} alt="" />
                        {a.caption}
                      </button>
                      <button
                        aria-label={'移除收藏 ' + a.caption}
                        title="移除收藏"
                        onClick={() => favorites.remove(a.id)}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
            <details className="art-catalogue">
              <summary>查看 {houseArt.length} 项内置素材与关键词</summary>
              <div className="house-art">
                {houseArt.map((a) => (
                  <div key={a.caption}>
                    <Artwork visuals={visuals} src={a.src} alt={a.caption} />
                    <small>{a.caption}</small>
                    <small title={a.tags.join('、')}>{a.tags.slice(0, 2).join(' · ')}</small>
                  </div>
                ))}
              </div>
            </details>
            {offerReview && library.some((a) => canReview(a.src)) && (
              <p className="hint">
                点击「Gemini
                识别」才会发送该图的压缩预览，按量计费。不会附带发言或提纲。建议需确认后才会填入。
              </p>
            )}
            <input
              ref={picker}
              hidden
              type="file"
              accept={imageTypes}
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (!file) return
                run('读取中', async () => {
                  const src = await readImage(file)
                  const aspect = await imageAspect(src)
                  const filename = file.name.replace(/\.[^.]+$/, '')
                  changeLibrary((l) => [
                    ...l,
                    {
                      src,
                      aspect,
                      keywords: tagsFor(filename).join('，'),
                      caption: Array.from(filename).slice(0, 10).join(''),
                    },
                  ])
                })
              }}
            />
            {library.map((a, i) => {
              const uses = usageFor(session, a.src).length
              return (
                <div className="art-row" key={i}>
                  <Artwork visuals={visuals} src={a.src} alt={a.caption} />
                  <div>
                    <input
                      aria-label={'图片说明 ' + (i + 1)}
                      maxLength={10}
                      placeholder="图片说明"
                      value={a.caption}
                      disabled={!!busy}
                      onChange={(e) => updateAsset(a, { caption: e.target.value })}
                    />
                    <input
                      aria-label={'匹配关键词 ' + (i + 1)}
                      maxLength={100}
                      placeholder="例　步道，公园，散步"
                      value={a.keywords}
                      disabled={!!busy}
                      onChange={(e) => updateAsset(a, { keywords: e.target.value })}
                    />
                  </div>
                  <button
                    className="tool"
                    title="将图片与关键词收藏在本机，便于下一场复用"
                    aria-label={'存入本机收藏 ' + (i + 1)}
                    aria-pressed={favorites.items.some(
                      (f) =>
                        f.src === a.src &&
                        f.caption === a.caption.trim() &&
                        f.tags.join(',') === tagsFor(a.keywords).join(',') &&
                        JSON.stringify(assetMetadata(f)) === JSON.stringify(assetMetadata(a)),
                    )}
                    onClick={() => favorites.save(a)}
                  >
                    <Bookmark />
                  </button>
                  <button
                    className="tool"
                    aria-label={'移除素材 ' + (i + 1)}
                    disabled={!!busy}
                    onClick={() => changeLibrary((l) => l.filter((_, j) => i !== j))}
                  >
                    <Trash2 />
                  </button>
                  <div className="asset-criteria">
                    <input
                      aria-label={'画风 ' + (i + 1)}
                      maxLength={12}
                      placeholder="画风（可选）"
                      value={a.style || ''}
                      disabled={!!busy}
                      onChange={(e) => updateAsset(a, { style: e.target.value })}
                    />
                    <select
                      aria-label={'优先位置 ' + (i + 1)}
                      value={a.placement || ''}
                      disabled={!!busy}
                      onChange={(e) => updateAsset(a, { placement: e.target.value })}
                    >
                      <option value="">位置不限</option>
                      <option value="cover">封面优先</option>
                      <option value="point">分支优先</option>
                    </select>
                    {!!a.aspect && (
                      <small>{a.aspect > 1.12 ? '横图' : a.aspect < 0.88 ? '竖图' : '方图'}</small>
                    )}
                    {!!uses && <small>本场用过 {uses} 处</small>}
                    {offerReview && canReview(a.src) && !a.suggestion && (
                      <button className="link" type="button" disabled={!!busy} onClick={() => review(a)}>
                        Gemini 识别
                      </button>
                    )}
                  </div>
                  {a.suggestion && (
                    <div className="asset-suggestion">
                      <span>
                        建议用「{a.suggestion.caption}」 · {a.suggestion.style}
                      </span>
                      <span>{a.suggestion.keywords}</span>
                      <button
                        type="button"
                        className="link"
                        disabled={!!busy}
                        onClick={() => updateAsset(a, { ...a.suggestion, suggestion: undefined })}
                      >
                        采用建议
                      </button>
                      <button
                        type="button"
                        className="link"
                        disabled={!!busy}
                        onClick={() => updateAsset(a, { suggestion: undefined })}
                      >
                        忽略
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
            {busy && <p role="status">{busy}…</p>}
            {!!library.length && (
              <p className="hint">点书签图标将这张图和关键词存入本机收藏，可在其他画布选用。</p>
            )}
            {favorites.warning && <p className="error">{favorites.warning}</p>}
            {error && <p className="error">{error}</p>}
            {!ready && <p className="error">请为每张图片填写说明和至少一个有效关键词。</p>}
            <div className="cta">
              <button
                className="secondary"
                disabled={!!busy || library.length >= 8}
                onClick={() => picker.current.click()}
              >
                <ImagePlus size={16} />
                添加本场素材
              </button>
              <button className="confirm" disabled={!ready || !!busy || (automatic && !validLimits)} onClick={saveLibrary}>
                保存并应用
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="asset-body" key={tab}>
              <div className="image-position">
                <label>
                  显示位置
                  <select
                    disabled={!!busy}
                    value={label}
                    onChange={(e) => {
                      const v = e.target.value
                      setLabel(v)
                      setAnchor(session.photos?.[v]?.anchor || '')
                      type(v || session.title)
                      choose(
                        v
                          ? session.photos?.[v]
                          : session.cover
                            ? { src: session.cover, ...session.coverSource }
                            : null,
                      )
                      results([])
                      fail('')
                    }}
                  >
                    <option value="">主题封面</option>
                    {session.outline.map((b, i) => (
                      <option value={b.label} key={i}>
                        {b.label}
                      </option>
                    ))}
                  </select>
                </label>

                {allowAnchor && (
                  <label>
                    插图顺序
                    <select value={anchor} onChange={(e) => setAnchor(e.target.value)}>
                      <option value="">话题开头</option>
                      {lostTarget && <option value={anchor} disabled>观点已变化，请重新选择</option>}
                      {points.map((p, i) => (
                        <option key={i} value={p}>
                          {(initialAnchor === p && initialLabel === label ? '当前观点「' : '关联「') + p + '」'}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              {tab === 'apply' ? (
                <Shelf
                  onPreview={previewPen}
                  visuals={visuals}
                  choice={choice?.src}
                  select={choose}
                  library={available}
                  disabled={!!busy}
                  session={session}
                  placement={placement}
                  topicId={label ? branch?.topicId : 'cover'}
                />
              ) : (
                <>
                  <div className="search-row">
                    <input
                      aria-label="搜图关键词"
                      maxLength={40}
                      value={term}
                      placeholder="输入关键词或描述想画的场景"
                      onChange={(e) => type(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing && term.trim() && !busy) search()
                      }}
                    />
                    <button className="secondary" disabled={blocked || !allowed || !!busy} onClick={() => search()}>
                      <Search size={16} />
                      搜图
                    </button>
                  </div>
                  <p className="hint">搜图仅向 Wikimedia Commons 发送关键词。请选择合适的图片并核对来源。</p>
                  {term.trim() && !allowed && <p className="error">请使用公开短语。待核对、已撤回或敏感内容不会发出。</p>}
                  {serverAvailable && services.includes('deepseek') && session.id && (
                    <div className="photo-assist">
                      <button className="secondary" disabled={blocked || !!busy || !allowed}
                        onClick={() => search(true)}>
                        <Sparkles size={15} /> 允许 DeepSeek 找实景
                      </button>
                      <p className="hint">仅发送上方公开短语，按次计费。英文检索词交给 Commons，候选由你确认。{session.canvasFill?.photos ? '本场' + imageLimitLabel(session.canvasFill.photoLimit) : '不限次数'}。产品界面和数据请用原图。</p>
                      {offered && retrieval.intent && <small>{retrieval.intent.subject} · {retrieval.intent.query}{retrieval.intent.remaining != null && ' · 剩余 ' + retrieval.intent.remaining + ' 次'}</small>}
                      {blocked && <small>解除锁定并完成核对后可检索。</small>}
                    </div>
                  )}
                  {offered && gallery.length > 0 && (
                    <div className="gallery">
                      {gallery.map((item) => (
                        <button
                          key={item.source}
                          title={[item.title,item.author,item.license].filter(Boolean).join(' · ')}
                          disabled={!!busy}
                          onClick={() =>
                            run('正在载入', async () => {
                              if (!applicable(retrieval)) return
                              const signal = AbortSignal.any([retrieval.controller.signal, AbortSignal.timeout(15000)])
                              const res = await fetch(item.preview, { signal,
                                credentials:'omit', referrerPolicy:'no-referrer', redirect:'error' })
                              if (!applicable(retrieval)) return
                              if (!res.ok) throw Error('图片加载失败，请选择其他原件')
                              const src = await readImage(await res.blob())
                              if (!applicable(retrieval)) return
                              setPhotoTarget({ ...retrieval, src })
                              choose({ ...item, src })
                            })
                          }
                        >
                          <img src={item.preview} alt={item.title} crossOrigin="anonymous" referrerPolicy="no-referrer" />
                        </button>
                      ))}
                    </div>
                  )}
                  {!prepared && !!services.length && (
                    <details className="art-brief">
                      <summary>
                        {directionFor(visuals.theme).name} · {label ? '分支插图' : '主题封面'}　查看生图提示词
                      </summary>
                      <p>{artInstruction(visuals.theme, placement)}</p>
                    </details>
                  )}
                  <div className="edit-row">
                    {services.map((service) => (
                      <button
                        key={service}
                        disabled={blocked || !!busy || !allowed}
                        onClick={() =>
                          run('生成中', async () => {
                            const ticket = target.current
                            if (blocked || !allowed) return
                            if (isImageProvider(service)) reserveManual(service)
                            const src = await draw(term, service, placement)
                            if (!applicable(ticket)) return fail('目标内容已变更，未采用返回的图片')
                            setPhotoTarget({ ...ticket, src })
                            choose({
                              src,
                              generatedTheme: visuals.theme,
                              ...(isImageProvider(service) && { generatedBy: service }),
                            })
                          })
                        }
                      >
                        <Sparkles size={16} />
                        {service === 'deepseek'
                          ? 'DeepSeek 矢量插画'
                          : service === 'gemini'
                            ? 'Gemini 生图'
                            : 'GPT 生图 · 省量'}
                      </button>
                    ))}
                  </div>
                  {!prepared && !!services.length && (
                    <p className="hint">
                      {services.includes('deepseek') ? 'DeepSeek 适合简洁的几何插画。' : ''}
                      点击后发送画面描述和当前风格提示词，按服务商用量计费。切换风格不会再次生成。
                    </p>
                  )}
                </>
              )}
              {tab === 'apply' && penPreview && (!choice?.src || choice.src === penPreview.src) ? (
                <PenSample large generation={penPreview.generation}
                  entry={penPreview.entry} motion={visuals?.motion} />
              ) : choice?.src ? (
                <div className="img-preview">
                  {tab === 'apply' && <strong>{choice.caption || label || session.title}</strong>}
                  <Artwork visuals={visuals} src={choice.src} alt="配图预览" />
                  {isGif(choice.src) && <small>本机 GIF · 导出 PNG 时保留静帧</small>}
                  {choice.automatic && (
                    <small>
                      {isImageProvider(choice.generatedBy)
                        ? imageProviderName(choice.generatedBy) + ' 自动补图'
                        : choice.generatedBy === 'local'
                          ? '本地图标'
                          : '自动匹配'}{' '}
                      · {choice.caption}
                    </small>
                  )}
                  {choice.generatedTheme && (
                    <button
                      className="link"
                      disabled={favorites.items.some((f) => f.src === choice.src)}
                      onClick={() =>
                        run('读取中', async () => {
                          const caption = choice.caption || label || session.title
                          await favorites.save({
                            src: choice.src,
                            caption: caption.slice(0, 10),
                            keywords: [caption.slice(0, 20), choice.anchor?.slice(0, 20)]
                              .filter(Boolean)
                              .join('，'),
                            generatedTheme: choice.generatedTheme,
                            placement,
                            aspect: await imageAspect(choice.src),
                          })
                        })
                      }
                    >
                      {favorites.items.some((f) => f.src === choice.src) ? '已存入本机收藏' : '存入本机收藏'}
                    </button>
                  )}
                  {favorites.warning && <p className="error">{favorites.warning}</p>}
                  {choice.generatedTheme && (
                    <small>
                      生成风格 · {directionFor(choice.generatedTheme).name}
                      {choice.generatedTheme !== visuals.theme && '　保留原图，可按当前风格重新生成'}
                    </small>
                  )}
                  {choice.author && <small>作者 · {choice.author}　{choice.width} × {choice.height}</small>}
                  {choice.description && <small>{choice.description.slice(0,100)}</small>}
                  {stalePhoto && <p className="error">目标内容已变动，请重新检索。</p>}
                  {missing && <p className="error">这个位置已变化或不能配图，请重新选择。</p>}
                  {missingCredit && <p className="error">无法核对图片的来源或许可，已暂停使用。请重新选择有出处的图片。</p>}
                  {choice.source && !missingCredit && (
                    <a target="_blank" rel="noreferrer" href={choice.source}>
                      {choice.license} · {choice.title}
                    </a>
                  )}
                </div>
              ) : (
                tab === 'apply' && (
                  <div className="img-preview empty-preview">
                    <ImagePlus size={28} aria-hidden="true" />
                    <span>选择素材预览</span>
                  </div>
                )
              )}
            </div>
            <input
              hidden
              type="file"
              accept={imageTypes}
              ref={input}
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) run('读取中', async () => choose({ src: await readImage(file) }))
              }}
            />
            {busy && <p>{busy}…</p>}
            {error && <p className="error">{error}</p>}
            <div className="cta">
              <button
                className="secondary upload-file"
                disabled={!!busy}
                onClick={() => input.current.click()}
              >
                <ImagePlus size={16} />
                图片或 GIF
              </button>
              {old && (
                <button className="secondary" onClick={() => canLeaveDoc() && commit(label, null)}>
                  移除配图
                </button>
              )}
              <button
                className="confirm"
                disabled={missing || !!missingCredit || !choice?.src || !!busy || !!stalePhoto || (!!choice.source && blocked)}
                onClick={() =>
                  !unavailableTarget() && canLeaveDoc() && commit(label, { ...choice, automatic: false, anchor: allowAnchor ? anchor : '' })
                }
              >
                应用到画布
              </button>
            </div>
          </>
        )}
      </section>
    </ModalLayer>
  )
}
