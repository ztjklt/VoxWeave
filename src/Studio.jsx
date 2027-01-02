import { inkPlacement } from './pen/placement.js'
import { ModalLayer } from './ModalLayer'
import React, { useEffect, useRef, useState, useMemo } from 'react'
import {
  X,
  Mic,
  Square,
  ArrowRight,
  FileDown,
  Archive,
  ImagePlus,
  TextCursorInput,
  AudioLines,
  LoaderCircle,
  Trash2,
  History,
  ChevronRight,
  ChevronLeft,
  FileAudio,
  Check,
  Undo2,
  Network,
  PanelsTopLeft,
  SlidersHorizontal,
  Play,
} from 'lucide-react'
import { identifyTopics, literalTurn, mergeTopics, topicStructure, writerContext, withholdRecordedOutline } from './topicFlow.js'
import './topicFlow.css'
import { judgeTurn, liveBatchCount, localCard, localDictationText, localTurnBoundary, repairPool, liveWait, splitLiveTurn, localTurnReady } from './engine/liveTurns.js'
import { threadRequest, reviewSchedule } from './engine/threads.js'
import { relationSchedule } from './engine/relationWindows.js'
import { api as call, localReview, routeDefaults, routes, usable, isCloud, vendors, serviceName, serverAvailable, isDesktop } from './ai'
import { fieldWriter, group2, liveOptions } from './modelGroup.js'
import { AiSettings, SessionModels, ModelReviews, useModelReviews } from './AiPanel'
import { microphone } from './studioMicrophone.js'
import { appendCaptured, closeScreenOrder, screenNotice } from './nextScreen.js'
import { inputAction, inputNotice } from './inputStartup.js'
import { captureReview, gapNotice, retainReview } from './captureReview.js'
import { gapFills } from './gapFills.js'
import { delayedOutline, delayedAudio, delayedDraft, outlineFailure,
  draftRecovery, timedOutline, checkDraftDelivery, recoveryNotice } from './liveRecovery.js'
import { microphoneBatch, canResumeMicrophone, privateWithdrawal, trialExcerpt, trialReviewSession } from './trialDraft.js'
import { recordingGroups, appendRecording, spokenTerms } from './terms.js'
import { missingTerms, reviewText } from './termReview.js'
import { TermField } from './TermTools.jsx'
import { LiveText, TranscriptHeading, MinutesButton } from './LiveText'
import { clockLabel, drafts, speakerHold, speakerCheckFrom, sameSpeakerCheck, speakerNotes, speakerSession } from './listen'
import { lakeAsset, soundtrack } from './model'
import { Illustrate } from './Illustrate'
import { launchChanges } from './launchReview.js'
import { LaunchReview, LiveTerms, ServiceChange } from './LaunchReview.jsx'
import { useArtChoice } from './ArtModes.jsx'
import { KeyPreparation } from './KeySettings.jsx'
import { liveKeyPlan } from './accountScope.js'
import { SpeakerNotes } from './PresentationPanel.jsx'
import { speakerGuide } from './presenterContext.js'
import { hasQuickGrant, releaseRecommendations } from './presentationGrant.js'
import { accountScope, accountChanged } from './accountScope.js'
import { accountHandoff } from './accountHandoff.js'
import { reopenMaterials, writingScope, scopeIsCurrent } from './presentationScope.js'
import { presentationHintList, presentationHints } from './presentationMaterials.js'
import { offerOriginalPicker, activePresentation, initialArtLimit, retainedPosterHolds } from './presentation.js'
import { useVisualGuide } from './VisualGuide.jsx'
import { analysisInput, attachEvents, isPrivate, forecast } from './meetingGraph.js'
import { stageView } from './editorial'
import { PhotoSuggestions } from './CanvasFill.jsx'
import { useCanvasFill } from './useCanvasFill.js'
import { fillAccess, manualImageAttempt } from './engine/canvasFill.js'
import { fillUsage } from './imageLimits.js'
import { useAutoArt } from './useAutoArt'
import { imageProviderName } from './artProvider.js'
import { liveBudget, liveAvailability, reopenedBudget, reserveLive, startRestoredBudget } from './liveBudget.js'
import { LiveBudget } from './LiveBudget.jsx'
import { WorkStatus } from './WorkStatus'
import { createShadow } from './engine/adapters.js'
import { prepareFocus, focusForScreen, stableDraftFocus } from './engine/shortFocus.js'
import { EnginePanel } from './engine/EnginePanel.jsx'
import { useClosingReview } from './engine/ClosingReview.jsx'
import { useSessionSections } from './engine/SessionSections.jsx'
import { useResearch } from './engine/useResearch.js'
import { useResearchPanel } from './engine/ResearchPanel.jsx'
import { useOriginal } from './engine/useOriginal.js'
import { fieldArtStage } from './engine/fieldArt.js'
import { projectStage, engineMode, bindProposals, screenSources } from './engine/project.js'
import { captureVeto, keepWithdrawnPosters, posterFragments, posterStopOffer } from './engine/captureVeto.js'
import { usePosterStop } from './PosterStop.jsx'
import { sameCameraRank } from './engine/graph.js'
import { legacyProjection, modelSource, presenterSourceNotes } from './legacyPublication.js'
import { pendingProjection, reportText } from './reportPolicy.js'
import { snapshotFor, unpackProposals } from './engine/storage.js'
import { checkedOverviewFocus, readFieldBookmark } from './fieldBookmark.js'
import { readArrangement } from './engine/arrangementStorage.js'
import { transcribeFile } from './recording'
import {
  archiveMessage,
  downloadFile,
  deskData,
  startArchive,
  saveSession,
  saveVersion,
  listLibrary,
  loadSession,
  removeSession,
} from './sessions'
import { SaveDialog } from './CanvasLibrary.jsx'
import { archiveStep, scheduleArchive, workingBookmark } from './archiveWrite.js'
import { parseNotes, editNotes, asNotes, startsTurn, fieldTextLimits } from './live'
import { TranscriptReview } from './Corrections.jsx'
import { spellingClue, applySpellingClue } from './spellingClue.js'
import { nameReviews, currentNameReview, dockName, reviewTargets, currentReview, reviewDraft } from './nameReview.js'
import { correctionUndo, rehearsalRows, transcriptRows, retainPointSources } from './corrections.js'
import { literalCorrections } from './engine/spokenCommands.js'
import { restoreValueSources, screenValuePhotos, valueArchiveFields, valueCorrectionPatch } from './engine/valueRestore.js'
import { privateCorrectionNotice, recordedExcerpt } from './engine/recordedExcerpt.js'
import { correctionTarget } from './outlineCorrection.js'
import { AnimationOverlay } from './AnimationOverlay.jsx'
import { createHintScope } from './engine/hintScope.js'
import { allowedBeat, contextPayload } from './asrSession.js'
import { resolveSpokenChoice, spokenRevision } from './engine/spokenEdits.js'
import { evidenceScope, introducedScope } from './engine/evidence.js'

const example =
  '公共空间：把河岸留给步行的人；让街角有地方坐下\n通勤时间：步行 30 分钟；骑车 10 分钟\n城市记忆：保住老店和街坊；旧厂房变成展厅\n社区关系：在公园里认识邻居；一起照料小花园'

export function StudioSetup({ close, enter, visuals }) {
  const [keys, setKeys] = useState({})
  const [exploreChoice, startExploring] = useState(() =>
    new URLSearchParams(location.search).has('engine') ? engineMode(location.search) === 'on' : null)
  const [animationChoice, toggleAnimation] = useState(null)
  const animationOn = animationChoice ?? keys?.animation === true
  const [cleanTurns, setCleanTurns] = useState(false)
  const [trial, trialState] = useState('')
  const sampleRequest = useRef()
  useEffect(() => () => sampleRequest.current?.abort(), [])
  async function tryAudio() {
    trialState('loading')
    const controller = new AbortController()
    sampleRequest.current = controller
    try {
      const result = await fetch(soundtrack, { signal: controller.signal })
      if (!result.ok) throw Error()
      const sample = await result.blob()
      if (!controller.signal.aborted)
        enter({
          title: 'AI 与创造力',
          subtitle: '人类独特的价值在哪里？',
          speech: keys.speakers ? 'whisper-speakers' : 'whisper',
          hints: '人工智能、一叶小舟、构图、创作者',
          writer: keys.qwen ? 'qwen' : 'excerpt',
          saving: false,
          outline: [],
          records: [],
          review: true,
          animation: animationOn,
          sample,
        })
    } catch {
      if (!controller.signal.aborted) trialState('error')
    }
  }
  const [saved, history] = useState([]),
    [saving, remember] = useState(true),
    [tab, show] = useState('new')
  const [archiveError, reportFailure] = useState('')
  useEffect(() => {
    listLibrary()
      .then(history)
      .catch((e) => {
        reportFailure(archiveMessage(e))
        remember(false)
      })
  }, [])
  const [settings, showSettings] = useState(false)
  const [overrides, select] = useState({})
  const [title, setTitle] = useState(''),
    [subtitle, setSubtitle] = useState(''),
    [hints, setHints] = useState('')
  useEffect(() => {
    if (!serverAvailable || settings) return
    const controller = new AbortController()
    call('status', {}, controller.signal).then(setKeys).catch(() => {})
    return () => controller.abort()
  }, [settings])
  const defaults = routeDefaults(keys)
  const speech = usable(keys, overrides.speech) ? overrides.speech : defaults.speech
  const [liveLimit, setLiveLimit] = useState(0)
  const art = useArtChoice(keys, visuals, hints, speech, overrides.writer, exploreChoice)
  const writers = { ...(speech === 'local' && { local: '本地提纲' }), ...routes.writer.options }
  const writer = Object.hasOwn(writers, overrides.writer) && usable(keys, overrides.writer)
    ? overrides.writer
    : art.prepared && speech === 'local' ? 'excerpt' : defaults.writer
  const reviews = useModelReviews(writer)
  const { structure: reviewStructure, relations: reviewRelations } = reviews
  const changes = launchChanges(keys, 'voice', { speech, writer }, overrides)
  const cloudAnimation = animationOn && keys.animationAI
  const cloud = [writer, speech].some(isCloud) || cloudAnimation || keys.asrAI || !!art.options.startFill
  const modelNote = cloud
    ? [isCloud(speech) && '音频送至 ' + vendors[speech], isCloud(writer) && '文字送至 ' + serviceName(writer),
        cloudAnimation && '公开发言送至云端编排动画', keys.asrAI && '疑似同音词送至云端消歧',
        art.options.startFill && '按需联网配图']
        .filter(Boolean)
        .join('，') + ' · 可能计费'
    : '本机处理 · 无 API 费用'
  const explore = art.prepared || (exploreChoice ?? (writer === group2 || speech === 'aliyun' || !!art.options.startFill))
  const keyPlan = liveKeyPlan(keys, speech, writer, art.options.startFill, animationOn)
  function create(recordNow) {
    if (changes.length || keyPlan.waiting) return
    if (!art.confirmAccount(speech !== 'local' && writer === 'deepseek' ? liveLimit : undefined)) return
    enter({
      title: title.trim() || '现场试讲',
      subtitle: subtitle.trim(),
      speech,
      writer,
      ...(speech !== 'local' && writer === 'deepseek' && { startLiveLimit: liveLimit }),
      hints: art.hints,
      manualHints: hints.trim(),
      saving,
      outline: [],
      records: [],
      review: localReview(keys, speech),
      ...liveOptions(writer, explore, reviewStructure, reviewRelations),
      ...art.options,
      animation: animationOn,
      cleanTurns,
      recordNow,
    })
  }
  return (
    <ModalLayer label="新建现场画布" close={close}>
      <section className="dialog setup">
        <div className="side-title">
          <h2>新建现场画布</h2>
          <button aria-label="关闭" className="tool" onClick={close}>
            <X />
          </button>
        </div>
        {archiveError && <p role="alert">{archiveError}</p>}
        {!!saved.length && (
          <div className="tabs">
            <button className={tab === 'new' ? 'chosen' : ''} onClick={() => show('new')}>
              新建
            </button>
            <button className={tab === 'history' ? 'chosen' : ''} onClick={() => show('history')}>
              <History size={15} />
              最近画布 · {saved.length}
            </button>
          </div>
        )}
        {tab === 'history' && saved.length ? (
          <div className="saved-list">
            {saved.map((entry) => (
              <div key={entry.id}>
                <button
                  onClick={() =>
                    loadSession(entry.id)
                      .then(enter)
                      .catch((e) => reportFailure(archiveMessage(e)))
                  }
                >
                  <strong>{entry.title}</strong>
                  <small>
                    {new Date(entry.updated).toLocaleString('zh-CN')}　{entry.topics} 个话题 ·{' '}
                    {entry.versions.length} 个存档
                  </small>
                </button>
                <button
                  className="tool"
                  aria-label={'删除保存的' + entry.title}
                  onClick={async () => {
                    if (
                      !window.confirm(
                        '永久删除「' +
                          entry.title +
                          '」及其原文、讲者备注、观众投稿和全部 ' +
                          entry.versions.length +
                          ' 个存档？',
                      )
                    )
                      return
                    try {
                      await removeSession(entry.id, entry)
                      history(await listLibrary())
                    } catch (e) {
                      reportFailure(archiveMessage(e))
                    }
                  }}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              create(false)
            }}
          >
            <label>
              主题
              <input
                data-initial-focus=""
                maxLength={11}
                placeholder="选填，默认为现场试讲"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label>
              副标题
              <input
                maxLength={16}
                placeholder="一句想讨论的问题（选填）"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="setup-models"
              aria-haspopup="dialog"
              aria-label="模型设置"
              onClick={() => showSettings(true)}
            >
              <SlidersHorizontal size={17} />
              <span>
                模型设置
                <small>{routes.speech.options[speech]} · {writers[writer]}</small>
              </span>
              <ChevronRight size={16} />
            </button>
            {speech !== 'local' && (
              <>
                <TermField
                  label="专有名词"
                  placeholder="人名、公司名、英文缩写，或一键载入场景词表（选填）"
                  value={hints}
                  onChange={setHints}
                />
              </>
            )}
            {art.buttons}
            <LaunchReview art={art} status={keys} speech={speech} writer={writer} changes={changes}
              title={title.trim() || '现场试讲'} explore={explore}
              limit={liveLimit} onLimit={setLiveLimit} review={explore && fieldWriter(writer) && (reviewStructure || reviewRelations)} animation={animationOn} />
            <ServiceChange changes={changes} accept={() => select({ ...overrides,
              ...Object.fromEntries(changes.map(({task, after}) => [task, after])),
            })} />
            <label className="save-toggle">
              <input type="checkbox" disabled={art.prepared} checked={explore} onChange={(e) => startExploring(e.target.checked)} />
              启用实时画布（配图按上方设置，分享和知识检索另行开启）
            </label>
            {explore && fieldWriter(writer) && (reviewStructure || reviewRelations) && (
              <small className="setup-reviews">
                {writer === 'deepseek' ? '已启用 DeepSeek V4 Pro 复核，另计费。' : '已启用云端复核，另计费。'}可在模型设置中调整。
              </small>
            )}
            <label className="save-toggle">
              <input type="checkbox" checked={animationOn} onChange={(e) => toggleAnimation(e.target.checked)} />
              讲者端显示 2D 动画浮窗，支持本场回放{keys.animationAI ? '（云端编排，可能计费）' : '（本机生成）'}
            </label>
            <label className="save-toggle">
              <input type="checkbox" checked={cleanTurns} onChange={(e) => setCleanTurns(e.target.checked)} />
              整理提纲时跳过疑似口误和重复句，保留原文供核对
            </label>
            <label className="save-toggle">
              <input type="checkbox" checked={saving} onChange={(e) => remember(e.target.checked)} />
              {isDesktop ? '在这台电脑上' : '在此浏览器'}自动保存画布、原文、讲者备注和投稿
            </label>
            <details className="setup-info">
              <summary>{modelNote}</summary>
              <p className="fine">
                {cloud
                  ? (isCloud(speech)
                      ? '音频和专名提示将发送到 ' + vendors[speech] + '。'
                      : speech.startsWith('whisper')
                        ? 'Whisper 在本机听写。'
                        : '') +
                    (isCloud(writer) ? '发言文字和提纲将发送到 ' + serviceName(writer) + '。' : '') +
                    '云端调用可能计费。'
                  : (speech.startsWith('whisper') ? 'Whisper 在本机听写。' : '') +
                    (writer === 'qwen' ? '千问 3 在本机提炼观点。' : '') +
                    '当前流程不调用收费 API。'}
                {speech !== 'local' ? '请先征得发言者同意。' : ''}
                {speech === 'whisper-speakers' ? '按声音粗分发言人。' : ''}
                {speech === 'aliyun' && '实时字幕和定稿均由百炼 Fun-ASR 返回。'}
                {explore && fieldWriter(writer) && '定稿后会较快逐段整理，连续发言时可能增加请求次数。'}
                {keys.whisper && speech === 'gemini' && '本机实时出字，停顿后 Gemini 听完整段再定稿。'}
                {localReview(keys, speech) ? '长段复听在本机进行，音频不落盘。' : ''}
                {writer === 'excerpt' ? '摘录保留原句片段，可随时校对。' : ''}
              </p>
            </details>
            {keys.whisper && (
              <button type="button" className="trial" disabled={trial === 'loading'} onClick={tryAudio}>
                <AudioLines size={21} />
                <span>
                  {trial === 'loading'
                    ? '读取示例中…'
                    : trial === 'error'
                      ? '载入失败，点击重试'
                      : '试跑 92 秒访谈录音'}
                  <small>Whisper 转写 · {keys.qwen ? '千问 3 整理' : '原文摘录'} · 不自动保存</small>
                </span>
                <ArrowRight size={16} />
              </button>
            )}
            <KeyPreparation compact status={keys} ids={keyPlan.ids} update={setKeys} />
            <div className="cta">
              <button
                type="button"
                className="city-example"
                onClick={() =>
                  enter({
                    title: '一座湖畔城市',
                    saving: false,
                    cover: lakeAsset,
                    subtitle: '什么让我们愿意留下？',
                    speech: 'local',
                    writer: 'local',
                    outline: parseNotes(example),
                    records: [],
                  })
                }
              >
                试用城市提纲
              </button>
              <button className={speech === 'local' ? 'confirm' : 'secondary'} type="submit" disabled={!!changes.length || keyPlan.waiting}>
                创建画布
              </button>
              {speech !== 'local' && (
                <button type="button" className="confirm" disabled={!!changes.length || keyPlan.waiting} onClick={() => create(true)}>
                  <Mic size={15} />
                  创建并收音
                </button>
              )}
            </div>
          </form>
        )}
      </section>
      {art.dialog}
      {settings && (
        <AiSettings
          initialTab="session"
          close={() => showSettings(false)}
          onStatus={setKeys}
          onDefaultsChanged={(task) => select(({ [task]: removed, ...rest }) => rest)}
          sessionOptions={
            <SessionModels
              speech={speech}
              writer={writer}
              speechList={Object.entries(routes.speech.options).filter(([id]) => usable(keys, id))}
              writerList={Object.entries(writers).filter(([id]) => usable(keys, id))}
              onSpeech={(id) =>
                select({
                  ...overrides,
                  speech: id,
                  ...(id !== 'local' && writer === 'local' && { writer: 'excerpt' }),
                  ...(id === 'local' && writer === 'excerpt' && { writer: 'local' }),
                })
              }
              onWriter={(id) => select({ ...overrides, writer: id })}
              changed={Object.keys(overrides).length > 0 || reviews.changed}
              reset={() => {
                select({})
                reviews.reset()
              }}
            >
              {explore && fieldWriter(writer) && (
                <ModelReviews
                  direction
                  writer={writer}
                  structure={reviewStructure}
                  relations={reviewRelations}
                  setStructure={reviews.setStructure}
                  setRelations={reviews.setRelations}
                />
              )}
              <div className="ai-note">{modelNote}</div>
            </SessionModels>
          }
        />
      )}
    </ModalLayer>
  )
}

export function useStudio({
  say,
  dismissNotice,
  captionInput,
  pauseProjection,
  narrating,
  presenting,
  openPanel,
  panelOpen,
  openMinutes,
  resetCamera,
  positions,
  followPage,
  visuals,
  paused,
  width,
  infinite,
  fieldArt,
  canvasView,
  overviewFocus,
  fieldPosition,
  resetField,
  artBlocked,
  fieldDecision,
  activateField,
  showPoster,
}) {
  const [desk, setDesk] = useState(deskData)
  const presentation = activePresentation(desk)
  const materialEpoch = useRef(0)
  const activeMaterials = useRef(presentation)
  activeMaterials.current = presentation
  const [archive, showArchive] = useState(false)
  const microphoneNotes = useRef(null)
  const [tail, setTail] = useState(null)
  const stoppingMic = useRef(null)
  // This capture's private additions never enter session, canvas() or a source.
  const localFills = useRef(null)
  const fillVisit = useRef(null)
  const [inputChange, changeInput] = useState(0)
  const [gapVisit, visitGap] = useState(null)
  const gapWarning = useRef('')
  const archiveCursor = useRef(null)
  const correctionWrite = useRef(null)
  const correctionTicket = correctionWrite.current
  const [saveError, setSaveError] = useState(false)
  const [session, set] = useState(null),
    [draft, type] = useState(''),
    [state, status] = useState('')
  const [listening, listen] = useState(false),
    [seconds, setSeconds] = useState(0),
    [warning, warn] = useState('')
  const writerWarning = useRef('')
  const failedWriterNotice = useRef('')
  const trialWriter = isDesktop && globalThis.zhiyu?.build?.trial === true
  const [slowDraft, setSlowDraft] = useState(null)
  const excerptCards = useRef(new WeakMap())
  function resetWriterNotices() {
    setSlowDraft(null)
    excerptCards.current = new WeakMap()
    if (failedWriterNotice.current) dismissNotice?.(failedWriterNotice.current)
    failedWriterNotice.current = ''
    writerWarning.current = ''
  }
  const draftHealth = useRef(null)
  if (!draftHealth.current) draftHealth.current = draftRecovery()
  function clearWarning(message) {
    if (!message) return
    warn(old => old === message ? '' : old)
    dismissNotice?.(message)
  }
  const [vocabulary, setVocabulary] = useState(null)
  const [partial, preview] = useState(''),
    [checking, setChecking] = useState(false),
    [thinking, wait] = useState(false),
    [committed, mark] = useState(null)
  const [error, setError] = useState(''),
    [edit, setEdit] = useState(false),
    [picture, pick] = useState(false)
  const [correction, correct] = useState(null),
    [prior, setPrior] = useState(null)
  const [reviewRequest, setReviewRequest] = useState(null)
  const reviewNotice = useRef(null)
  function forgetReview() {
    if (reviewRequest?.phase === 'open') correct(null)
    setReviewRequest(null)
  }
  const undoButton = useRef(null)
  React.useLayoutEffect(() => {
    if (prior?.restorePending) undoButton.current?.scrollIntoView({ block: 'nearest' })
  }, [prior?.restorePending])
  const [revisedTurn, showRevision] = useState(null)
  const [animationEvent, setAnimationEvent] = useState(null)
  const animationBlocked = useRef(false)
  const animationHidden = !!(artBlocked || picture || archive || correction || edit || canvasView ||
    session?.needsReview || session?.summaryReview)
  animationBlocked.current = animationHidden
  const animationDismissed = useRef(false)
  // Every finalized sentence's beat is stored here as one segment of the
  // whole piece, in order. Display is transient; this library is the source
  // of truth for the joined animation played after speech and map settle.
  const animationSegments = useRef([])
  const [animationCount, setAnimationCount] = useState(0)
  const [replay, setReplay] = useState(null)
  const replayRef = useRef(null)
  const replayStarted = useRef(false)
  const hadSession = useRef(false)
  const updateReplay = React.useCallback((value) => {
    setReplay((prev) => {
      const next = typeof value === 'function' ? value(prev) : value
      replayRef.current = next
      return next
    })
  }, [])
  const saveAnimationSegment = React.useCallback((beat) => {
    if (!beat?.animation || beat.animation.phase === 'waiting') return false
    if (!(beat.animation.asset || beat.animation.duel)) return false
    const duplicate = animationSegments.current.some((b) =>
      beat.index != null
        ? b.index === beat.index
        : beat.id != null ? b.id === beat.id : b.text && b.text === beat.text,
    )
    if (duplicate) return false
    animationSegments.current.push(beat)
    setAnimationCount(animationSegments.current.length)
    // Segments arriving after the closing replay starts are still appended to
    // the joined list without interrupting the current playback position.
    updateReplay((r) => (r ? { ...r, list: animationSegments.current.slice() } : r))
    return true
  }, [updateReplay])
  const closeAnimation = React.useCallback(() => {
    animationDismissed.current = true
    updateReplay(null)
    setAnimationEvent(null)
  }, [updateReplay])
  const startReplay = React.useCallback((manual = false) => {
    // Join the saved per-sentence segments into one continuous piece.
    const list = animationSegments.current.slice()
    if (!list.length) return
    animationDismissed.current = false
    if (!manual) replayStarted.current = true
    const first = { index: 0, list, playing: true, done: false, at: Date.now(), beatMs: 3300 }
    updateReplay(first)
    setAnimationEvent(list[0])
  }, [updateReplay])
  const current = useRef(null),
    capture = useRef(null),
    queue = useRef([]),
    inFlight = useRef([]),
    jumpTo = useRef(null),
    doing = useRef(false),
    bottom = useRef(null),
    fileInput = useRef(null)
  const meter = useRef(null)
  // Presenter only. This ref is deliberately outside session, stage and canvas().
  const shadow = useRef(null)
  const sound = useOriginal(say)
  const activeEngine = useRef('legacy')
  // A capture callback outlives the render that launched it. In particular
  // "start and record" switches views and creates the microphone together.
  const liveCanvas = useRef(infinite)
  liveCanvas.current = infinite
  const [mode, setMode] = useState('legacy')
  const previousProjection = useRef(null)
  const projectedInputs = useRef()
  const architecture = useRef(null)
  const relationLane = useRef(null)
  const [quick, setQuick] = useState(null)
  const [proofs, setProofs] = useState(new Map())
  const [formulaReviews, setFormulaReviews] = useState([])
  // Key by record identity, never a mutable row number. This is presenter
  // state only. It is neither included in sessions nor sent to viewers.
  const [unpublished, setUnpublished] = useState(new Map())
  const [termNotes, setTermNotes] = useState(new Map())
  const termOmissions = useMemo(() => {
    if (!presentation || typeof session?.manualHints !== 'string') return {}
    const list = presentationHintList(presentation, session.manualHints)
    return list.hints === session.hints ? { withheld: list.withheld, exceeded: list.exceeded } : {}
  }, [presentation, session?.manualHints, session?.hints])
  const repairs = useRef(null)
  if (!repairs.current) repairs.current = repairPool()
  const shortGate = useRef(null)
  function clearProofs() {
    posterStop.reset()
    microphoneNotes.current = null
    localFills.current?.clear()
    localFills.current = null
    gapWarning.current = ''
    visitGap(null)
    forgetReview()
    repairs.current = repairPool()
    showRevision(null)
    setUnpublished(new Map())
    setTermNotes(new Map())
    setQuick(null)
    setProofs(new Map())
    setFormulaReviews([])
  }
  const trial = useRef(false)
  function connectEngine(next, value) {
    activeEngine.current = value
    setMode(value)
    if (value === 'on' || value === 'preview' || next.guardSources || next.engineV2) trial.current = true
    if (!shadow.current && (value !== 'legacy' || trial.current)) {
      shadow.current = createShadow(next.id)
      if (literalCorrections(next)) restoreValueSources(next, shadow.current)
      else shadow.current.sync(
        next.records,
        next.outline.map((b) => ({ id: b.topicId, label: b.label })),
        { restoring: true, snapshot: next.engineV2 },
      )
      next.judgments = next.engineV2?.actions || []
      next.suggestions = unpackProposals(next.engineV2, shadow.current.rows)
      if (!next.routeBook && next.engineV2?.arrangement) {
        const book = readArrangement(next, next.engineV2.sources, next.engineV2.arrangement)
        if (book) next.routeBook = book
      }
    }
    if (value === 'legacy' && !trial.current) shadow.current = null
  }
  function changeEngine(nextMode, preserveHold = false) {
    setQuick(null)
    const next = { ...current.current, ...fillAccess(null) }
    connectEngine(next, nextMode)
    current.current = next
    set(next)
    resetField(preserveHold)
    say(
      nextMode === 'on'
        ? '本场已启用新版画布，自动生图需单独授权'
        : nextMode === 'preview'
          ? '仅讲者预览新版画布'
          : '独立投影沿用原版画布',
    )
  }
  const turn = useRef([]),
    micStart = useRef(Infinity),
    posterStart = useRef(0),
    boundary = useRef(0),
    nextBatch = useRef(),
    followNew = useRef(followPage),
    browsing = useRef(false),
    showingOverview = useRef(false),
    failed = useRef(false)
  followNew.current = followPage
  // Keep withdrawals in force across microphone restarts in this room.
  // Only a change of approved hints may reinstate a removed spelling.
  const hintGuard = useRef(null)
  function hintsFor(owner) {
    if (!hintGuard.current || hintGuard.current.id !== owner?.id)
      hintGuard.current = { id: owner?.id, scope: createHintScope(owner?.hints) }
    return hintGuard.current.scope
  }
  function guardedContext(owner, hints, theme) {
    return hintsFor(owner).filter(contextPayload(owner, hints, theme))
  }
  function update(patch) {
    if (patch.hints != null) hintsFor(current.current).update(patch.hints)
    if (patch.records && animationSegments.current.length) {
      // An edit, split, withdrawal or corrected number invalidates not only
      // the frame but subsequent beats that can carry it as context.
      const next = { ...current.current, ...patch }
      const { blocked } = screenSources(next, next.records)
      const first = animationSegments.current.findIndex(({ index, text }) =>
        index != null && (blocked.has(index) || next.records[index]?.text.trim() !== text.trim()))
      if (first !== -1) {
        animationSegments.current.length = first
        setAnimationCount(first)
        updateReplay(null)
        setAnimationEvent(null)
      }
    }
    if (patch.records || patch.outline) showRevision(null)
    if (!followNew.current && patch.records && !Object.hasOwn(patch, 'overview'))
      patch = { ...patch, overview: showingOverview.current }
    if (patch.outline) patch = { ...patch, outline: identifyTopics(patch.outline, current.current?.outline) }
    if (patch.records && shadow.current)
      shadow.current.sync(
        patch.records,
        (current.current?.outline || []).map((b) => ({ id: b.topicId, label: b.label })),
      )
    current.current = { ...current.current, showcase: false, ...patch }
    set(current.current)
  }
  // A manual edit can reach React before IndexedDB requests its write
  // curtain. Mark this edit before changing the graph. An older successful
  // write, local review copy or failed save cannot release a newer edit.
  function updateCorrectedRecords(patch) {
    if (current.current?.saving && archiveCursor.current) correctionWrite.current = Symbol()
    update(patch)
  }
  function committedCorrection() {
    if (correctionTicket === correctionWrite.current) correctionWrite.current = null
    mark(saveRevision)
  }
  useEffect(
    () => () => {
      clearTimeout(nextBatch.current)
      capture.current?.cancel()
    },
    [],
  )
  useEffect(() => {
    if (jumpTo.current != null || recordNodes.current?.filtered) return
    bottom.current?.scrollIntoView({ block: 'nearest' })
  }, [session?.records.length, partial])
  const fieldResume = useRef(null)
  const pendingArchive = useRef(null)
  const leaving = useRef(false)
  const exitScope = useRef(null)
  // Use exactly the same payload for a named version and the working copy.
  // Restore interrupted requests as manual retries, never as automatic calls.
  function canvas() {
    const pendingBatches = [...inFlight.current, ...queue.current]
    if (turn.current.length) pendingBatches.push([...turn.current])
    const data = { ...session, pendingBatches, desk, positions, draft, edit, theme: visuals.theme }
    delete data.motionCues
    delete data.structureReview
    delete data.relationReview
    delete data.reviewRelations
    if (trial.current) data.guardSources = true
    if (mode === 'on' && shadow.current) {
      // Newly attaching guardSources to the save copy must not validate
      // a pre-existing amount from a legacy document.
      Object.assign(data, valueArchiveFields(session, shadow.current.rows))
      data.engineV2 = snapshotFor(data, shadow.current, session.judgments, session.suggestions, projection)
    } else if (trial.current && mode === 'legacy') delete data.engineV2
    if (mode === 'on' && data.engineV2) {
      const book = workingBookmark(data, projection, fieldPosition?.current,
        fieldResume.current || archiveCursor.current?.bookmark)
      if (book) data.fieldBookmark = book
    }
    return data
  }
  async function storeVersion(name) {
    const cursor = archiveCursor.current
    const info = await saveVersion(canvas(), name, cursor)
    if (current.current?.id !== session.id || cursor !== archiveCursor.current) return
    if (info.reviewOnly) {
      mark(saveRevision)
      setSaveError(false)
      say('已在原画布的存档历史保留本机核对稿。请打开最新画布继续编辑。')
      return
    }
    if (info.canvas !== session.id && info.canvas !== current.current.localArchiveId) {
      update({ saving: true, localArchiveId: info.canvas })
      say('原画布已保留，本窗口已另存为副本「' + info.name + '」')
      return
    }
    if (!session.saving) update({ saving: true })
    else if (current.current === session) {
      setSaveError(false)
      committedCorrection()
    }
    say('已存档「' + info.name + '」')
  }
  function openArchive() {
    if (correction) return say('请先完成或取消当前校对')
    showArchive(true)
  }
  useEffect(() => {
    if (!session) return
    function shortcut(e) {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 's' || e.altKey || e.shiftKey) return
      e.preventDefault()
      if (
        e.repeat ||
        e.isComposing ||
        document.querySelector('.app.presenting, .director, dialog[open], .veil')
      )
        return
      openArchive()
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [!!session, correction, say])
  const hasDesk = !!(
    desk.presentation ||
    desk.notes ||
    desk.ideas.length ||
    desk.history?.length ||
    desk.stars?.length ||
    desk.topicRules?.length ||
    desk.poll
  )
  const untouched =
    session?.showcase &&
    !hasDesk &&
    (draft === asNotes(session.outline) || (session.topicStep != null && !draft)) &&
    !Object.keys(positions).length
  function enter({ sample, audioFile, confirmedUpload, recordNow, startExploring, startArtLimit, startFill, startLiveLimit, desk: restored, ...data }) {
    accountScope.confirm()
    setVocabulary(null)
    // A live microphone and a newly imported file must never share a
    // finalizer, animation queue or speaker context.
    if (capture.current) {
      current.current = null
      capture.current.cancel()
      capture.current = null
    }
    captionInput?.clear()
    animationDismissed.current = false
    animationSegments.current = []
    setAnimationCount(0)
    replayStarted.current = false
    hadSession.current = true
    updateReplay(null)
    replayRef.current = null
    setAnimationEvent(null)
    if (typeof startExploring === 'boolean') liveCanvas.current = startExploring
    clearProofs()
    sound.stop()
    showArchive(false)
    materialEpoch.current++
    const opened = reopenMaterials(deskData(restored), data)
    const privateDesk = opened.desk
    if (opened.hints !== undefined) {
      data.hints = opened.hints
      data.manualHints = opened.manualHints
    }
    activeMaterials.current = activePresentation(privateDesk)
    setDesk(privateDesk)
    const next = { id: crypto.randomUUID(), page: 0, photos: {}, ...data,
      artLimit: initialArtLimit(data, privateDesk, startArtLimit) }
    hintGuard.current = { id: next.id,
      scope: createHintScope(next.hints, privateDesk?.presentation?.terms) }
    delete next.accountPause
    delete next.localArchiveId
    fieldResume.current = readFieldBookmark(next, next.fieldBookmark)
    correctionWrite.current = null
    archiveCursor.current = startArchive(next, !!(data.id && data.saving), privateDesk)
    delete next.fieldBookmark
    delete next.canvasFill
    if (next.writer === 'deepseek' && next.speech !== 'local' && !next.showcase)
      next.writingBudget = data.id ? reopenedBudget(data.writingBudget) : liveBudget(startLiveLimit)
    if (startFill && !data.id && !data.showcase && startExploring === true)
      Object.assign(next, fillAccess(startFill))
    delete next.motionCues
    if (activePresentation(privateDesk)) next.autoArt = false
    next.outline = identifyTopics(next.outline)
    browsing.current = false
    next.records = transcriptRows(next.records || [])
    shadow.current = null
    previousProjection.current = null
    architecture.current = reviewSchedule()
    relationLane.current = relationSchedule()
    trial.current = false
    connectEngine(
      next,
      startExploring === true
        ? 'on'
        : startExploring === false
          ? 'legacy'
          : engineMode(
              location.search || (document.documentElement.dataset.field === 'trial' ? '?engine=on' : ''),
            ),
    )
    queue.current = (next.pendingBatches || []).map((ids) => [...ids])
    failed.current = !!queue.current.length
    inFlight.current = []
    jumpTo.current = null
    turn.current = []
    boundary.current = 0
    current.current = next
    setSeconds(next.elapsed || 0)
    listen(false)
    preview('')
    if (warning) dismissNotice?.(warning)
    resetWriterNotices()
    draftHealth.current.reset()
    const releaseNotice = [
      opened.released && '一键授权已暂停，手选项保留。如需恢复，请打开备用文档重新确认。',
      archiveCursor.current.preserve && '原档部分数据无法读取。原件保留，编辑时另存兼容副本。',
    ].filter(Boolean).join('')
    warn(releaseNotice)
    if (releaseNotice) say(releaseNotice)
    set(next)
    type(data.draft ?? (data.writer === 'local' ? asNotes(data.outline) : ''))
    // Only the microphone and file transcriber own this state. A notice here
    // would leave the reopened canvas permanently in recording mode.
    status('')
    setError(failed.current ? '有未完成的整理任务。' : '')
    setEdit(!!data.edit)
    setPrior(null)
    correct(null)
    const needsText = next.speech === 'local' && !next.showcase && !next.records.length && !next.outline.length
    openPanel(needsText || !!data.edit || failed.current)
    if (sample) toggle(sample, next, true)
    else if (audioFile) toggle(audioFile, next, false, confirmedUpload)
    else if (recordNow && next.speech !== 'local') toggle(null, next)
  }
  function apply(outline, more = {}) {
    const old = current.current
    setPrior({
      outline: old.outline,
      page: old.page,
      sources: old.sources,
      overview: old.overview,
      rejectedGroups: old.rejectedGroups,
      corrected: old.corrected,
      spokenEdits: old.spokenEdits,
      needsReview: old.needsReview,
    })
    const page = Math.min(old.page, Math.max(0, Math.ceil(outline.length / 4) - 1))
    update({ outline, page, ...(!followNew.current ? { overview: showingOverview.current } : {}), ...more })
    if (current.current.page !== old.page && !showingOverview.current) resetCamera()
  }
  function applyTurn({ outline, sources, grouped, spokenEdits, active = outline.length - 1 }, recordPatch) {
    const s = current.current
    const follow = followNew.current && !browsing.current && active >= 0
    const page = follow ? Math.floor(active / 4) : s.page
    apply(outline, { sources, page, ...recordPatch, ...(spokenEdits && { spokenEdits }) })
    if (grouped) {
      const change = topicStructure(current.current, [], false).groups.at(-1)
      if (change && change.ref === current.current.records.length - 1)
        setPrior((old) => ({ ...old, rejectedGroups: [...(s.rejectedGroups || []), change.signature] }))
      else setPrior(null)
    }
    if (active >= 0 && active < s.outline.length - 1 && s.outline[active]?.label === outline[active]?.label)
      say('已补充「' + outline[active].label + '」')
  }
  function observeCommit(ticket, indices) {
    if (!ticket) return
    const s = current.current
    const owners = indices.map((i) => s.outline.find((b) => s.sources?.[b.label]?.includes?.(i))?.label)
    shadow.current?.mark('commit', ticket, undefined, owners)
  }
  // Reserve before dispatch across all voice lanes. Errors, undo, and closing
  // the side panel must never refund an attempt or reset the session counter.
  function canWrite(owner) {
    const now = current.current
    return !!owner && !!now && !now.accountPause?.writer && owner.id === now.id && owner.writer === now.writer &&
      (owner.writer !== 'deepseek' || !liveAvailability(now.writingBudget).blocked)
  }
  function reserveWriting(owner, lane) {
    if (!canWrite(owner) || (owner.writer === 'deepseek' && draftHealth.current.active(owner.id))) return false
    const now = current.current
    if (owner.writer !== 'deepseek' || !now.writingBudget) return true
    const next = reserveLive(now.writingBudget, lane)
    if (!next) return false
    update({ writingBudget: next })
    const { remaining } = liveAvailability(next)
    if (remaining === 5) say('本场实时提炼还剩 5 次，可随时暂停并继续听写')
    if (!remaining) say('已用完本场实时提炼次数，后续由本机摘录，听写继续')
    return true
  }
  function waitingForService(owner) {
    const seconds = draftHealth.current.retryDelay(owner?.id)
    if (!seconds) return false
    say('整理服务要求稍后重试，还需等待 ' + seconds + ' 秒。未再次发送。')
    return true
  }
  function pauseWriting(paused, limit) {
    const owner = current.current
    const budget = owner?.writingBudget
    if (!budget || budget.invalid || (limit !== undefined && !budget.needsLimit)) return
    const restored = !paused && startRestoredBudget(budget, limit)
    if (budget.needsLimit ? !restored : !liveAvailability(budget).remaining) return
    if (!paused && waitingForService(owner)) return
    if (!paused && current.current.accountPause?.writer && !confirmAccounts()) return
    const notice = restored
      ? '旧档未记录以往用量。只对之后的发言启用 DeepSeek 实时提炼？本次最多 ' + limit +
        ' 次，含失败、重试、补漏和已开启的结构与关系复核。按量计费，听写与配图另计。不会自动补发暂停期间的原文。'
      : '恢复 DeepSeek 实时提炼？后续发言会按本场设置发送，按量计费。暂停期间的原文不会自动补发。'
    if (!paused && !window.confirm(notice)) return
    if (current.current?.id !== owner.id || current.current?.writingBudget !== budget ||
        (!paused && current.current.accountPause?.writer)) return
    materialEpoch.current++
    update({ writingBudget: restored || { ...budget, paused } })
    if (!paused) draftHealth.current.reset()
    clearWarning(writerWarning.current)
    writerWarning.current = ''
    say(paused ? '已暂停实时提炼，保留原话并继续本机摘录。已发请求仍可能计费。' : '已恢复后续实时提炼')
  }
  function revisionNote(record, revision) {
    if (revision.reason) {
      const note = revision.choices?.length
        ? { reason: revision.reason, choices: revision.choices }
        : revision.reviewOnly ? { reason: revision.reason, reviewOnly: true } : revision.reason
      setUnpublished((prior) => new Map(prior).set(record, note))
      say(revision.reason)
    } else {
      if (revision.notice) say(revision.notice)
      setUnpublished((prior) => {
        if (!prior.has(record)) return prior
        const next = new Map(prior)
        next.delete(record)
        return next
      })
    }
  }
  function localAfterLimit(refs, ticket) {
    const now = current.current
    const adapter = shadow.current
    if (!now || (adapter && !adapter.valid(ticket))) return
    const { blocked, choices } = screenSources(stageView(now), adapter?.rows || now.records)
    const kept = []
    for (const ref of refs) {
      const s = current.current, row = s.records[ref]
      if (!row || row.private || row.withdrawn || row.draft || row.partial ||
          row.speakerReview || row.final === false || isPrivate(row.text) || forecast(row)) continue
      if (blocked.has(ref)) {
        const status = choices?.get(ref)
        if (adapter && (status === 'pending' || status === 'review')) {
          const revision = spokenRevision(s, [ref], adapter.rows)
          if (revision?.outline && !revision.reason) {
            applyTurn(revision)
            kept.push(ref)
          }
          if (revision) revisionNote(row, revision)
        }
        continue
      }
      const next = recordedExcerpt(s, row, ref, adapter?.rows)
      if (next.reason || next.notice || next.spokenEdits) revisionNote(row, next)
      if (next.reason || next.revisit) continue
      applyTurn(next)
      kept.push(ref)
    }
    adapter?.mark('local', ticket)
    if (kept.length) observeCommit(ticket, kept)
  }
  // Only pursue gaps when the main queue is idle. The supplemental response
  // has no authority to move a new topic back to a previous speaker.
  async function fillGap(turn) {
    const owner = current.current
    const adapter = shadow.current
    if (!capture.current || queue.current.length || turn.coverage.length === 0 ||
        activeEngine.current !== 'on' || !adapter || !liveCanvas.current) return
    if (!canWrite(owner) || draftHealth.current.active(owner.id)) return
    const request = repairs.current.take(turn, owner, adapter)
    if (!request) return
    if (!reserveWriting(owner, 'repair')) return
    const { ticket, refs, input, focus } = request
    const scope = writingScope(owner, activeMaterials.current, materialEpoch.current)
    adapter.mark('repair-request', ticket)
    try {
      const result = await timedOutline(call, owner.writingBudget ? { ...input, singleAttempt: true } : input, true, trialWriter)
      const live = current.current
      if (!scopeIsCurrent(scope, live, activeMaterials.current, materialEpoch.current) || adapter !== shadow.current || activeEngine.current !== 'on' ||
          live.outline !== owner.outline || live.records.length !== owner.records.length ||
          live.needsReview || live.summaryReview || !fieldWriter(live.writer) ||
          screenSources(stageView(live), adapter.rows).blocked.has(focus.ref)) return
      const next = judgeTurn({ ...request, live, result, shadow: adapter })
      if (!next.change) return
      adapter.mark('repair-decision', ticket)
      if (Object.keys(next.extras).length) update(next.extras)
      applyTurn({ ...next.change, active: -1 })
      observeCommit(ticket, refs)
      const remain = turn.coverage.filter((r) => r.ref === focus.ref && (r.status === 'held' || (r.status === 'missing' && (r.start !== focus.start || r.end !== focus.end))))
      setUnpublished((before) => {
        const after = new Map(before)
        if (!remain.length) after.delete(live.records[focus.ref])
        else after.set(live.records[focus.ref], '部分已整理，另有 ' + remain.length + ' 处待核')
        return after
      })
    } catch {
      // The first pass is already committed. Keep the presenter's retry entry.
      adapter.mark('repair-held', ticket)
    }
  }
  function expiredReply(scope, owner, refs, ticket) {
    const now = current.current
    if (scopeIsCurrent(scope, now, activeMaterials.current, materialEpoch.current) &&
        refs.every(i => now.records[i] === owner.records[i])) return false
    shadow.current?.mark('permission-changed', ticket)
    if (owner.id === now?.id) setUnpublished(prior => {
      const held = new Map(prior)
      for (const i of refs)
        if (owner.records[i] === now.records[i])
          held.set(owner.records[i], '资料、权限或原话已变，已忽略上一次回复，保留原文')
      return held
    })
    return true
  }
  function retainExcerpt(owner, refs, ticket) {
    const now = current.current
    if (!liveCanvas.current || activeEngine.current !== 'on' || now.outline !== owner.outline) return
    const local = trialExcerpt(now, refs, shadow.current, ticket)
    if (!local) return
    applyTurn(local)
    for (const i of local.added) {
      const branch = local.outline.find(b => b.pointSources?.includes(i))
      excerptCards.current.set(now.records[i], branch)
    }
    shadow.current.mark('local', ticket)
    observeCommit(ticket, local.added)
    return true
  }
  async function process() {
    // A pending mic final owns this timer, even while a manual retry runs.
    if (!trialWriter || !turn.current.length) {
      clearTimeout(nextBatch.current)
      nextBatch.current = null
    }
    if (doing.current) return
    failed.current = false
    setError('')
    doing.current = true
    wait(true)
    try {
      while (queue.current.length) {
        const s = current.current
        const first = queue.current[0]
        const wholeFile = isCloud(s.writer) && first.length > 0 && first.every((i) => s.records[i]?.imported)
        if (wholeFile) {
          const groups = recordingGroups(s.records, first)
          if (groups.length !== 1 || groups[0].length !== first.length) {
            queue.current.splice(0, 1, ...groups)
            continue
          }
        }
        const count = !wholeFile && activeEngine.current === 'on' && liveCanvas.current && s.writer === group2
          ? liveBatchCount(s, queue.current, shadow.current, micStart.current)
          : wholeFile || ['qwen', 'deepseek', group2].includes(s.writer) ? 1 : 4
        const batch = queue.current.splice(0, count)
        inFlight.current = batch
        const indices = batch.flat()
        const trialSpeech = trialWriter && microphoneBatch(s, indices)
        const scope = writingScope(s, activeMaterials.current, materialEpoch.current)
        let waiting, delayed = false, liveDraft = false, requested
        try {
          if (s.accountPause?.writer) {
            const refs = batch.flat()
            localAfterLimit(refs, shadow.current?.batch(refs))
            continue
          }
          const publicInput = modelSource(s, wholeFile ? undefined : shadow.current?.rows)
          if (wholeFile) {
            const approved = first.filter(publicInput.available)
            if (!approved.length) continue
            const ticket = shadow.current?.batch(approved)
            shadow.current?.mark('request', ticket)
            const result = await call('transcript', {
              provider: s.writer,
              title: publicInput.title,
              sceneMode: s.sceneMode,
              text: approved.map((i) => s.records[i].text).join('\n'),
            })
            if (s.id !== current.current?.id) return
            if (expiredReply(scope, s, approved, ticket)) continue
            shadow.current?.mark('decision', ticket)
            const summaryReview = [s.summaryReview, result.summaryReview].filter(Boolean).join('、')
            apply(appendRecording(s.outline, result.outline), { summaryReview })
            observeCommit(ticket, approved)
            if (summaryReview) warn('请检查提纲 · ' + summaryReview)
            continue
          }
          const queued = indices
          const eligible = queued.filter((i) => {
            const row = s.records[i]
            const source = shadow.current?.rows[i]
            if (shadow.current && row?.recorded && !row.imported &&
                (source?.text !== row.text || (source?.speaker || '') !== (row.speaker || ''))) return false
            return !pendingProjection(row, s.cleanTurns) && !isPrivate(row.text) && !forecast(row)
          })
          // The model sees both halves of an in-batch qualification. A
          // previous batch may have ended in a negation whose object starts
          // this one. Keep the original record and its source id intact.
          const lines = eligible.map((i, pos) =>
            s.writer === 'qwen' && eligible[pos - 1] !== i - 1
              ? localDictationText(s, i)
              : s.records[i].text)
          const intact = eligible.length && eligible.every((i, pos) =>
            lines[pos].trim() && lines[pos] === s.records[i].text)
          // First apply an explicit spoken correction locally. Its original
          // wording can contain a withheld value even when the replacement
          // is already public. Neither version bypasses the model boundary.
          if (intact && activeEngine.current === 'on' && liveCanvas.current && fieldWriter(s.writer) && shadow.current) {
            const ticket = shadow.current.batch(eligible)
            const revision = shadow.current.valid(ticket) && spokenRevision(s, eligible, shadow.current.rows)
            if (revision) {
              shadow.current.mark('local', ticket)
              if (revision.outline) {
                applyTurn(revision)
                observeCommit(ticket, eligible)
              }
              revisionNote(s.records[eligible[0]], revision)
              continue
            }
          }
          const approved = (i, pos) => publicInput.available(i) && lines[pos].trim()
          const refs = eligible.filter(approved)
          if (!refs.length) continue
          const complete = intact && refs.length === eligible.length
          const ticket = shadow.current?.batch(refs)
          const card = complete && refs.length === queued.length && localCard(s, refs)
          if (card && shadow.current) {
            const { blocked } = screenSources(stageView(s), shadow.current.rows)
            if (!shadow.current.valid(ticket) ||
                refs.some((i) => blocked.has(i) || shadow.current.rows[i]?.text !== s.records[i].text)) continue
          }
          const framed = activeEngine.current === 'on' && liveCanvas.current && fieldWriter(s.writer) &&
            s.speech === 'aliyun' && refs.some(i =>
              evidenceScope(s.records[i].text) || introducedScope(s.records, i))
          const direct = framed ? null : card
            ? mergeTopics(s, [card], refs)
            : complete && refs.length === 1 && literalTurn(s, s.records[refs[0]], refs[0])
          if (direct) {
            shadow.current?.mark('local', ticket)
            applyTurn(direct)
            observeCommit(ticket, refs)
            continue
          }
          const text = lines.filter((_, pos) => approved(eligible[pos], pos)).join('\n')
          const previous = writerContext(publicInput.outline, text)
          const context = fieldWriter(s.writer) ? analysisInput(publicInput, refs) : null
          const voice = s.writer === 'deepseek' && refs.some(i => s.records[i].recorded && !s.records[i].imported)
          liveDraft = voice && (trialSpeech || (activeEngine.current === 'on' && liveCanvas.current)) &&
            refs.every(i => s.records[i].recorded && !s.records[i].imported)
          if (liveDraft && draftHealth.current.active(s.id)) {
            localAfterLimit(refs, ticket)
            continue
          }
          if (voice && !reserveWriting(s, 'outline')) {
            localAfterLimit(refs, ticket)
            continue
          }
          shadow.current?.mark('request', ticket)
          if (liveDraft) requested = { owner: s, refs, scope, ticket, adapter: shadow.current }
          const fieldRequest =
            activeEngine.current === 'on' && liveCanvas.current && context?.turns.length === refs.length
          const reference = fieldRequest && s.writer === 'deepseek' && !s.needsReview && !s.summaryReview
            ? speakerGuide(activeMaterials.current, text) : undefined
          const spokenNames = fieldRequest && s.writer === 'deepseek' && !s.needsReview && !s.summaryReview
            ? spokenTerms(s.hints, text) : []
          if (fieldRequest && refs.every((i) => s.records[i].recorded && !s.records[i].imported)) {
            waiting = setTimeout(() => {
              const live = current.current
              if (!scopeIsCurrent(scope, live, activeMaterials.current, materialEpoch.current) ||
                  !refs.every(i => live.records[i] === s.records[i]) || !shadow.current?.valid(ticket)) return
              delayed = true
              if (requested && liveDraft) setSlowDraft(requested)
              const notice = requested && liveDraft ? '实时整理中，原话已保留。' : delayedOutline
              warn(notice)
              say(notice)
            }, liveDraft ? 1800 : 3000)
          }
          const response = await timedOutline(call, {
            ...(voice && s.writingBudget && { singleAttempt: true }),
            ...(spokenNames.length > 0 && { spokenNames }),
            ...(reference && { reference }),
            ...(context?.turns.length === refs.length ? context : {}),
            ...(s.writer === 'qwen' && refs.every((i) => s.records[i].recorded && !s.records[i].imported) &&
              { liveDictation: true }),
            ...(fieldRequest && { engineVersion: 2 }),
            ...(fieldRequest && refs.every((i) => s.records[i].recorded && !s.records[i].imported) && {
              threads: threadRequest(previousProjection.current),
              ...(['auto', 'talk'].includes(s.sceneMode || 'auto') && { motionDirection: true }),
              ...(s.writer === group2 && { sessionId: s.id, liveReview: true }),
            }),
            provider: s.writer,
            title: publicInput.title,
            previous,
            text,
          }, liveDraft, trialWriter)
          const { outline: delivered, warning, events, proposals } = response
          if (s.id !== current.current?.id) return
          if (expiredReply(scope, s, refs, ticket)) continue
          shadow.current?.mark('decision', ticket)
          if (
            s.outline !== current.current.outline ||
            (fieldRequest && !shadow.current?.valid(ticket)) ||
            refs.some((i) => s.records[i] !== current.current.records[i])
          )
            throw Error('提纲或原文已更新，已保留当前画面')
          // A new response clears the temporary outage notice. The earlier
          // failed record retains its own retry action until it is resolved.
          // Recovery clears the ongoing warning. A failed segment is still
          // missing, even when the queued reply arrives in the same frame.
          // Leave its presenter toast on the normal timer, replaceable by
          // more urgent notices and explicitly retired on session changes.
          const previousWarning = writerWarning.current
          if (previousWarning && previousWarning === failedWriterNotice.current)
            warn(old => old === previousWarning ? '' : old)
          else clearWarning(previousWarning)
          writerWarning.current = ''
          if (liveDraft) {
            checkDraftDelivery(response)
            draftHealth.current.reset()
          } else if (trialSpeech && response.writerFallback === true) {
            throw Error(warning || '整理服务暂时不可用')
          }
          const writerFallback = response.writerFallback === true && !!warning
          if (writerFallback) {
            writerWarning.current = warning
            warn(warning)
          }
          if (warning) say(warning)
          const recorded = refs.map((index) => s.records[index])
          const checkSpoken = fieldRequest && recorded.every((r) => r.recorded)
          if (checkSpoken) {
            if (activeEngine.current !== 'on') continue
            // A later final may withdraw an earlier one without mutating its record.
            const live = liveDraft ? current.current : s
            const review = liveDraft && refs.length === 1
              ? trialReviewSession(live, refs[0], excerptCards.current) : live
            const turn = judgeTurn({ live: review, refs, context, previous,
              result: response, shadow: shadow.current, ticket, writerModel: response.writerModel })
            if (turn.stale) continue
            if (review !== live && !turn.change?.outline.some(b => b.pointSources?.includes(refs[0]))) {
              say('这次没有可替换的新要点，已保留本机摘录')
              continue
            }
            repairs.current.count()
            setUnpublished((before) => {
              const next = new Map(before)
              for (const ref of refs) {
                const row = s.records[ref]
                if (turn.notices.has(ref)) next.set(row, turn.notices.get(ref))
                else next.delete(row)
              }
              return next
            })
            if (Object.keys(turn.extras).length) update(turn.extras)
            if (turn.change) applyTurn(turn.change)
            if (turn.change || turn.relationOnly) observeCommit(ticket, refs)
            else if (turn.reason && !writerFallback) say('这段原文已保存，未能提炼成要点，暂不上屏')
            if (turn.reason && !writerFallback) void fillGap(turn)
            setError('')
            continue
          }
          if (withholdRecordedOutline(delivered, previous, recorded)) {
            setError('')
            if (!writerFallback) say('这段原文已保存，未能提炼成要点，暂不上屏')
            continue
          }
          if (fieldRequest && activeEngine.current === 'on' && proposals?.length) {
            const valid = bindProposals(proposals, context, shadow.current, ticket)
            if (valid.length)
              update({ suggestions: [...(current.current.suggestions || []), ...valid].slice(-300) })
          }
          if (events?.length) update({ semanticEvents: attachEvents(s, events, refs, response.writerModel || 'deepseek-flash') })
          applyTurn(mergeTopics(s, delivered, refs, previous))
          observeCommit(ticket, refs)
          setError('')
        } catch (e) {
          if (s.id !== current.current?.id) return
          if (trialSpeech || (!wholeFile && (s.speech === 'aliyun' || liveDraft) && fieldWriter(s.writer) &&
              activeEngine.current === 'on' && liveCanvas.current && indices.every((i) => s.records[i]?.recorded))) {
            if (!scopeIsCurrent(scope, current.current, activeMaterials.current, materialEpoch.current) ||
                !indices.every(i => current.current.records[i] === s.records[i])) continue
            const refs = requested?.refs || indices
            const budget = current.current.writingBudget
            const action = liveDraft ? draftHealth.current.fail(s.id, e, !!budget) : undefined
            const failure = outlineFailure(e.message, trialSpeech || liveDraft)
            let retained = false
            if (requested && requested.adapter === shadow.current) {
              // An optional local rendering failure must never stop the queue.
              try { retained = !!retainExcerpt(s, refs, requested.ticket) } catch {}
            }
            setUnpublished((prior) => {
              const next = new Map(prior)
              for (const i of refs) next.set(s.records[i], trialSpeech || liveDraft ? failure :
                '整理失败，原文已保留，可单独重试')
              return next
            })
            // Gate all four paid lanes on the same budget. Keep the exact
            // attempt counts, invalidate outstanding reviews and never
            // enqueue the failed words for automatic replay.
            if (action?.pause && budget) {
              materialEpoch.current++
              update({ writingBudget: { ...budget, paused: true } })
            }
            const notice = recoveryNotice(failure, action, retained)
            writerWarning.current = notice
            failedWriterNotice.current = notice
            warn(notice)
            say(notice)
            continue
          }
          failed.current = true
          queue.current.unshift(...batch)
          setError(e.message || '请重试')
          break
        } finally {
          clearTimeout(waiting)
          if (delayed) {
            if (requested && liveDraft) setSlowDraft(old => old === requested ? null : old)
            clearWarning(requested && liveDraft ? '实时整理中，原话已保留。' : delayedOutline)
          }
          inFlight.current = []
        }
      }
    } finally {
      doing.current = false
      wait(false)
      if (current.current) update({ pendingBatches: [...queue.current] })
      try {
        capture.current?.updateContext?.(guardedContext(current.current, current.current?.hints, visuals.theme))
      } catch {
        say('本次听写提示未更新，后续发言仍会继续整理。')
      }
    }
  }
  function flushTurn(size = turn.current.length) {
    clearTimeout(nextBatch.current)
    nextBatch.current = null
    if (!turn.current.length) return
    const queued = turn.current.splice(0, size)
    queue.current.push(queued)
    shadow.current?.mark('queued', shadow.current.batch(queued))
    boundary.current = 0
    if (!failed.current) process()
    else update({ pendingBatches: [...queue.current] })
  }
  function enqueue(
    text,
    speaker = '',
    at,
    auto = false,
    file = false,
    to,
    speakerReview,
    heard,
    wholeFile = false,
    original,
    packet = {},
  ) {
    const { repair, private: withheld, withdrawn, spellings } = packet
    const s = current.current
    const record = {
      ...(auto ? { recorded: true } : {}),
      ...(heard ? { heard } : {}),
      ...(heard && spellings?.length ? { spellings } : {}),
      ...(wholeFile ? { imported: true } : {}),
      ...(repair ? { repair } : {}),
      ...(withheld && { private: true }),
      ...(withdrawn && { withdrawn: true }),
      // Keep the incoming turn's review status even if the user changed
      // the selected recognizer while the previous stream was draining.
      ...(speakerReview ? { speakerReview } : {}),
      ...(to != null ? { to: clockLabel(to) } : {}),
      text,
      speaker,
      at:
        typeof at === 'string'
          ? at
          : at != null
            ? clockLabel(at)
            : new Date().toLocaleTimeString('zh-CN', { hour12: false }),
    }
    const records = appendCaptured(s.records, record, auto && micStart.current === s.records.length)
    if (trialWriter && auto && !file && s.writer === 'deepseek' && privateWithdrawal(record)) {
      const previous = s.records.at(-1)
      if (previous?.recorded && !previous.imported && previous.speaker === speaker)
        records[records.length - 2] = { ...previous, withdrawn: true }
      record.private = true
    }
    if (original) sound.retain(record, original.file, original.start, original.end)
    shadow.current?.sync(
      records,
      s.outline.map((b) => ({ id: b.topicId, label: b.label })),
      {
        begin: at,
        end: to,
      },
    )
    const live = auto && !file && !wholeFile && activeEngine.current === 'on' && liveCanvas.current
    const args = [s, records, shadow.current, previousProjection.current, activeMaterials.current?.cards, packet,
      Math.max(micStart.current, posterStart.current)]
    if (record.private || withdrawn || (repair && s.cleanTurns)) {
      const held = privateCorrectionNotice(record)
      if (held) revisionNote(record, held)
      // Keep the transcript for review, without sending withheld speech
      // or a discarded turn to an outline generator.
      const posterHolds = live && (captureVeto(...args) || keepWithdrawnPosters(...args))
      if (!posterHolds && live && isDesktop && !original)
        posterStop.offer(posterStopOffer(...args, fieldPosition?.current))
      update({ records, ...(posterHolds && { posterHolds }) })
      return
    }
    const posterHolds = live && keepWithdrawnPosters(...args)
    const recordPatch = { records, ...(posterHolds && { posterHolds }) }
    if (s.writer === 'excerpt') {
      const indices = [records.length - 1]
      const ticket = shadow.current?.batch(indices)
      const next = recordedExcerpt(s, record, records.length - 1, shadow.current?.rows)
      shadow.current?.mark('local', ticket)
      if (next.reason || next.notice || next.spokenEdits) revisionNote(record, next)
      if (next.reason || next.revisit) {
        update(recordPatch)
        return
      }
      applyTurn(next, recordPatch)
      observeCommit(ticket, indices)
      return
    }
    setPrior(null)
    update(recordPatch)
    if (wholeFile) {
      // Hold until the last phrase. One coherent summary instead of sending
      // a cloud request every few seconds of a prerecorded debate.
      turn.current.push(records.length - 1)
      return
    }
    if (auto && (['qwen', 'deepseek', group2].includes(s.writer) || !file)) {
      // A very short final exchange belongs with the last answer, not on an empty page.
      const recent = turn.current.slice(boundary.current).map((i) => records[i])
      const realtime = !file && activeEngine.current === 'on' && fieldWriter(s.writer) && liveCanvas.current
      const local = !file && localTurnBoundary({ ...s, records }, turn.current, records.length - 1)
      const full = trialWriter && !file && s.writer === 'deepseek' && recent.length &&
        recent.reduce((total, row) => total + row.text.length, text.length) > 120 &&
        liveWait(recent.at(-1).text) !== 500
      if (full || local?.flush || startsTurn(recent, record) || (realtime && splitLiveTurn(recent.at(-1), record))) {
        if (file) boundary.current = turn.current.length
        else flushTurn()
      }
      turn.current.push(records.length - 1)
      if (local?.ready !== undefined) {
        // Open observations can use one more ASR final. An introduction
          // gets only a short pause for a possible naming phrase.
        // Complete lists and unrelated next turns need no extra delay.
        if (local.ready) flushTurn()
        else {
          clearTimeout(nextBatch.current)
          nextBatch.current = setTimeout(() => flushTurn(), local.wait ?? 14500)
        }
        return
      }
      if (
        boundary.current &&
        turn.current.slice(boundary.current).reduce((n, i) => n + records[i].text.length, 0) >= 40
      )
        flushTurn(boundary.current)
      if (
        !file && !doing.current && !queue.current.length &&
        localTurnReady(s, turn.current.map((i) => records[i]))
      ) {
        // Allow the very next final to complete a thought, without waiting
        // the full interview batching window for long, continuous speech.
        clearTimeout(nextBatch.current)
        nextBatch.current = setTimeout(() => flushTurn(), turn.current.length === 1 ? 2400 : 750)
        return
      }
      if (!file && !nextBatch.current)
        nextBatch.current = setTimeout(
          () => flushTurn(),
          realtime
            ? liveWait(record.text, doing.current || queue.current.length > 0)
            : fieldWriter(s.writer) && !s.outline.length
              ? 3800
              : 10000,
        )
      return
    }
    flushTurn()
    queue.current.push([records.length - 1])
    shadow.current?.mark('queued', shadow.current.batch([records.length - 1]))
    if (!failed.current) process()
    else update({ pendingBatches: [...queue.current] })
  }
  function showRecords() {
    listen(false)
    openPanel(true)
  }
  function editOutline() {
    type(asNotes(session.outline))
    setEdit(true)
    showRecords()
  }
  function showText() {
    listen(true)
    openPanel(true)
  }
  function toggle(file = null, source = session, trial = false, confirmedUpload = false) {
    posterStop.reset()
    if (!capture.current && source?.accountPause?.speech && !confirmAccounts()) return
    setAnimationEvent(null)
    updateReplay(null)
    if (!state || source !== session) {
      animationDismissed.current = false
      animationSegments.current = []
      setAnimationCount(0)
      replayStarted.current = false
      hadSession.current = true
    }
    if (state && source === session) {
      if (capture.current && state.startsWith('正在收音')) stoppingMic.current = capture.current
      status('收尾中')
      capture.current?.stop()
      return
    }
    if (capture.current || !source || (source === session && (correction || doing.current || failed.current)))
      return
    forgetReview()
    if (warning) dismissNotice?.(warning)
    warn('')
    setVocabulary(null)
    const wholeFile = !!file && !trial && isCloud(source.writer)
    micStart.current = file ? Infinity : source.records.length
    posterStart.current = 0
    const baseline = source.elapsed || 0
    const notes = captureReview(source, !file)
    stoppingMic.current = null
    setTail(null)
    const fragments = isDesktop && !file && !trial && posterFragments()
    microphoneNotes.current = notes
    localFills.current?.clear()
    const fills = !file && source.review && ['whisper','whisper-speakers'].includes(source.speech)
      ? gapFills(notes) : null
    localFills.current = fills
    gapWarning.current = ''
    visitGap(null)
    const currentCapture = () => microphoneNotes.current === notes && !notes.ended && current.current?.id === source.id
    let elapsed = baseline
    const captions = file ? null : captionInput
    const pendingTerm = !file && (source.speech === 'aliyun' ||
      (!trial && ['whisper', 'whisper-speakers'].includes(source.speech))) ? missingTerms() : null
    const merge = drafts(captions, () => current.current?.id === source.id ? current.current : null)
    let activeDraft = ''
    const speakers = speakerSession(source.records, source.speakerHighWater)
    const handles = new Map()
    const animationRows = new Map()
    let prepared
    status(file ? '读取中' : '连接中')
    function onInput(value) {
      if (!currentCapture()) return
      const unseparated = current.current.sessionMeta?.speakerMode === 'not-separated'
      status(value === '正在收音' && unseparated ? value + ' · 未区分发言人' : value)
    }
    const run = (item) => {
      if (!currentCapture()) return
      if (item.reviewRemaining && Object.keys(item).length === 1) {
        if (!file && !trial && stoppingMic.current && stoppingMic.current === capture.current &&
            ['whisper','whisper-speakers'].includes(source.speech)) {
          const left = item.reviewRemaining
          setTail(previous => previous?.note === notes
            ? (left < previous.left ? { ...previous, left } : previous)
            : { note: notes, id: source.id, ticket:{}, left })
        }
        return
      }
      if (item.restart || item.reconnecting || item.stopping || item.error || item.vocabularyBoundary ||
          item.checkProjection || item.emptyFinal || item.gapReview) pendingTerm?.clear()
      const resetPoster = item.stopping || item.restart || item.reconnecting || item.error ||
        item.vocabularyBoundary || item.changingVocabulary || item.changedVocabulary || item.meta
      if (fragments && (resetPoster || 'partial' in item || 'final' in item ||
          item.checkProjection || item.review || item.warning)) {
        if (resetPoster) posterStop.reset()
        else posterStop.forget()
        fragments(item, previousProjection.current, posterStop.permit(item))
      }
      fills?.observe(item, current.current.records.length, materialEpoch.current)
      if (item.checkProjection === true) {
        if (!file && !trial && (source.speech === 'whisper' || source.speech === 'whisper-speakers'))
          pauseProjection?.()
        notes.observe(item, materialEpoch.current)
        return
      }
      if (notes.observe(item, materialEpoch.current)) changeInput(n => n + 1)
      if (item.animation) {
        const index = animationRows.get(item.id)
        if (animationBlocked.current || !allowedBeat(item, current.current, index)) return
        const beat = {
          index,
          animation: item.animation,
          id: item.id,
          at: item.at,
          text: item.text || '',
        }
        // Save first, display second: late frames can no longer be dropped by
        // the closing replay, they simply join the saved animation library.
        const saved = saveAnimationSegment(beat)
        if (animationDismissed.current || replayRef.current || replayStarted.current) return
        if (saved || beat.animation.phase === 'waiting') setAnimationEvent(beat)
        return
      }
      if (item.phrase) {
        const event = item.phrase
        shadow.current?.phrase(event)
        if (event.action === 'cancel') {
          if (prepared?.key === event.key) prepared = null
          setQuick((old) => (old?.key === event.key ? null : old))
        } else if (shortGate.current && ['on', 'preview'].includes(activeEngine.current)) {
          const graph = previousProjection.current?.graph
          if (event.action === 'prepare') {
            prepared = prepareFocus(graph, current.current, event)
            setQuick(null)
          }
          if (event.action === 'verified') {
            const id = focusForScreen(prepared, event, graph)
            setQuick(id ? { ...prepared, id: item.id } : null)
          }
        }
        return
      }
      if (item.independent) {
        const row = handles.get(item.id)
        if (row && shadow.current?.current(row.sourceId)?.revision === row.revision)
          setProofs((old) =>
            new Map(old).set(row.sourceId, { revision: row.revision, text: item.independent }),
          )
        handles.delete(item.id)
        return
      }
      if (item.restart || item.reconnecting) setVocabulary(null)
      if (item.vocabularyBoundary) {
        // A new recognizer continues the recording but has no evidence
        // linking a deictic veto to the speaker on the old connection.
        posterStart.current = current.current.records.length
        // Clear just the old hypotheses after the last authoritative result.
        // The microphone, active session and speaker history stay intact.
        merge({ restart: true })
        preview('')
        activeDraft = ''
        setQuick(null)
        setChecking(false)
        prepared = null
      }
      if (item.changingVocabulary || item.changedVocabulary)
        setVocabulary(old => old && { ...old, switching: !!item.changingVocabulary })
      if (item.stopping) status('收尾中')
      if (item.stopping || item.reconnecting || item.restart) merge(item)
      if (item.restart) {
        micStart.current = file ? Infinity : current.current.records.length
        setQuick(null)
        handles.clear()
        animationRows.clear()
        prepared = null
        speakers.restart()
        activeDraft = ''
        preview('')
        setChecking(false)
      }
      // Decoding vocabulary is never part of the archive or the public session.
      if (item.meta) {
        const { decoding, ...sessionMeta } = item.meta
        update({ sessionMeta })
        setVocabulary(old => decoding?.connected
          ? { ...decoding, session: source.id, switching: old?.switching === true }
          : null)
      }
      if (item.hintsSent && source.speech === 'aliyun') {
        setVocabulary(old => old?.session === source.id ? { ...old, sentTerms: item.hintsSent } : old)
      }
      if (file && item.ready)
        status(
          (trial ? '试跑中' : '导入 0%') +
            (current.current.sessionMeta?.speakerMode === 'not-separated' ? ' · 未区分发言人' : ''),
        )
      if (item.percent !== undefined && !trial) status('导入 ' + item.percent + '%')
      if (item.elapsed != null || item.at != null || item.to != null) {
        elapsed = Math.max(elapsed, baseline + (item.elapsed ?? item.to ?? item.at))
        setSeconds(elapsed)
      }
      if (item.clearCaptureNotice) clearWarning(item.clearCaptureNotice)
      if (item.warning) {
        const stamp = (seconds) => {
          const tenths = Math.round((baseline + seconds) * 10)
          return clockLabel(tenths / 10) + '.' + (tenths % 10)
        }
        const missing = notes.gapRange(item)
        const copy = missing ? gapNotice(missing) : item.warning
        const notice = (missing || item.emptyFinal) && Number.isFinite(item.at) && Number.isFinite(item.to)
          ? stamp(item.at) + '–' + stamp(item.to) + '　' + copy
          : item.warning
        warn(notice)
        // Keep a gap available for deliberate, local inspection. Do not
        // interrupt the speaker with a popup or open the notes on stage.
        if (missing) gapWarning.current = notice
        else if (item.emptyFinal || item.captureNotice || item.reconnecting || item.restart || item.limit) say(notice)
      }
      if (retainReview(item)) {
        const segment = {
          text: item.review,
          ...(item.captionCheck ? { captionCheck: true } : {}),
          ...(item.gapReview ? { gapReview: true } : {}),
          at: clockLabel(baseline + item.at),
          to: clockLabel(baseline + item.to),
        }
        notes.bind(item, segment)
        update({ reviews: [...(current.current.reviews || []), segment], elapsed })
      }
      const possibleTerm = ('final' in item || 'partial' in item)
        ? pendingTerm?.observe(item, current.current, materialEpoch.current, activeMaterials.current) : undefined
      const voice = item.final && speakers.identify(item.speaker, item.speakerReview)
      if ('partial' in item || 'final' in item) {
        if ('final' in item) setQuick((old) => (old?.id === item.id ? null : old))
        if (item.partial && !item.final)
          shadow.current?.draft(
            undefined,
            item.at != null ? baseline + item.at : undefined,
            item.to != null ? baseline + item.to : undefined,
          )
        setChecking(!!item.checking)
        activeDraft = merge(item, voice?.review, () => { item = { ...item, private: true } })
        preview(activeDraft)
        if (!file && !voice?.review && !item.warning && !leaving.current && capture.current) {
          const feedback = screenNotice(item)
          if (feedback) say(feedback)
        }
        if (item.final === '' && item.private && item.screenNext === false) {
          const records = closeScreenOrder(current.current.records)
          if (records !== current.current.records) update({ records })
        }
      }
      if (item.final) {
        const { speaker, review, highWater } = voice
        current.current = { ...current.current, elapsed, speakerHighWater: highWater }
        enqueue(
          item.final,
          speaker,
          baseline + (item.at ?? 0),
          true,
          !!file && !trial,
          item.to != null ? baseline + item.to : undefined,
          review,
          item.heard,
          wholeFile,
          file ? { file, start: item.at, end: item.to } : null,
          item,
        )
        notes.bindRecord(item, current.current.records.at(-1), materialEpoch.current)
        if (possibleTerm && !review) {
          const owner = current.current
          const row = owner.records.at(-1)
          if (reviewText(possibleTerm, row, owner, materialEpoch.current, activeMaterials.current)) {
            setTermNotes(before => new Map([...before, [row, possibleTerm]].slice(-24)))
            say(possibleTerm.conflict ? '句末专名用字有分歧。打开「转写」核对，确认前保留原文。'
              : '句末可能漏了专名。打开「转写」核对，确认前不会补写。')
          }
        }
        if (source.animation && !item.replayed) animationRows.set(item.id, current.current.records.length - 1)
        const last = shadow.current?.rows.at(-1)
        if (item.id && last) {
          handles.set(item.id, { sourceId: last.sourceId, revision: last.revision })
          if (handles.size > 32) handles.delete(handles.keys().next().value)
        }
      }
    }
    const done = (msg) => {
      if (!currentCapture()) return
      stoppingMic.current = null
      setTail(null)
      posterStop.reset()
      notes.finish(msg, current.current, materialEpoch.current)
      captions?.clear()
      setQuick(null)
      // After speech ends the mind map may still be generating for a while:
      // leave the last animation docked in blank space until the user closes
      // it or starts a new session, instead of fading out after 3.2s.
      if (current.current) {
        // Keep incomplete hypotheses private. They never enter records, the
        // summarizer, or the projector as if the speaker had said them.
        const lost = msg && activeDraft.trim()
        if (lost) {
          const drafts = current.current.interruptedDrafts || []
          update({ elapsed, interruptedDrafts: [...drafts, { at: clockLabel(elapsed), text: activeDraft }] })
        } else update({ elapsed })
      }
      if (wholeFile && turn.current.length) {
        // Split very long files on complete speech boundaries. The backend
        // accepts at most 12,000 characters per independent outline.
        const records = current.current?.records || []
        const groups = recordingGroups(records, turn.current)
        turn.current = []
        queue.current.push(...groups)
        if (shadow.current)
          for (const group of groups) shadow.current.mark('queued', shadow.current.batch(group))
        if (msg) {
          failed.current = true
          update({ pendingBatches: [...queue.current] })
          setError('导入中断，已保留识别文字，核对后可重试整理。')
        } else process()
      } else if (msg === accountChanged) {
        clearTimeout(nextBatch.current)
        nextBatch.current = null
        boundary.current = 0
        const refs = [...queue.current.splice(0).flat(), ...turn.current.splice(0)]
        if (refs.length) localAfterLimit(refs, shadow.current?.batch(refs))
      } else flushTurn()
      fills?.finish(current.current, materialEpoch.current, msg)
      micStart.current = Infinity
      preview('')
      setChecking(false)
      status('')
      capture.current = null
      setVocabulary(null)
      if (msg) {
        const reason = msg === accountChanged ? (file ? '已停止导入。' : '收音已停止。') + msg : msg
        const notice = !file && activeDraft.trim()
          ? reason.replace(/[。！]+$/u, '') + '。末段未定稿，请核对本机的「中断时的临时稿」。'
          : reason
        say(notice)
        warn(notice)
      } else {
        clearWarning(delayedDraft)
        clearWarning(delayedAudio)
        if (file) say('录音转写完成')
      }
    }
    const args = [source.speech, source.hints, run, done]
    const meta = {
      title: modelSource(source).title,
      speakers: Array.isArray(source.speakers) ? source.speakers.filter(reportText) : [],
    }
    capture.current = file
      ? transcribeFile(file, ...args, {
          trial,
          confirmedUpload,
          contextPayload: () => guardedContext(current.current, current.current?.hints ?? source.hints, visuals.theme),
          review: source.speech !== 'aliyun' && source.review,
          animation: !!source.animation,
          ...meta,
        })
      : microphone(
          ...args,
          meter,
          source.speech !== 'aliyun' && source.review,
          captions,
          () => guardedContext(current.current, current.current?.hints ?? source.hints, visuals.theme),
          !!source.animation,
          { ...meta, onInput },
        )
  }
  // Once speech (including its animation queue) ends and the mind map settles,
  // join every saved per-sentence segment and play the whole piece from the
  // first scene, then pause on the last one with a seekable progress bar.
  useEffect(() => {
    if (animationHidden || animationDismissed.current || !hadSession.current || state || thinking || replayStarted.current || !animationCount || capture.current)
      return
    const t = setTimeout(() => {
      if (
        !animationDismissed.current && hadSession.current &&
        !state &&
        !thinking &&
        !replayStarted.current &&
        !capture.current &&
        animationSegments.current.length
      )
        startReplay()
    }, 1200)
    return () => clearTimeout(t)
  }, [state, thinking, animationCount, session?.outline, startReplay, animationHidden])

  const replayBeatMs = React.useCallback(
    (beat) => Math.max(2600, Math.min(5200, Math.round((beat?.animation?.duration || 2.6) * 1000 + 700))),
    [],
  )

  useEffect(() => {
    if (animationHidden || !replay?.playing || replay.done || !replay.list?.length) return
    const beat = replay.list[replay.index]
    const ms = replayBeatMs(beat)
    const t = setTimeout(() => {
      const next = replay.index + 1
      if (next >= replay.list.length) {
        updateReplay((r) => (r ? { ...r, playing: false, done: true } : r))
      } else {
        setAnimationEvent(replay.list[next])
        updateReplay((r) =>
          r ? { ...r, index: next, at: Date.now(), beatMs: replayBeatMs(replay.list[next]) } : r,
        )
      }
    }, ms)
    return () => clearTimeout(t)
  }, [replay, replayBeatMs, updateReplay, animationHidden])

  const replayControls = replay?.list?.length
    ? {
        ...replay,
        beatMs: replay.beatMs || replayBeatMs(replay.list[replay.index]),
        seek: (index) => {
          const i = Math.max(0, Math.min(replay.list.length - 1, index))
          setAnimationEvent(replay.list[i])
          updateReplay((r) =>
            r
              ? { ...r, index: i, playing: true, done: false, at: Date.now(), beatMs: replayBeatMs(replay.list[i]) }
              : r,
          )
        },
        toggle: () => {
          if (replay.done) {
            setAnimationEvent(replay.list[0])
            updateReplay((r) =>
              r
                ? { ...r, index: 0, playing: true, done: false, at: Date.now(), beatMs: replayBeatMs(replay.list[0]) }
                : r,
            )
          } else updateReplay((r) => (r ? { ...r, playing: !r.playing, at: Date.now() } : r))
        },
      }
    : null

  const previewBlocked = !!(correction || edit || draft)
  const finalReview = state === '收尾中' && tail?.id === session?.id && tail?.note === microphoneNotes.current &&
    !!capture.current && capture.current === stoppingMic.current ? tail : null
  const blocked = !!state || thinking
  const retryWhileListening = trialWriter && state.startsWith('正在收音') && !thinking &&
    !correction && !edit && !!capture.current && !session?.accountPause?.writer && session?.writer === 'deepseek'
  const retryPending = retryWhileListening && canResumeMicrophone(session, queue.current)
  function resumeQueue() {
    const live = current.current
    if (!live || live !== session || doing.current || correction) return
    const speechOnly = canResumeMicrophone(live, queue.current)
    if (capture.current && (!retryWhileListening || !speechOnly)) return
    if (speechOnly && !canWrite(live))
      return say('实时提炼已暂停或达到本场上限，待整理原文已保留，未再次发送')
    if (speechOnly && waitingForService(live)) return
    if (speechOnly) draftHealth.current.reset()
    process()
  }
  const recordDisabled = state === '收尾中' || edit || (!state && (thinking || !!correction || !!error))
  const opening = inputNotice(state)
  function selectRevision(index, token) {
    const s = current.current
    if (!s || s !== session || blocked || doing.current || correction || capture.current ||
        queue.current.length || turn.current.length || !infinite || activeEngine.current !== 'on' ||
        (!fieldWriter(s.writer) && s.writer !== 'excerpt') || !shadow.current) return
    const record = s.records[index]
    const note = unpublished.get(record)
    if (!note?.choices?.some(c => c.token === token)) return
    const revision = resolveSpokenChoice(s, index, shadow.current.rows, token)
    if (!revision) {
      const reason = '原话或目标已经变化，请重新核对'
      setUnpublished(before => new Map(before).set(record, { reason, reviewOnly: true }))
      return say(reason)
    }
    const ticket = shadow.current.batch([index])
    shadow.current.mark('local', ticket)
    applyTurn(revision)
    observeCommit(ticket, [index])
    setPrior(old => ({ ...old, restorePending: { record, note } }))
    setUnpublished(before => {
      const next = new Map(before)
      next.delete(record)
      return next
    })
  }
  function retryRecord(index) {
    const s = current.current
    if (!s || s !== session || ((blocked || capture.current) && !retryWhileListening) || doing.current || correction ||
        queue.current.length || (!retryWhileListening && turn.current.length) || !infinite || activeEngine.current !== 'on' ||
        !fieldWriter(s.writer) || s.needsReview || !shadow.current) return
    if (!canWrite(s)) return say('实时提炼已暂停或达到本场上限，未再次发送')
    const record = s.records[index]
    const note = unpublished.get(record)
    if (!note || note.reviewOnly || note.choices || !record.recorded || record.imported || turn.current.includes(index) ||
        (s.writer === 'deepseek' && (s.summaryReview || !modelSource(s, shadow.current.rows).available(index))) ||
        !analysisInput(s, [index]).turns.length || screenSources(stageView(s), shadow.current.rows).blocked.has(index))
      return say('这段原文已变化或不允许公开，未发送')
    if (waitingForService(s)) return
    draftHealth.current.reset()
    queue.current.push([index])
    shadow.current.mark('queued', shadow.current.batch([index]))
    process()
  }
  async function exit() {
    if (archive || leaving.current) return false
    if (correction) {
      showRecords()
      say('请先保存或取消校对')
      return false
    }
    if (blocked) {
      say('请先停止收音并等待处理完成')
      return false
    }
    let complete = saved
    const pending = pendingArchive.current
    if (!saved && !untouched && !saveError && pending?.revision === saveRevision) {
      // Flush a just-landed crop immediately. A new edit, recording or
      // dialog during the commit cancels this exit, never the microphone.
      leaving.current = true
      let timer
      try {
        complete = await Promise.race([
          pending.flush(),
          new Promise(resolve => { timer = setTimeout(() => resolve(false), 2000) }),
        ])
        if (exitScope.current !== saveRevision || pendingArchive.current !== pending ||
            current.current !== session || capture.current || doing.current) return false
      } finally {
        clearTimeout(timer)
        leaving.current = false
      }
    }
    if (!complete && !untouched && !window.confirm(session?.saving
      ? '最后一次保存还未确认。取消后可以点「存档」重试。现在返回首页可能丢失未保存的修改，确定返回？'
      : hasDesk ? '画布和工作台记录尚未保存。确定结束并返回首页？' : '这份画布尚未保存。确定结束并返回首页？'))
      return false
    clearTimeout(nextBatch.current)
    queue.current = []
    hadSession.current = false
    animationSegments.current = []
    setAnimationCount(0)
    closeAnimation()
    sound.stop()
    captionInput?.clear()
    clearProofs()
    set(null)
    current.current = null
    archiveCursor.current = null
    correctionWrite.current = null
    accountScope.confirm()
    fieldResume.current = null
    shadow.current = null
    // Only after the recording, save guard and confirmation above. Neither
    // the public projection nor its undo data is needed on the home screen.
    previousProjection.current = null
    architecture.current = relationLane.current = null
    materialEpoch.current++
    setPrior(null)
    setVocabulary(null)
    setChecking(false)
    preview('')
    type('')
    setError('')
    setEdit(false)
    if (warning) dismissNotice?.(warning)
    resetWriterNotices()
    draftHealth.current.reset()
    warn('')
    openPanel(false)
    resetCamera()
    return true
  }
  const editing = edit || (session?.writer === 'local' && !session.records.length)
  const [artServices, setArtServices] = useState([])
  const [photoReviewFiles, setPhotoReviewFiles] = useState(false)
  useEffect(() => {
    if (!picture || !serverAvailable) return
    let open = true
    setArtServices([])
    setPhotoReviewFiles(false)
    call('status')
      .then((data) => {
        if (!open) return
        const { art } = routeDefaults(data)
        setPhotoReviewFiles(data.photoReviewFiles === true)
        setArtServices(
          art === 'local' ? [] : [...new Set([art, 'deepseek', 'gemini', 'openai'])].filter((p) => data[p]),
        )
      })
      .catch(() => open && setArtServices([]))
    return () => {
      open = false
    }
  }, [picture])
  const pages = Math.max(1, Math.ceil((session?.outline.length || 0) / 4))
  const flip = (delta) => {
    if (!session || session.page + delta < 0 || session.page + delta >= pages) return
    browsing.current = session.page + delta < pages - 1
    update({ page: session.page + delta, overview: false })
    resetCamera()
  }
  function submit() {
    const text = draft.trim()
    if (!text || correction || thinking || error) return
    if (editing) {
      try {
        const list = editNotes(
          text,
          session.outline,
          session.outline.some((b) => !b.points.length),
          (infinite && mode === 'on') || session.outline.some(
            (b) => b.label.length > 6 || b.points.some((p) => p.length > 20),
          ) ? fieldTextLimits : undefined,
        )
        apply(retainPointSources(list, session.outline), {
          corrected: true,
          needsReview: false,
          sources: Object.fromEntries(
            list.filter((b) => session.sources?.[b.label]).map((b) => [b.label, session.sources[b.label]]),
          ),
        })
        setError('')
        resetCamera()
        if (edit) {
          type('')
          setEdit(false)
        }
        openPanel(false)
      } catch (e) {
        say(e.message)
      }
    } else {
      type('')
      const rows = transcriptRows(
        text
          .split(/\n+/u)
          .map((line) => ({ text: line.trim() }))
          .filter((r) => r.text),
      )
      if (rows.some((r) => r.speaker) || (session.writer === 'excerpt' && rows.length > 1)) {
        for (const r of rows) enqueue(r.text, r.speaker, r.at || '')
      } else enqueue(text)
    }
  }
  const stage = useMemo(
    () =>
      stageView(
        session && { ...session, theme: visuals.theme, sceneMode: desk.sceneMode || session.sceneMode,
          hideNames: !!desk.hideNames },
        visuals.emphasis,
        desk.topicRules,
        visuals.reactions,
      ),
    [session, visuals.emphasis, desk.topicRules, desk.sceneMode, desk.hideNames, visuals.reactions, visuals.theme],
  )
  const protectedPublicIds = canvasView?.anchor?.ids || [canvasView?.focusId].filter(Boolean)
  function projectCanvas(source, previous) {
    if (!source) return null
    try {
      if (!shadow.current || !trial.current || mode === 'legacy' || mode === 'shadow')
        return legacyProjection(source, shadow.current?.rows)
      return projectStage(
        screenValuePhotos(source),
        shadow.current,
        {
          editorProjection: legacyProjection,
          hidden: desk.hideNames,
          presentationCards: presentation?.cards,
          theme: visuals.theme,
          actions: session.judgments,
          proposals: session.suggestions,
          formulaReviews,
          playable: sound.has,
          protectedPublicIds,
        },
        previous,
      )
    } catch {
      return {
        failed: true,
        fallback: {
          ...source,
          title: '',
          subtitle: '',
          records: [],
          cover: null,
          outline: [],
          photos: {},
          structure: { groups: [] },
        },
      }
    }
  }
  // Give each input revision an opaque token. Never retain a second stage or
  // skip a grant, correction, new utterance or draft to save a camera pass.
  const projectionInputs = useMemo(() => Symbol(),
    [stage, mode, desk.hideNames, presentation, visuals.theme, formulaReviews])
  const projection = useMemo(() => {
    const before = previousProjection.current
    if (mode === 'on' && !slowDraft && stage?.id && before?.sessionId === stage.id &&
        projectedInputs.current === projectionInputs && sameCameraRank(before, protectedPublicIds))
      return before
    return projectCanvas(stage, before)
  }, [projectionInputs, canvasView?.anchor, canvasView?.focusId])
  // The preview belongs only to the visible canvas. Keep the real outline,
  // journal, model context, review jobs and saved snapshots on the last commit.
  const previewProjection = useMemo(() => {
    if (!slowDraft || !stage || !infinite || mode !== 'on' || !projection?.graph ||
        slowDraft.adapter !== shadow.current || session.outline !== slowDraft.owner.outline ||
        !scopeIsCurrent(slowDraft.scope, session, activeMaterials.current, materialEpoch.current) ||
        !slowDraft.refs.every(i => session.records[i] === slowDraft.owner.records[i])) return
    try {
      const local = trialExcerpt(session, slowDraft.refs, slowDraft.adapter, slowDraft.ticket)
      if (!local) return
      const view = stageView({ ...session, outline: local.outline, sources: local.sources,
        theme: visuals.theme, sceneMode: desk.sceneMode || session.sceneMode, hideNames: !!desk.hideNames },
      visuals.emphasis, desk.topicRules, visuals.reactions)
      const result = projectCanvas(view, projection)
      if (result?.graph) return result
    } catch {
      // Ambiguous local content stays in the private transcript.
    }
  }, [slowDraft, projection, session, infinite, mode, stage, presentation])
  shortGate.current = !!(infinite && !artBlocked && !canvasView && !correction && !edit)
  // Never derive an on-stage hint from raw provider callbacks. Only this
  // channel knows whether captions were allowed for the *entire* turn.
  // Keep a single, bounded predecessor for the active public object.
  React.useLayoutEffect(() => {
    if (!captionInput?.subscribe || session?.speech !== 'aliyun') return
    let previous
    return captionInput.subscribe((event) => {
      if (event.level != null || event.hold) return
      const allowed = event.text && !event.final && !event.clipped &&
        shortGate.current && activeEngine.current === 'on'
      const next = allowed
        ? { id: event.serial, partial: event.text, expires: event.expires, replace: true }
        : null
      const graph = previousProjection.current?.graph
      const focus = graph?.activeId && next && previous?.expires > Date.now()
        ? stableDraftFocus(graph, current.current, previous, next) : null
      previous = next
      setQuick((old) => {
        if (!focus) return old?.draft ? null : old
        return old?.key === focus.key && old?.term === focus.term ? old : focus
      })
    })
  }, [captionInput, session?.id, session?.speech])
  const quickFocus =
    shortGate.current && quick?.revision === projection?.graph?.revision ? quick?.nodeId : null
  useEffect(() => {
    if (!quickFocus) return
    const previous = shadow.current
    let id = requestAnimationFrame(() => {
      id = requestAnimationFrame(() => {
        if (!document.hidden && document.querySelector('.field-mention'))
          previous?.phrase({ action: 'display', key: quick.key })
      })
    })
    const timeout = setTimeout(() => setQuick((old) => (old === quick ? null : old)), 4200)
    return () => {
      cancelAnimationFrame(id)
      clearTimeout(timeout)
    }
  }, [quickFocus, quick])
  React.useLayoutEffect(() => {
    if (projection?.graph) {
      previousProjection.current = projection
      projectedInputs.current = projectionInputs
    }
  }, [projection, projectionInputs])
  useEffect(()=>{
    if(!capture.current||!infinite||mode!=='on'||!session?.reviewStructure||!fieldWriter(session.writer)||session.needsReview||session.summaryReview||edit||correction||archive||!projection?.architecture)return
    if (!canWrite(session) || draftHealth.current.active(session.id)) return
    const schedule=architecture.current
    const row=session.records.at(-1)
    if(!row?.recorded||row.imported||row.private||row.withdrawn||row.speakerReview||row.partial)return
    const task=schedule?.take(projection,performance.now(),true)
    if(!task)return
    if (!reserveWriting(session, 'architecture')) { task.finish(null, null); return }
    const epoch = materialEpoch.current
    const adapter=shadow.current
    const ticket=adapter.batch(session.records.map((_,i)=>i))
    call('architecture', { ...task.input, provider: session.writer }).then(answer=>{
      const result=task.finish(answer,previousProjection.current)
      const now=current.current
      if(epoch!==materialEpoch.current||!result||!capture.current||now?.id!==session.id||adapter!==shadow.current||!adapter.valid(ticket)||schedule!==architecture.current||!now.reviewStructure||now.needsReview||now.summaryReview||now.writer!==session.writer||activeEngine.current!=='on'||!liveCanvas.current)return
      update({structureReview:result})
    }).catch(()=>task.finish(null,null))
  },[projection,session,infinite,mode,edit,correction,archive])
  useEffect(() => {
    if (!capture.current || !infinite || mode !== 'on' || !session?.reviewRelations ||
        !fieldWriter(session.writer) || session.needsReview || session.summaryReview ||
        edit || correction || archive || !projection?.relationPoints?.length) return
    if (!canWrite(session) || draftHealth.current.active(session.id)) return
    const schedule = relationLane.current
    const adapter = shadow.current
    const row = session.records.at(-1)
    if (!adapter || !row?.recorded || row.imported || row.private || row.withdrawn || row.speakerReview || row.partial) return
    const task = schedule?.take(projection, session.records, performance.now(), true)
    if (!task) return
    if (!reserveWriting(session, 'relations')) { task.finish(null, null); return }
    const epoch = materialEpoch.current
    const ticket = adapter.batch(session.records.map((_, i) => i))
    call('relations', { ...task.input, provider: session.writer }).then(answer => {
      const result = task.finish(answer, previousProjection.current)
      const now = current.current
      if (epoch !== materialEpoch.current || !result || !capture.current || now?.id !== session.id || adapter !== shadow.current ||
          !adapter.valid(ticket) || schedule !== relationLane.current || !now.reviewRelations ||
          now.needsReview || now.summaryReview || now.writer !== session.writer ||
          activeEngine.current !== 'on' || !liveCanvas.current) return
      update({ relationReview: result })
    }).catch(() => task.finish(null, null))
  }, [projection, session, infinite, mode, edit, correction, archive])
  const pauseResearch = !!(artBlocked || correction || archive || edit || picture || state.startsWith('导入'))
  const research = useResearch({
    projection,
    stage,
    shadow,
    mode,
    infinite,
    paused: pauseResearch,
    manual: !!canvasView,
    hidden: desk.hideNames,
  })
  React.useLayoutEffect(() => accountScope.listen(changed => {
    forgetReview()
    if (changed.includes('deepseek')) research.revoke()
    const handoff = accountHandoff(current.current, desk, changed)
    if (!handoff) return
    const { patch, writer, speech, presentation: fresh } = handoff
    accountScope.pause(patch.accountPause.providers)
    if (writer || speech) {
      materialEpoch.current++
      setTermNotes(new Map())
      if (fresh && fresh !== desk.presentation) {
        const next = { ...desk, presentation: fresh }
        setDesk(next)
        activeMaterials.current = activePresentation(next)
      }
    }
    update(patch)
    const stopped = speech && !!capture.current
    if (stopped) capture.current.cancel(accountChanged)
    else if (patch.hints != null)
      capture.current?.updateContext?.(guardedContext(current.current, patch.hints, visuals.theme))
    if (stopped) return
    const message = accountChanged
    warn(message)
    say(message)
  }))
  function confirmAccounts() {
    const owner = current.current
    const hold = owner?.accountPause
    if (!hold) return true
    const names = hold.providers.map(p => vendors[p]).join('、')
    const use = [
      hold.speech && '重新收音时会发送音频及手选提示',
      hold.writer && '后续整理会发送公开发言、提纲及已同意的参考词',
      hold.writer && owner.writingBudget && (owner.writingBudget.needsLimit
        ? '旧档用量未知，需另设本次上限才能启用实时提炼'
        : '本场已用次数保留，实时提炼需另点恢复'),
    ].filter(Boolean).join('。')
    if (!window.confirm(names + ' 账号已变更，允许本场使用新账号？\n' +
        (use ? use + '。' : '') + '不会补发已暂停的段落。资料与补图授权需另行确认。已发请求仍可能计费。')) return false
    accountScope.confirm()
    update({ accountPause: null })
    if (warning?.includes(accountChanged)) warn('')
    say('已确认新账号，已暂停的收音、实时提炼和自动补图不会自行重启')
    return true
  }
  // Only a confirmed edit may briefly take the place of the latest turn.
  // The very next utterance, undo or manual reorganisation ends the override.
  const unfilledGraph = useMemo(() => {
    const graph = research.graph
    if (!graph || !revisedTurn || canvasView || session?.records !== revisedTurn.records ||
        session.outline !== revisedTurn.outline) return graph
    const id = correctionTarget(graph, projection, shadow.current?.rows[revisedTurn.index], revisedTurn.points)
    return id && id !== graph.activeId ? { ...graph, activeId: id } : graph
  }, [research.graph, projection, revisedTurn, canvasView, session?.records, session?.outline])
  const slots = useCanvasFill({
    graph: unfilledGraph, session, current, theme:visuals.theme, projection, shadow, update,
    hidden: desk.hideNames, enabled: !!infinite && mode==='on',
    paused: !!(pauseResearch || error || checking || session?.pendingBatches?.length),
  })
  const closing = useClosingReview({
    graph: slots.graph,
    projection,
    shadow,
    ready: !!(session && infinite && (mode === 'on' || mode === 'preview') && !state && !thinking &&
      !checking && !error && !capture.current && !correction && !edit && !archive && !picture &&
      !replay?.playing && !session.pendingBatches?.length),
    canPresent: mode === 'on' && !artBlocked,
    view: canvasView,
  })
  // Always build evidence, grants and the closing review over the whole
  // approved recording. Bound only the part rendered on each screen.
  const onScreen = previewProjection || projection
  const sessionGraph = previewProjection?.graph || closing.graph
  const splitFocus = useMemo(() => {
    if (overviewFocus && !previewProjection && !fieldResume.current && !closing.active && !artBlocked)
      return checkedOverviewFocus(overviewFocus, fieldPosition?.current, onScreen, sessionGraph)
  }, [overviewFocus, previewProjection, closing.active, artBlocked, onScreen, sessionGraph])
  const { graph: fieldGraph, section } = useSessionSections({
    graph: sessionGraph, projection: onScreen, shadow, bookmark: fieldResume.current,
    enabled: !!(infinite && mode === 'on' && !session?.showcase),
    pinned: canvasView?.focusId || canvasView?.anchor?.primaryId || splitFocus ||
      (session?.id && fieldPosition?.current?.projection?.sessionId === session.id && fieldPosition.current?.primary),
    paused: !!(artBlocked || canvasView || picture || archive || edit || correction || sound.playing || closing.active),
  })
  if (section?.manual) shortGate.current = false
  const savedSection = section?.manual ? section.anchor : undefined
  // Invalidate "saved" on the first render, including a changed viewport
  // whose write is waiting for the speaker's drag to finish.
  const content = useMemo(() => Symbol(), [session, desk, draft, edit, positions, visuals.theme])
  const view = infinite && mode === 'on' && fieldPosition ? canvasView : null
  const saveRevision = useMemo(() => ({ content, view, section: savedSection }), [content, view, savedSection])
  const saved = !!session?.saving && committed === saveRevision
  React.useLayoutEffect(() => {
    exitScope.current = blocked || archive || correction ? null : saveRevision
    return () => { exitScope.current = null }
  }, [saveRevision, blocked, archive, correction])
  useEffect(() => {
    setSaveError(false)
    const cursor = archiveCursor.current
    if (!session?.saving || !cursor || current.current !== session) return
    const camera = fieldPosition?.current
    const step = archiveStep(cursor, saveRevision,
      camera?.projection?.sessionId === session.id ? camera.view : null, session)
    if (step === 'opened') {
      mark(saveRevision)
      return
    }
    let valid = true
    const task = scheduleArchive(step, async () => {
      if (!valid || current.current !== session || archiveCursor.current !== cursor) return false
      try {
        const receipt = await saveSession(canvas(), cursor)
        if (cursor !== archiveCursor.current || !current.current) return false
        if (receipt.fork && receipt.id !== current.current.localArchiveId) {
          update({ localArchiveId: receipt.id })
          say(receipt.preserve ? '原件已保留，修改已另存为兼容副本。'
            : '画布已在另一窗口更改，本窗口的工作已另存为副本。')
        } else if (valid) committedCorrection()
        return true
      } catch (e) {
        if (valid) {
          mark(null)
          setSaveError(true)
          say((correctionWrite.current ? '校对未保存，已暂停向观众发送画布。' : '自动保存失败。') + archiveMessage(e))
        }
        return false
      }
    })
    pendingArchive.current = { revision: saveRevision, flush: task.flush }
    return () => {
      valid = false
      task.cancel()
      pendingArchive.current = null
    }
  }, [saveRevision, say])
  useEffect(() => {
    if ((!session && !hasDesk) || untouched || (saved && !state && !thinking)) return
    const guard = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [!!session, saved, !!state, thinking, untouched, hasDesk])
  const researchPanel = useResearchPanel({
    research,
    stage,
    showRecord,
    rows: shadow.current?.rows,
    projection,
    proofs,
    reviews: formulaReviews,
    setReviews: setFormulaReviews,
    paused: pauseResearch,
    authority: shadow,
  })
  function playableRecord(id) {
    const point = projection?.knowledge?.nodes.find((n) => projection.publicIds.get(n.id) === id)
    if (!point?.refs.length) return
    const ref = point.refs[0]
    const index = shadow.current.rows.findIndex(
      (r) => r.sourceId === ref.sourceId && r.revision === ref.revision,
    )
    if (index < 0 || projection.blocked.has(index)) return
    return stage.records[index]
  }
  useEffect(() => {
    if (sound.playing && (!infinite || artBlocked || playableRecord(sound.playing) !== sound.record))
      sound.stop()
  }, [infinite, projection, sound.playing, artBlocked])
  const editorProjection = projection?.editor || projection
  const sourceNotes = useMemo(() => presenterSourceNotes(
    session?.records, editorProjection?.pendingClaims, infinite && mode === 'on' ? unpublished : null,
  ), [session?.records, editorProjection?.pendingClaims, infinite, mode, unpublished])
  const lastRecord = session?.records.at(-1)
  const previousRecord = session?.records.at(-2)
  const mayChooseOriginal = useMemo(() =>
    listening && offerOriginalPicker(presentation, lastRecord, previousRecord),
  [listening, presentation, lastRecord, previousRecord])
  const hearing = useMemo(() => nameReviews(session,
    infinite && mode === 'on' && !error ? projection?.graph : null, sourceNotes),
    [session, infinite, mode, error, projection, sourceNotes])
  const guide = useVisualGuide({
    live: infinite ? null : editorProjection?.fallback || stage,
    current,
    update,
    width,
    visuals,
    mode: desk.sceneMode || stage?.sceneMode,
    names: !desk.hideNames,
    say,
    paused: paused || !followPage || !!picture || !!correction || editing || archive,
  })
  const drawing = useAutoArt({
    stage: !infinite || mode !== 'on' ? editorProjection?.fallback || stage : stage,
    field:
      infinite && (mode === 'on' || mode === 'preview')
        ? mode === 'on' && !projection?.failed
          ? (fieldArt ?? null)
          : null
        : undefined,
    current,
    theme: visuals.theme,
    update,
    say,
    paused: !!(
      artBlocked ||
      session?.canvasFill ||
      presentation ||
      projection?.failed ||
      mode === 'preview' ||
      picture ||
      archive ||
      edit ||
      correction ||
      thinking ||
      error ||
      checking ||
      state.startsWith('导入') ||
      session?.pendingBatches?.length
    ),
  })
  showingOverview.current = !!stage?.overview
  function showTopic(index) {
    browsing.current = true
    update({ page: Math.floor(index / 4), overview: false, showcase: session.showcase })
    resetCamera()
  }
  function switchOverview() {
    browsing.current = false
    update({ overview: !stage.overview, showcase: session.showcase })
    resetCamera()
  }
  const recordNodes = useRef(null)
  // One local bookmark, never part of a session, editor payload or public view.
  // Use the committed projection only. A provisional caption cannot authorize it.
  const journal = shadow.current
  const reviewEpoch = materialEpoch.current
  const marking = !!(capture.current && state.startsWith('正在收音') && panelOpen && !editing && !correction)
  const tracking = infinite && mode === 'on' && !error && (marking || !!reviewRequest)
  const reviewInputs = useMemo(() => ({
    session, projection, shadow:journal, hearing, notes:sourceNotes, epoch:reviewEpoch,
  }), [session, projection, journal, hearing, sourceNotes, reviewEpoch])
  const targets = useMemo(() => tracking ? reviewTargets(reviewInputs) : new Map(), [tracking, reviewInputs])
  const held = currentReview(reviewRequest?.pin, targets) ? reviewRequest.pin : null
  const pinRow = React.useCallback((row, index) => {
    if (!marking || !capture.current || current.current !== session || shadow.current !== journal ||
        materialEpoch.current !== reviewEpoch || session?.records[index] !== row) return
    const pin = targets.get(row)
    if (pin?.index !== index || !currentReview(pin, reviewTargets(reviewInputs))) return
    setReviewRequest(old => currentReview(old?.pin, targets) && old.pin.index === index
      ? null : { pin, phase:'waiting' })
  }, [marking, targets, session, journal, reviewEpoch, reviewInputs])
  const pinning = marking && targets.size ? { targets, pinRow, index:held?.index } : null
  const reviewIdle = !blocked && !checking && !capture.current && !doing.current && !turn.current.length &&
    !queue.current.length && !session?.pendingBatches?.length && !error && !correction && !draft && !editing

  // Only offer a comparison after capture, inside an existing correction.
  // The live graph never receives a proposed spelling.
  const mayCompare = !!(correction && panelOpen && infinite && mode === 'on' && !blocked &&
    !checking && !error && !artBlocked && !picture && !archive && !editing && !draft &&
    !session?.pendingBatches?.length)
  const spelling = useMemo(() => mayCompare ? spellingClue(reviewInputs, correction) : null,
    [mayCompare, reviewInputs, correction])
  function trySpelling() {
    if (!mayCompare || !spelling || capture.current || doing.current || queue.current.length ||
        turn.current.length || current.current !== session || shadow.current !== journal ||
        materialEpoch.current !== reviewEpoch || leaving.current) return
    return applySpellingClue(reviewInputs, correction, spelling)
  }

  function startReview(explicit = false) {
    if (!held || !reviewIdle || current.current !== session || shadow.current !== journal ||
        reviewEpoch !== materialEpoch.current || leaving.current) return false
    const panel = reviewNotice.current?.closest('.transcript')
    const presenter = panelOpen && !artBlocked && !archive && !picture && panel?.isConnected &&
      panel.getClientRects().length > 0 && document.visibilityState === 'visible' && document.hasFocus() &&
      !document.fullscreenElement && !panel.closest('.presenting, .audience, [inert], [aria-hidden="true"]') &&
      !document.querySelector('dialog[open], [aria-modal="true"]')
    const atEnd = el => el && el.scrollHeight - el.scrollTop - el.clientHeight < 46
    const following = !canvasView && !section?.manual && !sound.playing && !replay?.playing &&
      !closing.active && !browsing.current && jumpTo.current == null && !recordNodes.current?.filtered &&
      !document.activeElement?.matches('input, textarea, select, [contenteditable="true"]') &&
      document.getSelection()?.isCollapsed !== false &&
      (listening ? panel?.dataset.following === 'true' :
        atEnd(panel?.querySelector('.record-scroll')) && atEnd(panel?.querySelector('.studio-body')))
    const selected = reviewDraft(held, reviewTargets(reviewInputs), { idle:reviewIdle, presenter, following, explicit })
    if (!selected) return false
    jumpTo.current = null
    setReviewRequest({ pin:held, phase:'open' })
    showRecords()
    correct(selected)
    return true
  }
  React.useLayoutEffect(() => {
    if (!reviewRequest) return
    if (!held || (reviewRequest.phase === 'open' && !correction)) return forgetReview()
    if (reviewRequest.phase !== 'waiting' || blocked || checking || capture.current || doing.current) return
    // One attempt at the stop boundary. Never jump later on refocus, closing
    // a dialog, returning from history, or finishing an unrelated edit.
    if (!startReview()) setReviewRequest({ pin:held, phase:'manual' })
  })
  const speakerChecks = useMemo(
    () => session?.records.flatMap((r, i) => (r.speakerReview ? [i] : [])) ?? [],
    [session?.records],
  )
  const speakerWait = useMemo(
    () => speakerChecks.length && session?.speech === 'whisper-speakers'
      ? speakerHold(session.records, !!state) : null,
    [speakerChecks, session?.speech, session?.records, state],
  )
  function openSpeakerCheck(target) {
    if (blocked || editing || correction || current.current?.speech !== 'whisper-speakers' ||
        !sameSpeakerCheck(current.current, target)) return
    showRecords()
    correct({ index: target.first, speaker: target.speaker || '', text: target.text,
      original: target.row, speakerQueue: true })
  }
  function inspectSpeaker() {
    if (!speakerWait || editing || correction) return
    const first = speakerWait.first
    const target = speakerCheckFrom(session, first)
    if (target?.first !== first || !sameSpeakerCheck(current.current, target)) return
    if (!blocked) return openSpeakerCheck(target)
    if (recordNodes.current) recordNodes.current.jump(first, true)
    else jumpTo.current = target
    showRecords()
  }
  useEffect(() => {
    const target = jumpTo.current
    if (target == null) return
    if (typeof target === 'object' && (target.forName
      ? !currentNameReview(current.current, projection?.graph, sourceNotes, target)
      : !sameSpeakerCheck(current.current, target))) {
      jumpTo.current = null
      return
    }
    if (recordNodes.current) {
      if (target?.forName) recordNodes.current.jump(target.index, true)
      else if (typeof target === 'object') recordNodes.current.jump(target.first, true)
      else recordNodes.current.jump(target)
      jumpTo.current = null
    }
  })
  function suggestedText(note, row, live) {
    if (note.local && (sourceNotes?.has(row) || projection?.failed ||
        projection?.blocked?.has(live?.records.indexOf(row)))) return
    return reviewText(note, row, live, materialEpoch.current, activeMaterials.current)
  }
  function inspectTerm(row, note) {
    const live = current.current
    if (!live || live !== session || blocked || correction || capture.current || doing.current) return
    const text = suggestedText(note, row, live)
    if (!text) return
    showRecords()
    correct({ index: live.records.indexOf(row), speaker: row.speaker || '', text, original: row, termNote: note })
  }
  function inspectName(target) {
    if (editing || correction || error || current.current !== session) return
    const hit = currentNameReview(session, projection?.graph, sourceNotes, target)
    if (!hit) return
    if (!blocked && held?.index === hit.index) return startReview(true)
    showRecords()
    if (blocked || capture.current || doing.current || turn.current.length) {
      if (recordNodes.current) recordNodes.current.jump(hit.index, true)
      else jumpTo.current = { ...hit, forName: true }
      return
    }
    const { index, row, range } = hit
    correct({ index, original: row, text: row.text, speaker: row.speaker || '', nameRange: range })
  }
  function showRecord(index) {
    const r = current.current?.records[index]
    if (!r) return
    if (!blocked && !correction && held?.index === index) return startReview(true)
    showRecords()
    if (edit) return say('请先完成提纲校对')
    if (correction && correction.index !== index) return say('请先完成当前发言的校对')
    if (!blocked && !correction) {
      correct({ index, speaker: r.speaker || '', text: r.text, original: r })
    } else jumpTo.current = index
  }
  function fix(confirmOnly = false) {
    return applyCorrection(correction, confirmOnly)
  }
  function applyCorrection(correction, confirmOnly = false) {
    const s = current.current
    if (
      blocked ||
      doing.current ||
      capture.current ||
      turn.current.length ||
      (reviewRequest?.phase === 'open' && (s !== session || shadow.current !== journal ||
        materialEpoch.current !== reviewEpoch || !currentReview(held, reviewTargets(reviewInputs)))) ||
      (correction.termNote && !suggestedText(correction.termNote, correction.original, s)) ||
      s?.records[correction.index] !== correction.original
    )
      throw Error('原文正在更新，请稍后重新选择')
    const before = { ...s, pendingBatches: [...queue.current] }
    const patch = confirmOnly
      ? { ...correctionUndo(before), records: [...before.records] }
      : valueCorrectionPatch(before, correction, shadow.current?.rows)
    // Saving text, splitting and bulk renames are not attribution approvals.
    if (confirmOnly && correction.original.speakerReview) {
      const { speakerReview, ...checked } = patch.records[correction.index]
      patch.records[correction.index] = checked
    }
    const page = Math.min(s.page, Math.max(0, Math.ceil(patch.outline.length / 4) - 1))
    setPrior(correctionUndo(before))
    queue.current = [...patch.pendingBatches]
    jumpTo.current = correction.index
    shadow.current?.sync(patch.records, [], { split: correction.second == null ? -1 : correction.index })
    updateCorrectedRecords({ ...patch, page })
    if (infinite && !canvasView && !artBlocked && !patch.needsReview && patch.outline !== before.outline &&
        correction.second == null && (mode === 'on' || mode === 'preview')) {
      const { records, outline } = current.current
      const points = new Set(outline.flatMap((b, i) =>
        b.points.filter((p, n) => before.outline[i]?.points[n] !== p)))
      showRevision({ records, outline, points, index: correction.index })
    }
    correct(null)
    if (page !== s.page) resetCamera()
    say(
      confirmOnly
        ? '已核对这段署名，可撤销'
        : patch.needsReview
          ? '已校对原文，原提纲保留待核对'
          : patch.outline !== before.outline
            ? '已更新本机原文、提纲和画布，可撤销'
            : '原文已校对，可撤销',
    )
    return current.current
  }
  async function refreshTopic(topic, related) {
    if (blocked || !related?.length || !['qwen', 'deepseek', group2].includes(session.writer)) return
    const publicInput = modelSource(session, shadow.current?.rows)
    if (!related.every(publicInput.available)) return say('包含未公开或待核对的原话，未发送给整理服务')
    const source = related
      .map((i) => publicInput.records[i]?.text)
      .filter(Boolean)
      .join('\n')
    const slot = session.outline.findIndex((b) => b.label === topic)
    if (!source || slot < 0) return
    wait(true)
    try {
      const { outline } = await call('outline', {
        provider: session.writer,
        title: publicInput.title,
        previous: [],
        text: source,
      })
      if (current.current?.id !== session.id || current.current.records !== session.records) return
      if (!outline?.[0]?.points?.length || outline[0].label === '原文片段')
        throw Error('信息不足，已保留原提纲')
      const label = outline[0].label
      const rename =
        topic.startsWith('原文片段') &&
        !session.outline.some((b) => b.label === label) &&
        !Object.hasOwn(session.photos || {}, topic)
      const next = session.outline.map((b, i) => {
        if (i !== slot) return b
        const { pointSources, ...original } = b
        return { ...original, label: rename ? label : topic, points: outline[0].points }
      })
      const patch = {}
      if (rename) {
        patch.sources = { ...session.sources, [label]: related }
        delete patch.sources[topic]
      }
      apply(next, patch)
      say('已根据校对后的原文更新要点，可撤销')
    } catch (e) {
      say(e.message || '整理未完成，已保留原提纲')
    } finally {
      wait(false)
    }
  }
  function spokenNames() {
    if (editing || correction || !hearing.size || speakerWait || session.accountPause) return null
    const last = Array.from(hearing.values()).reduce((a, b) => a.index > b.index ? a : b)
    if (held?.index === last.index) return null
    const canPin = pinning?.targets.get(last.row)?.index === last.index
    return (
      <div className="lc-name-intro">
        <span>听写名称 <strong>{last.name}</strong></span>
        <button type="button" onClick={() => canPin ? pinRow(last.row, last.index) : inspectName(last)}>
          {canPin ? held ? '改标此句' : '停收后核对' : blocked ? '查看原话' : '核对用字'}
        </button>
      </div>
    )
  }
  function termSuggestions(compact) {
    if (correction || edit || !termNotes.size) return null
    const available = [...termNotes].filter(([row, note]) => suggestedText(note, row, session))
    if (!available.length) return null
    return (compact ? available.slice(-1) : available).map(([row, note]) => (
      <div className="lc-possible-term" key={session.records.indexOf(row)} data-compact={compact}>
        <strong>{row.at} · {note.conflict ? '句末用字待核' : '句末可能漏了'}「{note.term}」</strong>
        {!compact && <small>{note.conflict ? '临时字幕与本场专名一致，定稿有一个同音字不同。'
          : '临时字幕与本场专名相近，定稿未保留。'}仅自己可见，需核对。</small>}
        {!compact && note.local && <small>原定稿　{row.text}</small>}
        <div>
          <button type="button" disabled={blocked} onClick={() => inspectTerm(row, note)}>
            {state ? '停收后核对' : thinking ? '整理后核对' : '预览订正'}
          </button>
          <button type="button" onClick={() => setTermNotes(before => {
            const next = new Map(before)
            next.delete(row)
            return next
          })}>忽略</button>
          {compact && available.length > 1 &&
            <button type="button" onClick={showRecords}>全部 {available.length} 处</button>}
        </div>
      </div>
    ))
  }
  const input = microphoneNotes.current
  const spoken = !!input?.spoken
  React.useLayoutEffect(() => {
    if (current.current === session) input?.checkRecords(session, reviewEpoch)
  }, [input, session, reviewEpoch])
  const issue = useMemo(() => input?.find(session?.reviews, gapVisit?.ticket, session, reviewEpoch),
    [input, inputChange, state, session, reviewEpoch, gapVisit])
  const gapVisible = !presenting && !editing && !correction && !session?.accountPause && !!issue
  useEffect(() => {
    if (!gapVisible || !panelOpen || !listening) visitGap(null)
  }, [gapVisible, panelOpen, listening])
  function inspectGap(ticket = issue?.ticket) {
    if (!ticket || !gapVisible || state || capture.current || leaving.current ||
        microphoneNotes.current !== input || current.current !== session || !input?.ended) return false
    const match = input.find(session.reviews, ticket, session, materialEpoch.current)
    if (match?.ticket !== ticket) return false
    visitGap({ ticket })
    showText()
    return true
  }
  const gap = gapVisible ? { ...issue, ready: !state, visit: gapVisit, inspect: inspectGap } : null
  const fills = localFills.current
  const fillReady = gapVisible && input.ended && !blocked && !error && !archive && !picture &&
    !doing.current && !queue.current.length && !turn.current.length && !capture.current
  React.useLayoutEffect(() => {
    fillVisit.current = fillReady && panelOpen && listening ? gapVisit : null
    if (current.current === session) fills?.check(session, materialEpoch.current)
  })
  function presentFills() {
    if (!fillReady || !fills) return
    const epoch = materialEpoch.current
    const currentView = () => current.current === session && microphoneNotes.current === input &&
      fills === localFills.current && materialEpoch.current === epoch && !leaving.current &&
      !capture.current && !doing.current && !turn.current.length && !queue.current.length
    const selected = () => currentView() && gapVisit && gapVisit === fillVisit.current
    return {
      notes: fills.read(session, epoch),
      open: fills.canEdit(session, epoch, gapVisit)
        ? which => selected() && fills.open(session, epoch, gapVisit, which) : undefined,
      commit(edit, value) {
        const note = selected() && fills.commit(session, epoch, gapVisit, edit, value)
        if (note) changeInput(n => n + 1)
        return note
      },
      undo(note) {
        if (currentView() && fills.undo(session, epoch, note)) {
          changeInput(n => n + 1)
          say('已撤销本轮补写，逐句定稿未改动。')
        }
      },
    }
  }
  function panel(download, topic) {
    const heading = (
      <>
        <TranscriptHeading
          reading={listening}
          switchView={listening ? showRecords : showText}
          close={() => openPanel(false)}
        />
        {held && !correction && !editing && (
          <div className="lc-name-intro lc-review-pin" ref={reviewNotice}>
            <span role="status">已标第 {held.index + 1} 段
              {hearing.get(session.records[held.index])?.name &&
                <strong>{hearing.get(session.records[held.index]).name}</strong>}
              {blocked && (marking ? ' · 停收后核对' : ' · 等待整理')}
            </span>
            {reviewIdle && <button type="button" onClick={() => startReview(true)}>去核对</button>}
            <button type="button" onClick={forgetReview}>取消标记</button>
          </div>
        )}
        {session.accountPause && (
          <div className="lc-budget-status" data-warning="true" role="status">
            <div><strong>账号已切换</strong>
              <button type="button" onClick={confirmAccounts}>确认新账号</button></div>
            <p>受影响的服务已暂停。已发送的内容无法撤回，仍可能计费。</p>
          </div>
        )}
        {speakerWait && !session.accountPause && !correction && !editing && (
          <div className="lc-budget-status" data-warning="true">
            <div>
              <strong>{speakerWait.count} 段发言人待核对</strong>
              <button type="button" onClick={inspectSpeaker}>{blocked ? '查看原话' : '核对发言人'}</button>
            </div>
            <p>{speakerWait.short ? '语音太短，无法确认发言人。' : '发言人不确定。'}
              这些原话暂不投屏。{state && '停止收音后可逐段核对。'}</p>
          </div>
        )}
        {listening && termSuggestions(true)}
        {listening && spokenNames()}
        {presentation && (
          <SpeakerNotes
            doc={presentation}
            row={
              !session.needsReview && !session.summaryReview && !correction && !editing &&
              !projection?.failed && !projection?.blocked?.has(session.records.length - 1)
                ? session.records.at(-1)
                : undefined
            }
            previous={session.records.at(-2)}
            open={() => pick({ tab: 'presentation' })}
          />
        )}
      </>
    )
    const minutes = openMinutes && (
      <MinutesButton
        open={openMinutes}
        available={!!(session.records.length || session.outline.length)}
        primary={listening && session.speech === 'local'}
      />
    )
    if (listening)
      return (
        <LiveText
          chooseOriginal={mayChooseOriginal && !session.needsReview && !session.summaryReview &&
            !editing && !correction && !projection?.failed && !projection?.blocked?.has(session.records.length - 1) &&
            !sourceNotes?.get(lastRecord)?.denial ? () => {
            if (current.current?.id !== session.id || current.current?.records.at(-1) !== lastRecord ||
                activeMaterials.current !== presentation) return
            pick({ tab: 'presentation' })
          } : undefined}
          heading={heading}
          spoken={spoken}
          gap={gap}
          fills={presentFills()}
          pinning={pinning}
          sourceNotes={sourceNotes}
          minutes={minutes}
          session={session}
          hideNames={desk.hideNames}
          partial={partial}
          reviewRemaining={finalReview?.left}
          narrating={narrating}
          clearDrafts={() => update({ interruptedDrafts: [] })}
          state={state}
          seconds={seconds}
          checking={checking}
          reviewing={!!session.review}
          recordDisabled={recordDisabled}
          toggle={() => toggle()}
          meter={meter}
          say={say}
          warning={
            error ||
            (gap && gapWarning.current === warning ? '' : warning) ||
            (!speakerWait && session.speech !== 'whisper-speakers' && !state && speakerChecks.length
              ? speakerChecks.length + ' 段发言人待核对，请打开「现场记录」。'
              : '')
          }
        />
      )
    const related = Object.hasOwn(session.sources || {}, topic) ? session.sources[topic] : null
    return (
      <aside className="transcript studio" aria-label="现场记录">
        {heading}
        <div className="studio-body">
          {!editing && !correction && guide.button}
          <WorkStatus
            session={stage}
            drawing={drawing}
            stopDrawing={() => update(fillAccess(null))}
            inserts={slots.inserts}
            removeInsert={job => {
              const key = job.source ? 'photoJobs' : 'artJobs'
              const jobs = current.current[key]
              if (jobs?.includes(job)) update({[key]:jobs.map(j=>j===job ? {...j,src:undefined,pending:false} : j)})
            }}
            state={state}
            thinking={thinking}
            saved={saved}
            confirmReview={() => update({ needsReview: false })}
            disabled={blocked || !!correction || editing}
          />
          <PhotoSuggestions items={slots.candidates} decide={slots.decide} paused={slots.reviewPaused} />
          <LiveBudget budget={session.writingBudget} pause={pauseWriting}/>
          {stage.structure.groups.length > 0 && !editing && (
            <div className="topic-links">
              {stage.structure.groups.map((g) => (
                <div key={g.signature}>
                  <button disabled={!!correction} onClick={() => showRecord(g.ref)} title="查看分组依据">
                    <strong>{g.label}</strong>
                    <span>{g.children.map((i) => session.outline[i].label).join('、')}</span>
                  </button>
                  <button
                    onClick={() => {
                      update({
                        rejectedGroups: [...(session.rejectedGroups || []), g.signature],
                        overview: true,
                      })
                      setPrior(null)
                      resetCamera()
                    }}
                  >
                    撤销分组
                  </button>
                </div>
              ))}
            </div>
          )}
          {!!session.rejectedGroups?.length && !editing && (
            <button
              className="link topic-restore"
              onClick={() => {
                update({ rejectedGroups: [], overview: true })
                resetCamera()
              }}
            >
              恢复自动分组
            </button>
          )}
          {state.startsWith('正在收音') && (
            <div className="mic-level" aria-label="麦克风输入电平" ref={meter}>
              <span />
            </div>
          )}
          {state.startsWith('正在收音') && vocabulary?.session === session.id && (
            <LiveTerms run={vocabulary} hints={session.hints} {...termOmissions} update={changeVocabulary} />
          )}
          <div className="studio-actions">
            <button onClick={() => pick(true)} disabled={!!correction}>
              <ImagePlus />
              配图
            </button>
            {state ? (
              <button className="stop-recording" onClick={() => toggle()} disabled={state === '收尾中'}
                data-input={opening && state} title={opening?.detail}>
                <Square />
                {inputAction(state)}
              </button>
            ) : (
              session.speech.startsWith('whisper') && (
                <>
                  <button
                    onClick={() => fileInput.current.click()}
                    disabled={blocked || editing || !!correction || !!error}
                  >
                    <FileAudio />
                    导入录音
                  </button>
                  <input
                    hidden
                    ref={fileInput}
                    type="file"
                    accept="audio/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (file) toggle(file)
                      e.target.value = ''
                    }}
                  />
                </>
              )
            )}
            <button
              ref={undoButton}
              disabled={blocked || !prior || !!correction || (!!error && !prior?.records)}
              onClick={() => {
                if (prior.records) {
                  shadow.current?.sync(prior.records)
                  queue.current = [...(prior.pendingBatches || [])]
                  jumpTo.current = prior.records.findIndex((r, i) => session.records[i] !== r)
                  if (jumpTo.current < 0) jumpTo.current = null
                }
                const { restorePending, ...patch } = prior
                if (restorePending) setUnpublished(before =>
                  new Map(before).set(restorePending.record, restorePending.note))
                if (prior.records) updateCorrectedRecords(patch)
                else update(patch)
                if (editing) type(asNotes(prior.outline))
                setPrior(null)
                resetCamera()
              }}
            >
              <Undo2 />
              撤销
            </button>
          </div>
          {!editing && related?.length > 0 && (
            <div className="source-links">
              <button
                className="source-jump"
                disabled={!!correction}
                onClick={() => recordNodes.current?.jump(related[0], true)}
              >
                定位「{topic}」原文 · {related.length} 段
              </button>
              {['qwen', 'deepseek', group2].includes(session.writer) && (
                <button
                  className="source-jump"
                  disabled={blocked || !!correction || !!error}
                  title={
                    fieldWriter(session.writer)
                      ? '用 ' + (session.writer === group2 ? 'GPT-6 Luna' : 'DeepSeek') + ' 重新提炼这个话题，可能计费'
                      : '用本机千问重新提炼这个话题，保留标题和配图'
                  }
                  onClick={() => refreshTopic(topic, related)}
                >
                  重新提炼
                </button>
              )}
            </div>
          )}
          {session.summaryReview && <p role="status">请检查提纲 · {session.summaryReview}</p>}
          <div className="record-scroll">
            {editing ? (
              <>
                <strong>每行一个话题</strong>
                <p>
                  {infinite
                    ? '冒号后写要点，用分号分隔。每个话题最多 6 项。所有话题都保留在同一张画布上。'
                    : '冒号后写要点，用分号分隔。每个话题最多 6 项，每 4 个话题自动分页。前两项单位相同或都是时长，可自动转成对比图。'}
                </p>
              </>
            ) : (
              <>
                {!session.records.length && (
                  <p>
                    {opening
                      ? opening.title + '。' + opening.detail
                      : state.startsWith('正在收音')
                        ? spoken ? '正在听写，等待下一句定稿。'
                          : '现在可以讲话了。说完一句稍作停顿，文字会出现在这里，随后自动整理到画布。'
                        : session.speech.startsWith('whisper')
                          ? '可以直接收音，也可以导入录音。点已完成的句子可校对文字和发言人。'
                          : '输入发言或使用已配置的麦克风。点原文即可校对。'}
                  </p>
                )}
                {termSuggestions(false)}
                {!!session.records.length && (
                  <TranscriptReview
                    key={session.id}
                    ref={recordNodes}
                    session={session}
                    rows={session.records}
                    draft={reviewRequest?.phase === 'open' && !held ? null : correction}
                    pinning={pinning}
                    spelling={spelling}
                    trySpelling={trySpelling}
                    change={correct}
                    save={fix}
                    blocked={blocked}
                    open={showRecord}
                    hearing={hearing}
                    inspectName={inspectName}
                    related={related}
                    checks={speakerChecks}
                    openSpeakerCheck={openSpeakerCheck}
                    notes={speakerNotes}
                    unpublished={sourceNotes}
                    dismissNotice={dismissNotice}
                    choiceApplied={prior?.restorePending?.record}
                    selectRevision={!error && !session.needsReview &&
                      (fieldWriter(session.writer) || session.writer === 'excerpt') ? selectRevision : null}
                    retryRecord={!error && !session.needsReview && fieldWriter(session.writer) ? retryRecord : null}
                    canRetryLive={retryWhileListening && !error && infinite && mode === 'on' &&
                      !session.summaryReview && !queue.current.length && canWrite(session)}
                  />
                )}
                {partial && <p className="draft">{partial}</p>}
                {error && (
                  <p className="error">
                    {error}{' '}
                    {session.pendingBatches?.length > 0 &&
                      '待整理 ' + session.pendingBatches.length + ' 批。'}
                    {isCloud(session.writer) && '重试将发送至 ' + serviceName(session.writer) + '，可能计费。'}{' '}
                    <button className="link" disabled={(blocked && !retryPending) || !!correction} onClick={trialWriter ? resumeQueue : process}>
                      重试整理
                    </button>{' '}
                    <button
                      className="link"
                      disabled={blocked || !!correction}
                      onClick={() => {
                        failed.current = false
                        queue.current = []
                        setPrior(null)
                        update({ pendingBatches: [] })
                        setError('')
                        say('已跳过待整理内容，原文仍可导出')
                      }}
                    >
                      仅保留原文
                    </button>
                  </p>
                )}
                <div ref={bottom} />
              </>
            )}
          </div>
          {!correction && (
            <div className="studio-form">
              {!editing && session.outline.length > 0 && (
                <div className="edit-row">
                  <button
                    disabled={blocked || (!!draft && session.writer !== 'local') || !!error}
                    onClick={editOutline}
                  >
                    校对提纲
                  </button>
                  {session.writer === 'excerpt' && <small>原文摘录 · 未经 AI 改写</small>}
                </div>
              )}
              {editing && !!session.records.length && (
                <small>这里仅编辑提纲。要同步修正数据，请在「现场记录」点原话。</small>
              )}
              {(editing || session.writer !== 'local') && (
                <>
                  <textarea
                    value={draft}
                    rows={editing ? 8 : 3}
                    aria-label={editing ? '画布提纲' : '补充发言'}
                    maxLength={editing ? 14000 : 1400}
                    placeholder={
                      editing
                        ? '公共空间：河岸步道；街角长椅\n通勤时间：步行 30 分钟；骑车 10 分钟'
                        : '在这里补充发言…'
                    }
                    onChange={(e) => type(e.target.value)}
                  />
                  <div className="cta">
                    {edit && (
                      <button
                        className="secondary"
                        onClick={() => {
                          setEdit(false)
                          type(session.writer === 'local' ? asNotes(session.outline) : '')
                        }}
                      >
                        取消
                      </button>
                    )}
                    <button
                      className="confirm"
                      disabled={!draft.trim() || thinking || !!error}
                      onClick={submit}
                    >
                      {editing ? '更新画布' : session.writer === 'excerpt' ? '添加摘录' : '提炼观点'}
                      <ArrowRight size={16} />
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
          {infinite && (
            <EnginePanel
              tools={researchPanel}
              closing={closing}
              mode={mode}
              change={changeEngine}
              decision={fieldDecision?.current}
              art={mode === 'on' ? session.canvasFill ? {
                reason: slots.queue.length ? '正在为已确认的观点补图' : '按公开观点选择实景与插图',
                usage: fillUsage(session),
              } : fieldArtStage(stage, fieldArt ?? null)?.artPlan : null}
              projection={mode === 'on' || mode === 'preview' ? projection : null}
              rows={shadow.current?.rows}
              actions={session.judgments || []}
              decide={(judgments) => update({ judgments })}
              showRecord={showRecord}
            />
          )}
          {shadow.current && mode !== 'legacy' && (
            <button
              className="link"
              onClick={() =>
                downloadFile(
                  '织语-并行核对.json',
                  new Blob([JSON.stringify(shadow.current.report(), null, 2)], { type: 'application/json' }),
                )
              }
            >
              导出并行核对记录 · 仅本机
            </button>
          )}
        </div>
        <div className="side-bottom">
          {minutes}
          <button className="secondary" onClick={openArchive}>
            <Archive size={16} />
            存档
          </button>
          <button className="secondary" aria-label="导出现场纪要" onClick={download}>
            <FileDown size={16} />
            导出纪要
          </button>
        </div>
      </aside>
    )
  }
  const recordsOpen = panelOpen && !listening
  const showInput = session?.speech === 'local' || editing || correction || error
  const quickRecording = !!capture.current && state.startsWith('正在收音')
  // The cover is a manual, one-way action. A new draft can invalidate
  // a withdrawal ticket without taking away the presenter's cover.
  const atLiveStage = isDesktop && quickRecording && infinite && mode === 'on' && !presenting &&
    !animationHidden && !previewProjection && !section?.manual && !quickFocus && !error &&
    !session?.accountPause && !leaving.current && !sound.playing
  const posterStop = usePosterStop({
    solo: isDesktop && quickRecording && infinite && mode === 'on' && !presenting && !artBlocked &&
      (!desk.sceneMode || desk.sceneMode === 'talk') && !archive && !correction && !edit && !canvasView &&
      !section?.manual && !previewProjection && !leaving.current && !sound.playing && !error,
    materialEpoch, pauseProjection, returnToStage: () => pick(false),
    enabled: atLiveStage && !partial && !checking && !draft,
    pausable: atLiveStage && !artBlocked && !archive && !edit && !correction && !canvasView,
    session, current, capture, shadow, material: activeMaterials, projection, fieldGraph, fieldPosition,
    fieldArt, saveError, apply: updateCorrectedRecords,
  })
  const offerName = !panelOpen && !speakerWait && !showInput && !previewBlocked && !artBlocked &&
    !picture && !archive && !session?.accountPause && !reviewRequest && !checking &&
    (quickRecording || (reviewIdle && !state && !gap))
  const quickName = useMemo(() => offerName && dockName(reviewInputs, quickRecording),
    [offerName, reviewInputs, quickRecording])
  function checkDockName() {
    if (!quickName || leaving.current || current.current !== session || shadow.current !== journal ||
        materialEpoch.current !== reviewEpoch || !!capture.current !== quickRecording) return
    const fresh = dockName(reviewInputs, quickRecording)
    if (!fresh || fresh.target.row !== quickName.target.row ||
        !currentReview(quickName.pin, reviewTargets(reviewInputs))) return
    if (quickRecording) {
      setReviewRequest({ pin:fresh.pin, phase:'waiting' })
      showText()
    } else if (!doing.current && !queue.current.length && !turn.current.length) {
      inspectName(fresh.target)
    }
  }
  const canEditOutline =
    !editing &&
    !correction &&
    !error &&
    !blocked &&
    session?.outline.length > 0 &&
    (!draft || session.writer === 'local')
  function changeVocabulary() {
    if (!capture.current?.changeVocabulary?.()) say('请等当前连接完成，或在下次收音时更新。')
  }
  const bar = session && (
    <div className="dock session-controls">
      {session.speech !== 'local' && (
        <button
          className={'confirm' + (state && !opening ? ' danger' : '')}
          onClick={() => toggle()}
          disabled={recordDisabled}
          title={opening ? opening.title + '。' + opening.detail : state ? '点击停止' : ''}
          aria-label={opening && opening.action + ' · ' + opening.title}
        >
          {state ? <Square size={13} fill="currentColor" /> : <Mic size={16} />}
          {opening ? opening.short : state.startsWith('正在收音') ? '停止收音' : state || '开始收音'}
        </button>
      )}
      {posterStop.control}
      {speakerWait && !panelOpen && !showInput && !session.accountPause && (
        <button
          type="button"
          className="action speaker-hold"
          title="发言人尚未确认，相关原话暂不投屏。打开现场记录查看"
          onClick={inspectSpeaker}
        >
          发言人待核 {speakerWait.count}
        </button>
      )}
      {quickName && (
        <button type="button" className="action speaker-hold" onClick={checkDockName}
          title={quickRecording ? '标记这段原话，停止收音后核对名称用字' : '打开原话并选中听写的名称'}>
          {quickRecording ? '标记名称' : '核对名称'}
        </button>
      )}
      {gap && !state && !(panelOpen && listening) && (
        <button type="button" className="action speaker-hold" aria-label="核对声音"
          title={gap.time + (gap.short ? ' 已有本机补听 · ' : gap.conflict ? ' 听写有分歧 · ' : gap.shortened ? ' 定稿较短 · ' : ' 未识别出文字 · ') + (gap.index != null ? '查看对应复听稿' : '查看复听情况')}
          onClick={() => inspectGap()}>
          核对声音{gap.count > 1 ? ' ' + gap.count : ''}
        </button>
      )}
      {!!showInput && (
        <button
          className="action"
          aria-expanded={!!recordsOpen}
          onClick={canEditOutline ? editOutline : recordsOpen ? () => openPanel(false) : showRecords}
        >
          {thinking ? <LoaderCircle size={16} className="spin" /> : <TextCursorInput size={16} />}
          {thinking
            ? '整理中'
            : error
              ? '整理失败'
              : editing || canEditOutline
                ? '编辑提纲'
                : correction
                  ? '继续校对'
                  : '补充发言'}
        </button>
      )}
      {slots.candidates.length > 0 && (
        <button type="button" className="action" onClick={() => {
          showRecords()
          requestAnimationFrame(() => {
            const preview = document.querySelector('.studio-body .photo-review')
            preview?.focus({ preventScroll: true })
            preview?.scrollIntoView({ block: 'nearest' })
          })
        }}>{slots.candidates.length} 张实景待选</button>
      )}
      {!animationHidden && animationCount > 0 && (
        <button
          className="action animation-replay-button"
          aria-label="查看动画"
          title="从头查看动画回放"
          onClick={() => startReplay(true)}
        >
          <Play size={16} />
          <span>查看动画</span>
        </button>
      )}
      {state.startsWith('正在收音') && vocabulary?.session === session.id &&
        <LiveTerms compact run={vocabulary} hints={session.hints} {...termOmissions} update={changeVocabulary} />}
      {state.startsWith('正在收音') && <LiveBudget compact budget={session.writingBudget} pause={pauseWriting}/>}
      <button
        className="action art-mode-button"
        ref={posterStop.anchor}
        aria-label={presentation ? '备用文档' : '即兴配图'}
        aria-description={posterStop.armed ? '本次收音已开启独讲撤图'
          : presentation && posterStop.setting ? '可在备用文档中开启独讲撤图' : undefined}
        title={!presentation ? '选择配图方式与本场限额' : posterStop.setting
          ? '查看讲者提纲、原图与独讲撤图设置' : '查看讲者提纲、手动展示或编辑原图'}
        onClick={() => pick({ tab: presentation ? 'presentation' : 'library' })}
      >
        <ImagePlus size={16} />
        <span>{presentation ? '备用文档' : '即兴配图'}</span>
        {posterStop.armed && <span className="solo-flag">独讲撤图开</span>}
      </button>
      <button
        className="action ca-save-button"
        aria-label="存档当前画布"
        aria-keyshortcuts="Meta+S Control+S"
        data-error={saveError}
        title="存档当前画布 · ⌘S / Ctrl+S"
        onClick={openArchive}
      >
        <Archive size={16} />
        <span>存档</span>
      </button>
      {!infinite && stage.canOverview && (
        <button
          className="action topic-map-toggle"
          aria-pressed={stage.overview}
          aria-label={stage.overview ? '查看分屏详情' : '查看全场总览'}
          title={stage.overview ? '查看分屏详情' : '查看全场总览'}
          onClick={switchOverview}
        >
          {stage.overview ? <PanelsTopLeft size={16} /> : <Network size={16} />}
          <span>{stage.overview ? '分屏' : '总览'}</span>
        </button>
      )}
      {!infinite && pages > 1 && !stage.overview && (
        <>
          <button className="tool" aria-label="上一页" disabled={!session.page} onClick={() => flip(-1)}>
            <ChevronLeft />
          </button>
          <span>
            {session.page + 1}/{pages}
          </span>
          <button
            className="tool"
            aria-label="下一页"
            disabled={session.page >= pages - 1}
            onClick={() => flip(1)}
          >
            <ChevronRight />
          </button>
        </>
      )}
    </div>
  )
  const illustration = picture && session && (
    <Illustrate
      visuals={visuals}
      approval={editorProjection}
      initialLabel={picture?.placement?.label || (typeof picture === 'string' &&
        editorProjection?.fallback.outline.some(b => b.label === picture) ? picture : '')}
      initialAnchor={picture?.placement?.anchor}
      initialTab={picture.tab || (presentation ? 'presentation' : 'apply')}
      presentation={desk.presentation}
      prepared={!!presentation}
      spokenStop={posterStop.setting}
      locked={artBlocked}
      showPoster={presentation ? (src) => {
        pick(false)
        showPoster(src)
      } : undefined}
      saveDoc={session.showcase ? undefined : (doc, access) => {
        materialEpoch.current++
        setTermNotes(new Map())
        activeMaterials.current = doc
        setDesk(old => ({ ...old, presentation: doc, presentationOff: false }))
        const manualHints = session.manualHints ?? (desk.presentation ? '' : session.hints ?? '')
        const hints = doc ? presentationHints(doc, manualHints) : manualHints
        update({ hints, manualHints,
          posterHolds: retainedPosterHolds(session.posterHolds, desk.presentation, doc) })
        capture.current?.updateContext?.(guardedContext(current.current, hints, visuals.theme))
        if (!doc) {
          update({ autoArt: true, ...fillAccess(null) })
          pick(false)
          say(['已从本场移除备用文档，云端补图保持关闭', '已发出的内容无法收回',
            capture.current && session.speech === 'aliyun' && hints !== session.hints &&
              '旧热词可能仍生效，点「热词」更新或等下次收音'].filter(Boolean).join(' · '))
          return
        }
        if (mode !== 'on') changeEngine('on', true)
        update({ autoArt: false, ...fillAccess(access) })
        activateField()
        pick(false)
        const words = doc.terms?.filter(t => t.selected).length || 0
        const pictures = doc.cards.filter(c => !c.visibility || c.visibility === 'auto').length
        const released = hasQuickGrant(presentation) && !hasQuickGrant(doc)
        const liveTerms = capture.current && session.speech === 'aliyun' && hints !== session.hints
        say([
          released ? '本场一键授权已撤销' : '已应用资料',
          words && words + ' 个专名', pictures && pictures + ' 张图可自动展示',
          released && '已发出的内容无法收回',
          liveTerms && (released ? '旧热词可能仍生效，点「热词」更新' : '点「热词」即可更新百炼即时热词，也可等下次收音'),
        ].filter(Boolean).join(' · '))
      }}
      session={stage}
      setLibrary={(library, autoArt, choices) => {
        if (presentation) {
          materialEpoch.current++
          setTermNotes(new Map())
          activeMaterials.current = undefined
          setDesk(old => ({ ...old, presentation: releaseRecommendations(old.presentation), presentationOff: true }))
          const hints = session.manualHints ?? ''
          update({ hints })
          capture.current?.updateContext?.(guardedContext(current.current, hints, visuals.theme))
        }
        const access = fillAccess(choices)
        const { artLimit, artGrant } = access
        if (access.canvasFill && !session.showcase) {
          if (mode!=='on') changeEngine('on',true)
          activateField()
        }
        update({ library, autoArt, ...access })
        pick(false)
        say(
          access.canvasFill?.photos && !artLimit
            ? access.canvasFill.photoMode === 'auto' ? '本场自动补实景，拿不准时保留原画面' : '本场实景由你手选'
            : artLimit
            ? '本场优先使用素材库，缺图时由 ' + imageProviderName(artGrant.provider) + ' 补图'
            : autoArt
              ? '已按关键词匹配本场素材'
              : '已关闭本场自动配图',
        )
      }}
      close={() => pick(false)}
      services={artServices}
      reserveManual={kind => {
        const live = current.current
        if (!live || live.id !== session.id || live.canvasFill !== session.canvasFill)
          throw Error('本场设置已变更，请重新选择配图')
        const { patch, limit } = manualImageAttempt(live, kind, visuals.theme)
        if (patch) update(patch)
        return limit
      }}
      photoReviewFiles={photoReviewFiles}
      draw={async (title, provider, placement) =>
        (await call('cover', { provider, title, placement, theme: visuals.theme })).cover
      }
      commit={(label, photo) => {
        if (prior?.records) setPrior(null)
        if (!label) {
          const { src, ...rest } = photo || {}
          update({ cover: src ?? null, coverSource: rest })
        } else update({ photos: { ...session.photos, [label]: photo } })
        pick(false)
        openPanel(false)
        resetCamera()
      }}
    />
  )
  return {
    session: stage,
    playingOriginal: sound.playing,
    playOriginal: (id) => sound.play(id, playableRecord(id)),
    mode,
    projection: onScreen,
    fieldGraph,
    sessionGraph,
    section,
    splitFocus,
    fieldResume,
    quickFocus: section?.manual ? null : quickFocus,
    quickLabel: quickFocus ? quick.term : null,
    quickKey: quickFocus ? quick.key : null,
    shadow,
    guide,
    desk,
    setDesk,
    saveError,
    correctingArchive: () => !!correctionWrite.current,
    archiveCursor,
    openArchive,
    clearDesk: () => setDesk(deskData()),
    previewRows: (records) => {
      if (current.current?.repeatSample && current.current?.showcase) update({ records, showcase: true })
    },
    previewBlocked,
    previewTopics: ({ topicStep, outline, records, sources }) => {
      const currentSample = current.current
      if (!currentSample?.showcase || currentSample.topicStep == null || previewBlocked) {
        say('请先完成当前编辑')
        return
      }
      setPrior(null)
      browsing.current = false
      // A rehearsal step appends the next utterance. Reuse unmodified rows
      // so a point already open on another screen retains its evidence.
      const next = rehearsalRows(currentSample.records, records)
      update({ topicStep, outline, records: next, sources, showcase: true, overview: true, page: 0 })
    },
    showRecords,
    showText: edit || correction || error ? showRecords : showText,
    previewPartial: preview,
    showRecord,
    repairBlocked: blocked || previewBlocked || !!error,
    saveRepair: applyCorrection,
    listening,
    saveReport: (aiReport) => update({ aiReport }),
    enter,
    exit,
    bar,
    panel,
    state,
    finishingReview: finalReview?.ticket,
    reviewViewBusy: !!(thinking || edit || correction || archive || picture || error || browsing.current ||
      session?.pendingBatches?.length),
    spoken,
    gap,
    partial,
    warning: gap && !state && gapWarning.current === warning ? '' : warning,
    blocked,
    recordDisabled,
    toggle: () => toggle(),
    saved,
    pages,
    flip,
    showTopic,
    illustration: (
      <>
        {illustration}
        {!animationHidden && animationEvent && <AnimationOverlay
          event={animationEvent}
          onClose={closeAnimation}
          theme={visuals?.theme}
          replay={replayControls}
          saved={animationCount}
        />}
        {guide.dialog}
        {session && archive && (
          <SaveDialog
            session={session}
            recording={!!state}
            save={storeVersion}
            close={() => showArchive(false)}
          />
        )}
      </>
    ),
    picture,
    showPresentation: () => pick({ tab: 'presentation' }),
    showPicture(label,word) {
      const placement = inkPlacement(editorProjection,word)
      pick(placement && (!label || label === placement.label || !editorProjection?.fallback.outline.some(b=>b.label===label))
        ? { placement, tab:'apply' } : label || true)
    },
    hidePicture: () => pick(false),
  }
}
