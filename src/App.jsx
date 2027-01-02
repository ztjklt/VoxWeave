import { visiblePoint } from './pen/placement.js'
import { projectionReturn } from './projectionReturn.js'
import { ArchiveNotice } from './ArchiveNotice.jsx'
import { useArchivePublication } from './useArchivePublication.js'
import { archiveCurtain } from './archiveCurtain.js'
import { projectionReview } from './projectionReview.js'
import { ModalLayer } from './ModalLayer.jsx'
import { accountProviders } from './accountScope.js'
import { useArtMist } from './useArtMist.js'
import { mapSetting, topicTiming } from './stageMotion.js'
import { InkStage } from './InkStage.jsx'
import { nativeTheme } from './visualIdentity.js'
import { audition } from './launch.js'
import { freshRepair } from './repair.js'
import { captionChannel } from './fieldVoice.js'
import { VoiceDemo } from './VoiceDemo.jsx'
import { voiceRehearsal } from './voiceRehearsal.js'
import { lectureExamples } from './lectureExamples.js'
import { ConversationDemo } from './ConversationDemo.jsx'
import {
  topicRehearsal,
  rehearsalSteps,
  engineRehearsal,
  explorationRehearsal,
  explorationSteps,
  engineSteps,
  conversationRehearsal,
} from './topicRehearsal.js'
import { styleTokens } from './visualSystem.js'
import React, { useState, useRef, useMemo, useEffect, useLayoutEffect, useCallback } from 'react'
import { flushSync } from 'react-dom'
import { PresenterCaptionSwitch } from './PresenterCaptionSwitch.jsx'
import { ArrowLeft, Play, Scan, Focus, Minus, Plus, Trash2 } from 'lucide-react'
import { AiSettings, Minutes } from './AiPanel'
import { reportSource, currentReport, serverAvailable, isDesktop } from './ai'
import { savePoster } from './Poster'
import { useRemote } from './Remote'
import { useMapRoom, MapBadge } from './MapRoom.jsx'
import { StudioSetup, useStudio } from './Studio.jsx'
import { missingImageCredit, publicMap } from './publicMap.js'
import { publicStageGraph } from './stageGraph.js'
import { placeCores, stabilizeField } from './fieldLayout.js'
import { bookmarkTarget, editingText, followShortcut, layoutLocks } from './fieldCamera.js'
import { releasePicturePlates } from './motion/picturePlates.js'
import { backInField } from './overviewBack.js'
import { useReviewOverview } from './useReviewOverview.js'
import { fieldVisit, restoreFieldBookmark, restoreSectionVisit, selectedSection } from './fieldBookmark.js'
import { SessionSections } from './engine/SessionSections.jsx'
import { ProjectedAtlas } from './engine/SessionAtlas.jsx'
import { useSessionAtlas } from './engine/useSessionAtlas.js'
import { readAtlas } from './engine/sessionAtlas.js'
import { useFieldPlan } from './engine/useFieldPlan.js'
import { fieldPaused } from './engine/plan.js'
import { publicationRights, revoked, priorCaptionEdit, publisher, subscriber } from './engine/publication.js'
import { sceneAllowed } from './publicHistory.js'
import { InfiniteStage, CanvasTools, saveInfinitePoster, saveSessionPoster } from './InfiniteStage.jsx'
import { liveMap, liveMarkdown } from './live'
import { Board, Spotlight } from './Board'
import { visualSettings, visualKey } from './visuals'
import { visualExample } from './editorial'
import { VisualMenu } from './VisualMenu'
import { Header, Transcript, Dialog } from './Controls'
import { StageControls, TranscriptWindow } from './PresenterTools'
import { useCanvasTour } from './useCanvasTour.js'
import { RepetitionDemo, emphasisExample, sampleExcerpt } from './FrequencyDemo'
import { roundtable } from './roundtable.js'
import { Director } from './Director.jsx'
import { deskBookmark, rememberDesk, resumeDesk } from './deskResume.js'
import { activePresentation } from './presentation.js'
import { arrange, publishScene } from './composition'
import { PublicCard } from './StageCard'
import { InterviewPicker, ProjectionBar } from './Interview.jsx'
import { Home } from './Home'
import { TopicRail } from './Desktop'
import { Player, duration, transcript } from './Player'
import {
  scenes,
  branches,
  titles,
  createMap,
  portraitMap,
  balancedMap,
  boardLayout,
  parentOf,
  getCamera,
  zoomAt,
  phaseAt,
  durationLabel,
  exportMarkdown,
  speakers,
  clamp,
  soundtrack,
} from './model'

const sampleRows = transcript.map((t) => ({
  speaker: speakers[t.who],
  at: durationLabel(t.at),
  text: t.text,
}))
const brand = '织语'
const DOC = 'forma-interview-1'
const entryPoint = new URLSearchParams(location.search).get('open') || document.documentElement.dataset.start
const fresh = { name: '创作者访谈 · 第 01 期', positions: {}, extras: [] }
const isAudience = location.hash.startsWith('#project-')
function loadDoc() {
  try {
    const stored = JSON.parse(localStorage.getItem(DOC))
    if (stored?.name && stored.positions && Array.isArray(stored.extras)) return stored
  } catch {}
  return fresh
}
const channelId = isAudience ? location.hash.slice(1) : 'project-' + Math.random().toString(36).slice(2)
const relay =
  location.protocol !== 'file:' && typeof BroadcastChannel !== 'undefined'
    ? new BroadcastChannel(channelId)
    : null
const canvasHelp = '0 全图，M 切换完整画布和分栏阅读，Esc 返回，G 跟随发言，S 框选，空格播放或暂停，T 转写，F 全屏'
// Return pointer clicks on playback controls to the canvas shortcuts.
// Keyboard and assistive-technology activations keep their button focus.
function releasePointerFocus(e) {
  if (!e.detail) return
  const button = e.target.closest(
    '.stage-controls button, .infinite-tools button, .voice-demo button, .player button',
  )
  if (button && button === document.activeElement) button.blur()
}
const full = () => {
  const el = document.documentElement
  if (!document.fullscreenElement) el.requestFullscreen?.().catch(() => {})
}
const closeFull = () => {
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
}

export default function App() {
  const [bookmark, setBookmark] = useState(deskBookmark)
  const [restoring, setRestoring] = useState(!!bookmark)
  const [home, setHome] = useState(
    !isAudience &&
      ![
        'demo',
        'visuals',
        'live',
        'interview',
        'director',
        'emphasis',
        'roundtable',
        'story',
        'topics',
        'engine',
        'explore',
        'rhythm',
        'voice',
        'wetland',
        'press',
        'album',
      ].includes(restoring ? null : entryPoint),
  )
  const [visuals, applyVisuals] = useState(visualSettings)
  // Opening a saved canvas may change its rendering, never the user’s default.
  const preferredTheme = useRef(visuals.theme)
  function setVisuals(patch) {
    if (patch.theme) preferredTheme.current = patch.theme
    const next = { ...visuals, ...patch }
    applyVisuals(next)
    try {
      localStorage.setItem(visualKey, JSON.stringify({ ...next, theme: preferredTheme.current }))
      const url = new URL(location.href)
      if ((patch.theme && url.searchParams.has('style')) || (patch.canvasMotion && url.searchParams.has('canvasMotion'))) {
        if (patch.theme) url.searchParams.delete('style')
        if (patch.canvasMotion) url.searchParams.delete('canvasMotion')
        history.replaceState(history.state, '', url.href)
      }
    } catch {
      say('当前视觉偏好仅在本页生效')
    }
  }
  // Projection windows never need this device's saved interview draft.
  const [doc, change] = useState(isAudience ? fresh : loadDoc)
  const [saved, setSaved] = useState(true)
  const [menu, setMenu] = useState('')
  const [modal, setModal] = useState(() =>
    isAudience || restoring
      ? ''
      : ['interview', 'director'].includes(entryPoint)
        ? entryPoint
        : !serverAvailable
          ? ''
          : entryPoint === 'live'
            ? 'studio'
            : ['openai', 'usage'].includes(entryPoint)
              ? 'ai'
              : '',
  )
  const [aiTab, setAiTab] = useState(
    entryPoint === 'usage' ? 'budget' : entryPoint === 'openai' ? 'keys' : 'routes',
  )
  const [aiHome, setAiHome] = useState(null)
  const [initialVendor, setInitialVendor] = useState(entryPoint === 'openai' ? 'openai' : 'deepseek')
  const [demoReport, setDemoReport] = useState(null)
  const [minutesSource, setMinutesSource] = useState(null)
  const [sidebar, toggleSide] = useState(false)
  const [stage, setStage] = useState(isAudience)
  const [toast, notify] = useState('')
  const [playing, setPlaying] = useState(false),
    [time, setTime] = useState(0),
    [preview, setPreview] = useState(true)
  const [focus, setFocus] = useState('root'),
    [follow, setFollow] = useState(true)
  const [muted, setMute] = useState(false),
    [rate, setRate] = useState(1)
  const [manual, setManual] = useState(null),
    [instant, setInstant] = useState(false)
  const [size, measure] = useState({ w: window.innerWidth, h: window.innerHeight - 68 })
  const [expanded, setExpanded] = useState(false)
  const [narrating, setNarrating] = useState(false)
  const [replayCut, setReplayCut] = useState(0)
  const narration = useRef(null)
  const localExample = useRef(null)
  const collapse = useCallback(() => {
    setExpanded(false)
    setMenu('')
  }, [])
  const [projected, setProjected] = useState(null)
  const [infinite, setInfinite] = useState(false)
  const [canvasView, setCanvasView] = useState(null)
  const pendingPaint = useRef(null)
  const frameProbes = useRef(new WeakMap())
  const [publishedCanvas, setPublishedCanvas] = useState(null)
  const canvasRef = useRef(null)
  const previousGraph = useRef(null)
  const previousSession = useRef(null)
  const fieldPosition = useRef(null)
  const sectionViews = useRef(new Map())
  const legacyGraph = useRef(null)
  const rights = useRef(null)
  const posterRevision = useRef(0)
  const checkingFrame = useRef({ blackout: true })
  const [curtain] = useState(archiveCurtain)
  const [wire] = useState(publisher)
  const [receiver] = useState(() => subscriber(crypto.randomUUID()))
  const [fieldArt, setFieldArt] = useState(null)
  const fieldDecision = useRef(null)
  const [positions, reposition] = useState({})
  const [remote, setRemote] = useState(null)
  const [audienceConnected, setAudienceConnected] = useState(false)
  const [quote, setQuote] = useState(() => {
    if (isAudience || entryPoint !== 'director') return null
    const artwork = arrange(sampleRows).find((item) => item.kind === 'illustration')
    return artwork ? { scene: publishScene(artwork, visuals.theme) } : null
  })
  const [savedRepair, rememberRepair] = useState(null)
  const sceneOrigins = useRef(new WeakMap())
  const [held, hold] = useState(null)
  const [manualBlack, darken] = useState(false)
  const [screenGate] = useState(projectionReview)
  const [screenCheck, setScreenCheck] = useState(null)
  const [resumeCheck, askToResume] = useState(null)
  const protectDisplay = useRef(null)
  const blackout = manualBlack || !!screenCheck
  function toggleBlackout() {
    if (archive.blocked()) return say('请先在画布库核对原件')
    if (screenGate.blocked()) {
      if (stage) return say('请退出全屏，在讲者端核对投影')
      if (screenCheck?.state === 'unconfirmed') return protectDisplay.current?.()
      if (screenCheck?.state === 'ready') askToResume(screenCheck)
      return
    }
    if (blackout && pendingRepair) {
      say('有校对原话待核对，请在工作台继续核对或仅保存记录')
      if (!modal) openModal('director')
      return
    }
    if (!blackout) hold(held || frame)
    darken(!blackout)
  }
  const [ready, markReady] = useState(!isAudience)
  const sent = useRef(null)
  const directPort = useRef(null)
  const [selection, setSelection] = useState(null)
  const audio = useRef(null),
    viewport = useRef(null),
    messageTimeout = useRef(0),
    wheelTimeout = useRef(0)
  const gestures = useRef({ pointers: new Map() }),
    blockClick = useRef(false)
  const audienceWindow = useRef(null),
    latest = useRef(null),
    camRef = useRef(null)
  const say = useCallback((msg) => {
    notify(msg)
    clearTimeout(messageTimeout.current)
    messageTimeout.current = setTimeout(() => notify(''), 2900)
  }, [])
  const [voice] = useState(() =>
    captionChannel((data) => {
      if (audienceWindow.current && !audienceWindow.current.closed) sendAudience({ type: 'caption', data })
    }),
  )
  const [captionSession, setCaptionSession] = useState(null)
  const studio = useStudio({
    activateField: () => {
      setInfinite(true)
      if (!infinite) setCanvasView(null)
      setQuote(null)
    },
    showPoster: (src) => {
      toggleSide(false)
      setQuote({ poster: src })
      if (held || blackout) say('仅本机预览，投影保持锁定')
    },
    captionInput: voice,
    pauseProjection: () => protectDisplay.current?.(),
    narrating,
    presenting: stage || isAudience,
    fieldArt,
    canvasView,
    overviewFocus: !isAudience && canvasView?.fit ? canvasRef.current?.overviewFocus?.(canvasView) : undefined,
    fieldPosition,
    fieldDecision,
    artBlocked: !!(held || blackout || isAudience),
    resetField: (preserveHold) => {
      setCanvasView(null)
      if (!preserveHold) hold(null)
      setFieldArt(null)
    },
    visuals,
    positions,
    infinite,
    width: size.w,
    paused: !!(infinite || isAudience || quote || modal || blackout || held || home),
    followPage: !infinite && !manual && focus === 'root',
    say,
    dismissNotice: message => notify(old => old === message ? '' : old),
    openPanel: toggleSide,
    panelOpen: sidebar,
    openMinutes: serverAvailable ? () => openModal('minutes') : undefined,
    resetCamera: () => {
      // Detail slots are reused between pages. Stable overview positions
      // belong to the same topics even after visiting another detail page.
      reposition((old) => Object.fromEntries(Object.entries(old).filter(([id]) => /^topic-t\d+$/.test(id))))
      go('root', false)
    },
  })
  const live = isAudience ? projected : studio.session
  const correctingArchive = !isAudience && studio.correctingArchive()
  const archive = useArchivePublication(studio.archiveCursor, !isAudience && live?.saving, () => {
    // A second speaker changed the authority, not the private working copy.
    // Close public outputs while retaining the microphone and pending edits.
    latest.current = { blackout: true }
    sendAudience({ type: 'show', data: latest.current })
    posterRevision.current++
    activeMinutes.current = null
    voice.clear('revoked')
    handset.stop()
    hold(null)
    setQuote(null)
    setCaptionSession(null)
    setFieldArt(null)
    setMenu('')
    setModal(value => ['minutes', 'remote', 'director', 'interview'].includes(value) ? '' : value)
    studio.hidePicture()
    darken(true)
  }, (mask, signal) => curtain.protect(mask, signal, stage,
    () => sendAudience({ type: 'show', data: checkingFrame.current })),
  (signal, begin, finish) => room.protect(signal, begin, finish), () => {
    // A refused write in another tab cannot implicitly authorize an old
    // frame. Keep the separate audience screen blank during local inspection.
    latest.current = sent.current = checkingFrame.current
    sentAtlas.current = null
    voice.clear('revoked')
    hold(null)
    setQuote(null)
    darken(true)
  })
  const pendingRepair = live && savedRepair && freshRepair(savedRepair, live) ? savedRepair : null
  useLayoutEffect(() => {
    if (savedRepair && !pendingRepair) rememberRepair(null)
  }, [savedRepair, pendingRepair])
  const hidden = !!studio.desk.hideNames
  const deskView = studio.projection?.editor || studio.projection
  const safeLive = deskView?.fallback || live
  const deskSource = deskView?.fallback
  const displayMap = useMemo(
    () => (isAudience ? projected : publicMap(safeLive, hidden)),
    [projected, safeLive, hidden],
  )
  const legacyCanvas = useMemo(() => {
    if (isAudience || !infinite || !safeLive || studio.mode === 'on') return null
    const graph = publicStageGraph(safeLive, hidden, legacyGraph.current, visuals.theme)
    return { ...graph, slots: placeCores(graph, legacyGraph.current?.slots) }
  }, [infinite, safeLive, hidden, visuals.theme, studio.mode])
  const previewOnly = studio.mode === 'preview'
  // Only an explicitly launched, unedited example can select its own
  // recorded public revisions. A loaded document cannot opt into one.
  const excerpt =
    live?.showcase && live.id === localExample.current && !hidden && !isAudience
      ? lectureExamples.get(live.voiceDemo)
      : null
  const rawGraph =
    !isAudience && infinite && (previewOnly || studio.mode === 'on')
      ? excerpt?.graphAt(live.topicStep, visuals.reactions) || studio.fieldGraph
      : null
  const section = rawGraph && !previewOnly && !excerpt ? studio.section : null
  const sectionIndex = section?.index ?? 0
  const sectionAnchor = section?.anchor
  const reviewingSection = !!section?.manual
  const fieldHelp = section
    ? 'O 打开整场目录，[ 和 ] 换段，R 查原话，0 看本段全图，M 切换完整画布和分栏阅读，Esc 返回，G 跟随现场，S 框选，空格播放或暂停，T 转写，F 全屏'
    : canvasHelp
  const rightsGraph = studio.sessionGraph ?? studio.fieldGraph
  const permission = useMemo(
    () => publicationRights(live, studio.projection,
      studio.projection?.legacyRows || studio.shadow.current?.rows, hidden, rightsGraph),
    [live, studio.projection, hidden, rightsGraph],
  )
  const manualPoster = !isAudience && (held?.quote?.poster || quote?.poster)
  const invalid = revoked(rights.current, permission) || !!(manualPoster &&
    !activePresentation(studio.desk)?.cards.some(card => card.src === manualPoster && card.visibility !== 'private'))
  const cameraPolicy = {
    held: !!held,
    blackout,
    paused: !!(modal || studio.playingOriginal),
  }
  const cameraHeld = fieldPaused(cameraPolicy) || (reviewingSection && !canvasView)
  const planned = useFieldPlan(rawGraph, {
    manual: !!canvasView || reviewingSection,
    ...cameraPolicy,
    preview: previewOnly,
    // A deliberate jump starts a new reading interval. Natural playback
    // continues to use the existing minimum hold for each card.
    sessionId: excerpt ? live.id + '/' + replayCut : live?.id,
    setFieldArt,
  })
  fieldDecision.current = planned.plan?.reason
  const priorPosition = fieldPosition.current
  const crossing = priorPosition && priorPosition.projection.sessionId === live?.id &&
    (priorPosition.graph.sessionSection ?? 0) !== sectionIndex
  const reopened = useMemo(() => {
    if (isAudience || previewOnly || !rawGraph || invalid) return null
    if (studio.fieldResume.current)
      return restoreFieldBookmark(section?.recovered || studio.fieldResume.current, studio.projection, planned.graph)
    const local = sectionAnchor && sectionViews.current.get(sectionAnchor)
    return restoreSectionVisit(priorPosition, canvasView, local, studio.projection, planned.graph)
  }, [rawGraph, planned.graph, studio.projection, previewOnly, invalid, sectionIndex, sectionAnchor, live?.id])
  const carry = crossing && canvasView && !invalid
  const resume = (studio.fieldResume.current || (crossing && reviewingSection)) && reopened?.view
  const screenView = carry ? reopened?.view || { fit: true } : canvasView || resume || null
  const positionedGraph = useMemo(() => {
    if (isAudience) return publishedCanvas?.graph
    if (!rawGraph || !planned.graph) return legacyCanvas
    const sameSession = live?.id && previousSession.current === live.id &&
      (previousGraph.current?.sessionSection ?? 0) === sectionIndex
    const previous = sameSession && previousGraph.current?.engineVersion === 2 ? previousGraph.current : null
    const first = !previous && reopened
    // Read the current lock when placing new content. A view change alone
    // must leave the public coordinates untouched on both displays.
    return stabilizeField(
      first ? { ...planned.graph, slots: first.slots, placements: first.placements } : planned.graph,
      previous,
      layoutLocks(screenView, sameSession ? canvasRef.current?.current : null),
    )
  }, [publishedCanvas?.graph, rawGraph, planned.graph, legacyCanvas, live?.id, reopened, sectionIndex])
  const canvasGraph = useMemo(
    () =>
      !isAudience && !reviewingSection && studio.quickFocus && positionedGraph
        ? { ...positionedGraph, shortFocus: studio.quickFocus, shortLabel: studio.quickLabel }
        : positionedGraph,
    [positionedGraph, studio.quickFocus, studio.quickLabel, reviewingSection],
  )
  const demoVoice = !isAudience && live?.voiceDemo && live.showcase && live.speech === 'local'
  const captionKey = live && live.id + '/' + studio.mode
  const canCaption = !!(!isAudience && !archive.paused && infinite && live && (demoVoice || live.speech !== 'local'))
  const captionsOn = !!(canCaption && captionKey && captionSession === captionKey)
  const captionPaused = !!(held || blackout || permission?.failed || quote || !canvasGraph)
  const suspended = archive.checking || captionPaused
  useReviewOverview({
    ticket: studio.finishingReview,
    sessionId: live?.id,
    state: studio.state,
    camera: canvasRef,
    view: screenView,
    blocked: !!(isAudience || home || modal || !infinite || !rawGraph || studio.mode !== 'on' ||
      invalid || suspended || cameraHeld || reviewingSection || excerpt || previewOnly ||
      archive.paused || studio.quickFocus || studio.reviewViewBusy ||
      !studio.projection || studio.projection.blocked?.size !== 0 || studio.projection.failed),
  })
  useLayoutEffect(() => {
    if (isAudience) return
    voice.configure(captionKey, captionsOn && !captionPaused, !previewOnly, archive.checking)
    if (!canCaption || captionSession !== captionKey) setCaptionSession(null)
  }, [voice, captionKey, captionsOn, captionSession, canCaption, captionPaused, archive.checking, previewOnly])
  const autoCaption = useRef(null)
  useLayoutEffect(()=>{
    if (!live) { autoCaption.current=null; return }
    if (!live.startWithCaptions || !canCaption || autoCaption.current===live.id || studio.mode!=='on')return
    autoCaption.current=live.id
    setCaptionSession(captionKey)
  },[canCaption,live?.id,live?.startWithCaptions,captionKey,studio.mode])
  const captionSwitch = canCaption && (
    <PresenterCaptionSwitch
      notice={voice.notice}
      enabled={captionsOn}
      suspended={suspended}
      previewOnly={previewOnly}
      onClick={() => {
        setCaptionSession(captionsOn ? null : captionKey)
        say(
          captionsOn
            ? '已关闭现场字幕'
            : previewOnly
              ? '仅讲者画布显示，下一句开始'
              : '下一句起，画布和大屏将显示临时原话，识别可能有误',
        )
      }}
    />
  )
  useLayoutEffect(() => {
    previousGraph.current = positionedGraph
    previousSession.current = live?.id
    legacyGraph.current = legacyCanvas
    const before = rights.current
    rights.current = permission
    if (invalid && !isAudience) {
      posterRevision.current++
      const prior = !suspended && captionsOn && !manualPoster && !previewOnly &&
        priorCaptionEdit(before, permission, live, studio.shadow.current?.rows)
      if (prior) voice.retirePrevious(prior)
      else voice.clear('revoked')
      hold(null)
      setQuote(null)
      setFieldArt(null)
      if (audienceConnected && (held || permission?.failed || quote || !infinite)) {
        darken(true)
        say('原文或可见范围已更改，投影已黑屏。核对后可恢复。')
      }
    }
  }, [canvasGraph, legacyCanvas, permission, invalid, live?.id])
  useLayoutEffect(() => {
    if (isAudience || previewOnly || !positionedGraph || invalid || !studio.projection?.publicIds) {
      fieldPosition.current = null
      sectionViews.current.clear()
      return
    }
    const before = priorPosition?.graph.sessionSection ?? 0
    if (!sectionAnchor || priorPosition?.projection.sessionId !== studio.projection.sessionId)
      sectionViews.current.clear()
    if (crossing && sectionAnchor) {
      // The previously unsplit canvas belongs to the first section. Store
      // structural coordinates only, never the previous graph or captions.
      const entry = priorPosition.cursor || section.pages[before]?.anchor
      const visit = entry && fieldVisit({ ...priorPosition, section: entry })
      if (visit?.section) sectionViews.current.set(visit.section, visit)
    }
    // A deliberate return can restore a crop. Following speech restores
    // geometry only, so an old manual crop cannot pin the latest speaker.
    studio.fieldResume.current = null
    if (carry) setCanvasView(screenView)
    else if (resume && !canvasView) setCanvasView(resume)
    const view = screenView || resume || null
    const current = canvasRef.current?.current
    fieldPosition.current = {
      graph: positionedGraph, projection: studio.projection, view,
      primary: bookmarkTarget(view, current),
      cursor: sectionAnchor,
      section: selectedSection(section, view),
    }
  }, [positionedGraph, studio.projection, canvasView, reopened, previewOnly, invalid,
    sectionIndex, sectionAnchor, reviewingSection])
  const displayQuote = useMemo(() => {
    if (!infinite && !quote && !isAudience && studio.guide.card)
      return {
        scene: {
          ...publishScene(studio.guide.card, visuals.theme, !hidden),
          revision: studio.guide.revision,
        },
      }
    if (!hidden || !quote || quote.poster) return quote
    if (quote.scene)
      return {
        scene: { ...publishScene(quote.scene, quote.scene.theme, false), revision: quote.scene.revision },
      }
    const removeName = (line) => (line ? { text: line.text, at: line.at } : null)
    return { answer: removeName(quote.answer), prompt: removeName(quote.prompt) }
  }, [hidden, quote, studio.guide.card, studio.guide.revision, visuals.theme, infinite])
  const atlas = useSessionAtlas({
    session: live,
    projection: studio.projection,
    rows: studio.shadow.current?.rows,
    section,
    graph: studio.sessionGraph,
    visible: canvasGraph,
    view: screenView,
    enabled: !!(section && live && canvasGraph && !isAudience && !displayQuote && !modal &&
      !pendingRepair && !invalid && !permission?.failed && !studio.picture && !canvasGraph.closing),
    locked: !!(blackout || held || studio.playingOriginal),
    stage,
    connected: audienceConnected,
    permission,
  })
  const sentAtlas = useRef(null)
  const atlasVisible = isAudience ? readAtlas(publishedCanvas?.atlas) : atlas.card
  const tour = useCanvasTour({
    apiRef: canvasRef,
    graph: canvasGraph,
    view: canvasView,
    sessionId: sectionIndex ? JSON.stringify([live?.id, sectionIndex]) : live?.id,
    enabled: !isAudience && !demoVoice && !studio.state && !displayQuote,
    paused: !!(modal || studio.picture || studio.playingOriginal || blackout || atlas.mode),
  })
  function followSpeech() {
    atlas.close()
    tour?.pause()
    if (menu === 'presenter') setMenu('')
    section?.follow()
    canvasRef.current?.follow()
  }
  function visitSection(index) {
    if (!section?.pages[index]) return
    atlas.close()
    tour?.pause()
    if (menu === 'presenter') setMenu('')
    if (index !== section.index) setCanvasView(null)
    section.go(index)
  }
  function toggleTranscript() {
    setMenu('')
    if (sidebar) toggleSide(false)
    else if (live) studio.showText()
    else toggleSide(true)
  }
  function backToMap() {
    studio.guide.stop()
    setQuote(null)
  }
  useEffect(() => {
    if (bookmark) {
      let cancelled = false
      resumeDesk(bookmark)
        .then(({ canvas, scene }) => {
          if (cancelled) return
          startCanvas(canvas)
          if (canvas && bookmark.infinite === true) setInfinite(true)
          if (!bookmark.id) studio.setDesk((desk) => ({ ...desk, ...bookmark.sampleDesk }))
          if (scene) setQuote({ scene })
          setModal('director')
          setRestoring(false)
        })
        .catch(() => {
          if (cancelled) return
          rememberDesk(null)
          setBookmark(null)
          setRestoring(false)
          setModal('')
          setHome(true)
          say('上次的工作台无法恢复，请在画布库查看已保存的内容')
        })
      return () => {
        cancelled = true
      }
    }
    if (!isAudience && entryPoint === 'audition') {
      const draft = audition(location.hash)
      if (draft) startCanvas(draft)
      else say('未能读取这份提纲，请从实测报告重新打开。')
    }
    if (!isAudience && entryPoint === 'story') startCanvas({ ...roundtable('talk'), openDesk: true })
    if (!isAudience && entryPoint === 'roundtable') startCanvas({ ...roundtable(), openDesk: true })
    if (!isAudience && entryPoint === 'emphasis') studio.enter(emphasisExample())
    if (!isAudience && entryPoint === 'visuals') studio.enter(visualExample())
    if (!isAudience && ['voice', 'wetland', 'press', 'album'].includes(entryPoint)) startVoiceDemo(entryPoint)
    if (!isAudience && entryPoint === 'rhythm') studio.enter(conversationRehearsal())
    if (!isAudience && ['engine', 'explore'].includes(entryPoint)) {
      const practice = import.meta.env.DEV && new URLSearchParams(location.search).has('repair')
      studio.enter(entryPoint === 'explore' ? explorationRehearsal() : engineRehearsal(practice ? 9 : 2))
      if (
        document.documentElement.dataset.field === 'trial' ||
        ['on', 'preview'].includes(new URLSearchParams(location.search).get('engine'))
      ) {
        setInfinite(true)
        setCanvasView(practice || entryPoint === 'explore' ? null : { fit: true })
      }
    }
    if (!isAudience && entryPoint === 'topics') studio.enter(topicRehearsal())
  }, [])
  const layout = boardLayout(size.w, size.h)
  const portrait = layout === 'portrait'
  const balanced = layout === 'balanced'
  const index = phaseAt(transcript, time)
  const line = transcript[index]
  const ended = time >= duration - 0.02 && !playing
  const replay = !preview && !ended
  const nodes = useMemo(() => {
    const items = live ? liveMap(displayMap, positions, layout) : createMap(doc.positions, doc.extras)
    if (displayMap?.overview) return items
    return portrait ? portraitMap(items) : balanced ? balancedMap(items) : items
  }, [doc, displayMap, positions, portrait, balanced])
  const sceneList = scenes.filter((id) => nodes.some((n) => n.id === id))
  const topicKey = (id) => {
    const key = nodes.find((n) => n.id === id)?.label || titles[id]
    const slot = displayMap?.outline.findIndex((b) => b.label === key)
    return slot >= 0 ? safeLive.outline[slot].label : key
  }
  const labelOf = (id) => nodes.find((n) => n.id === id)?.headline || topicKey(id)
  const group = parentOf(nodes, focus)
  useEffect(() => {
    if (live && !nodes.some((n) => n.id === focus)) setFocus('root')
  }, [nodes, focus, live])
  const shown = useMemo(() => {
    if (live || preview || ended || !follow || manual) return new Set(nodes.map((n) => n.id))
    const ids = new Set(transcript.slice(0, index + 1).map((t) => t.node))
    for (const n of nodes) if (n.user && ids.has(n.group)) ids.add(n.id)
    return ids
  }, [index, preview, ended, follow, !!manual, nodes, live])
  const isNarrow = size.w < 790
  const selected = nodes.find((n) => n.id === focus)
  const closeup = !!selected && focus !== group && !manual
  const sub = !live && !stage && !isAudience && replay && !closeup
  const showRail =
    isDesktop && !stage && !isNarrow && size.h >= 540 && sceneList.length > 1 && !closeup && !selection
  const top = showRail ? 60 : !stage && (manual || focus !== 'root') ? 48 : 0
  const bottom = stage
    ? isAudience
      ? 0
      : isNarrow
        ? 52
        : 24
    : (isNarrow ? 130 : 92) + (sub ? (isNarrow ? 94 : 71) : 0)
  const space = {
    x: size.w / 2,
    y: (size.h + top - bottom) / 2,
    w: size.w,
    h: Math.max(80, size.h - top - bottom),
  }
  // Fit the first topic closely. Stabilize the frame once both columns are occupied.
  const frameNodes = useMemo(
    () =>
      live &&
      !displayMap?.overview &&
      nodes.filter((n) => n.kind === 'branch').length > 1 &&
      !portrait &&
      !balanced
        ? [...nodes, { x: -633, y: -236, w: 0, h: 0 }, { x: 633, y: 236, w: 0, h: 0 }]
        : nodes,
    [nodes, portrait, balanced, live, displayMap],
  )
  const fit = getCamera(frameNodes, 'root', space)
  const story = !live && replay && follow && !manual
  useArtMist(viewport, visuals.theme, visuals.motion, {
    topic:
      stage && !story && !manual && !instant && !displayQuote && !canvasGraph && !closeup && focus !== 'root'
        ? focus
        : undefined,
  })
  const intro = (story && index === 0) || (live && nodes.length === 1)
  const targetCam = getCamera(frameNodes, focus, space, { story, intro })
  const localCam = manual || targetCam
  const cam =
    isAudience && remote
      ? {
          s: remote.k * fit.s,
          x: space.x - remote.x * remote.k * fit.s,
          y: space.y - remote.y * remote.k * fit.s,
        }
      : localCam
  camRef.current = cam
  const zoom = Math.round((cam.s / fit.s) * 100)

  const go = useCallback((id, manualChoice = true) => {
    setInstant(false)
    setManual(null)
    setFocus(id)
    if (manualChoice) setFollow(false)
    setSelection(null)
    setMenu('')
  }, [])
  function toggleInfinite() {
    backToMap()
    go('root', false)
    setCanvasView(
      !infinite && live?.outline?.length > 1 && studio.mode !== 'on' && studio.mode !== 'preview'
        ? { fit: true }
        : null,
    )
    setInfinite(!infinite)
  }
  const all = () => (canvasGraph ? canvasRef.current?.fit() : go('root'))
  function seek(to, play = false) {
    const a = audio.current
    if (!a) return
    const t = clamp(to, 0, duration)
    a.currentTime = t
    setPreview(false)
    setTime(t)
    setSelection(null)
    if (t >= duration) {
      a.pause()
      setPlaying(false)
      go('root', false)
      return
    }
    if (follow || play || !playing) {
      const id = transcript[phaseAt(transcript, t)].node
      go(parentOf(nodes, id), false)
      setFollow(true)
    }
    if (play) a.play().catch(() => say('请点击播放按钮启用声音'))
  }
  function togglePlayback() {
    if (demoVoice) return narration.current?.toggle()
    if (canvasGraph) return tour?.toggle()
    if (live) return
    if (playing) {
      audio.current.pause()
      return
    }
    if (ended || preview) {
      if (!follow && !ended) {
        setPreview(false)
        setTime(0)
        audio.current.currentTime = 0
        audio.current.play().catch(() => say('请点击播放按钮重试'))
        return
      }
      seek(0, true)
      return
    }
    audio.current.play().catch(() => say('请点击播放按钮重试'))
  }
  function resetPlayback() {
    audio.current?.pause()
    if (audio.current) audio.current.currentTime = 0
    setPlaying(false)
    setPreview(true)
    setTime(0)
    setFollow(true)
    go('root', false)
  }
  function turnAuto() {
    const next = !follow
    setFollow(next)
    if (next) go(replay ? parentOf(nodes, line.node) : 'root', false)
  }
  const savedReport = live ? live.aiReport : demoReport
  const activeMinutes = useRef(null)
  const allowedMinutes = useMemo(() => modal === 'minutes' && !isAudience &&
    currentReport(minutesSource, reportSource(live, transcript)), [minutesSource, live, transcript, modal, isAudience])
  activeMinutes.current = !archive.paused && !archive.checking && allowedMinutes ? minutesSource : null
  useEffect(() => {
    if (minutesSource && modal !== 'minutes' && !(modal === 'ai' && aiHome)) setMinutesSource(null)
  }, [modal, aiHome, minutesSource])
  function closeModal() {
    if (modal === 'director') setBookmark(null)
    if (modal === 'director' && !audienceConnected && !blackout) hold(null)
    setModal(modal === 'ai' && aiHome ? 'minutes' : '')
  }
  function openModal(type) {
    if (archive.blocked() && ['minutes', 'remote', 'director', 'interview'].includes(type))
      return say('请先在画布库核对原件')
    if (type === 'ai') {
      setAiTab('routes')
      setAiHome(null)
      setInitialVendor('deepseek')
    }
    if (type === 'director' && audienceConnected) hold(held || frame)
    if (type === 'minutes') setMinutesSource(reportSource(live, transcript))
    if (type !== 'remote') audio.current?.pause()
    setMenu('')
    setModal(type)
  }
  function saveView(value, g, img) {
    if (modal === 'rename') {
      change({ ...doc, name: value })
    } else if (modal === 'reset') {
      resetPlayback()
      change(fresh)
      say('已恢复示例画布')
    } else if (modal === 'add' || modal === 'shelf') {
      const side = ['idea', 'limits'].includes(g) ? -1 : 1
      const upper = ['idea', 'time'].includes(g)
      const siblings = nodes.filter((n) => n.group === g && n.id !== g)
      const h = img ? 136 : value.length > 10 ? 76 : 52
      const y = upper
        ? Math.min(...siblings.map((i) => i.y - i.h / 2)) - 26 - h / 2
        : Math.max(...siblings.map((i) => i.y + i.h / 2)) + 26 + h / 2
      const n = {
        id: 'u-' + Date.now(),
        x: side * 505,
        y,
        group: g,
        w: img ? 214 : 212,
        h,
        label: value,
        kind: img ? 'photo' : 'text',
        image: img,
        user: true,
      }
      change({ ...doc, extras: [...doc.extras, n] })
      go(g)
      say('已添加到「' + titles[g] + '」')
    }
    setModal('')
  }
  function removeNote() {
    const { id } = selection
    change({ ...doc, extras: doc.extras.filter((n) => n.id !== id) })
    go(group)
  }
  function download() {
    if (archive.blocked()) return say('原件待核对，已暂停导出')
    const text = live ? liveMarkdown(live) : exportMarkdown(doc.name, nodes, transcript)
    const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = (live ? reportSource(live).title : doc.name) + '.md'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
    setMenu('')
    say(missingImageCredit(live) ? '已导出纪要。有图片的来源或许可无法核对，已略过该图及其署名。' : '已导出 Markdown 纪要')
  }
  async function poster() {
    if (archive.blocked()) return say('原件待核对，已暂停导出')
    setMenu('')
    say('正在绘制全景图…')
    const omitted = missingImageCredit(live) ? '。有图片的来源或许可无法核对，已隐藏该图。请在配图中重新选择。' : ''
    const revision = posterRevision.current
    const signal = canvasRef.current?.exportSignal
    try {
      if (canvasGraph) {
        if (section) await saveSessionPoster(studio.sessionGraph, canvasRef.current, visuals)
        else await saveInfinitePoster(canvasGraph, canvasRef.current)
        say('已导出完整画布' + omitted)
        return
      }
      const raw = live ? liveMap(displayMap, positions) : createMap(doc.positions, doc.extras)
      const saved = await savePoster(raw, live ? displayMap.title + '-' + (live.page + 1) : doc.name,
        visuals, () => !live || (!archive.blocked() && revision === posterRevision.current && !revoked(permission, rights.current)))
      if (!saved) return say('导出时原文或公开范围已变更，未保存图片')
      say('已导出当前页全景图' + omitted)
    } catch {
      if (permission?.id !== rights.current?.id) return
      if (revision !== posterRevision.current || revoked(permission, rights.current)) {
        // A revocation can black out the audience during rendering. Keep
        // that warning visible before offering to retry another export.
        if (audienceConnected && (held || quote || !infinite)) return
        return say('原文或公开范围已更改，未保存旧画面')
      }
      if (canvasGraph && signal?.aborted) return say('画布已更新，请重新导出当前内容')
      say('图片导出失败，请检查配图并重试')
    }
  }
  function moveStep(delta) {
    if (demoVoice) return narration.current?.step(delta)
    if (canvasGraph) return tour?.step(delta)
    const now = sceneList.indexOf(group)
    if (
      live &&
      studio.pages > 1 &&
      ((now + delta >= sceneList.length && live.page < studio.pages - 1) ||
        (now + delta < 0 && live.page > 0))
    ) {
      studio.flip(delta)
      return
    }
    go(sceneList[(now + delta + sceneList.length) % sceneList.length])
  }
  function clickNode(node, event) {
    if (blockClick.current && event.detail) return
    if (isAudience) {
      full()
      return
    }
    if (displayMap?.overview && Number.isInteger(node.topicIndex)) {
      studio.showTopic(node.topicIndex)
      go(branches[node.topicIndex % 4])
      return
    }
    if (focus === node.id && !manual) {
      go(node.id === node.group ? 'root' : node.group)
      return
    }
    const target = node.id
    go(target)
    if (node.user) setSelection(node)
  }
  function toggleStage() {
    if (!stage && archive.blocked()) return say('请先在画布库核对原件')
    setMenu('')
    toggleSide(false)
    setInstant(false)
    setManual(null)
    if (stage) {
      closeFull()
      setStage(false)
    } else {
      setStage(true)
      setExpanded(true)
      full()
    }
  }
  function sendAudience(data) {
    if ((archive.blocked() || studio.correctingArchive() || screenGate.blocked()) && data.type !== 'pulse') {
      if (data.type !== 'show') return
      data = { type: 'show', data: { blackout: true } }
    }
    // The optional probe is independent of content and the session. Neither
    // transcript identifiers nor the shadow journal cross the window boundary.
    const probe =
      data.type === 'show' && data.data?.infinite && !data.data.infinite.atlas &&
      frameProbes.current.get(data.data.infinite.graph)
    if (probe) data = { ...data, probe }
    data = wire.issue(data)
    if (!data) return
    curtain.stamp(data)
    screenGate.stamp(data)
    relay?.postMessage(data)
    if (!relay) directPort.current?.postMessage(data)
  }
  function openAudience() {
    if (archive.blocked()) return say('请先在画布库核对原件')
    const url = new URL(location.href)
    url.hash = channelId
    const win = window.open(url.href, 'forma-' + channelId, 'popup,width=1280,height=760')
    setMenu('')
    if (!win) {
      say('请允许弹出窗口，或使用全屏演示')
      return
    }
    // Direct entry from a scene bypasses openModal. Snapshot the exact frame
    // before the first handshake so a late transcript cannot replace it.
    if (modal === 'director' && !audienceConnected && !blackout) hold(held || frame)
    audienceWindow.current = win
    setAudienceConnected(true)
    say('投影窗口已打开，双击投影画面可全屏')
  }

  useLayoutEffect(() => {
    const el = viewport.current
    if (!el) return
    const update = () => measure({ w: el.clientWidth, h: el.clientHeight })
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [home])
  useEffect(() => {
    if (isAudience) {
      document.title = '织语 · 投影'
      return
    }
    if (home) {
      document.title = '织语 · VoxWeave'
      return
    }
    if (live) {
      document.title = (displayMap?.title || '现场记录') + ' · ' + brand
      return
    }
    try {
      localStorage.setItem(DOC, JSON.stringify(doc))
      setSaved(true)
    } catch {
      setSaved(false)
      say('本机可用空间不足，新增内容仅保存在当前窗口')
    }
    document.title = doc.name + ' · ' + brand
  }, [doc, live, displayMap?.title, say, home])
  useEffect(() => {
    const close = () => {
      if (!document.fullscreenElement && !isAudience) {
        setStage(false)
        setMenu('')
        toggleSide(false)
      }
    }
    const dismiss = (e) => {
      if (!e.target.closest('.menu-wrap')) setMenu('')
    }
    document.addEventListener('fullscreenchange', close)
    document.addEventListener('pointerdown', dismiss)
    return () => {
      document.removeEventListener('fullscreenchange', close)
      document.removeEventListener('pointerdown', dismiss)
    }
  }, [])
  useEffect(() => {
    if (isAudience) return
    if (playing && follow && !manual) go(parentOf(nodes, line.node), false)
  }, [index, playing, follow, !!manual, go])
  useEffect(() => {
    if (isAudience) return
    const a = audio.current
    if (!a) return
    a.playbackRate = rate
    a.muted = muted
  }, [rate, muted, home])
  useEffect(() => {
    if (!playing || isAudience) return
    const update = () => setTime(Math.min(duration, audio.current.currentTime))
    const timer = setInterval(update, 100)
    return () => clearInterval(timer)
  }, [playing])
  // Only public frames reach the map room and snapshot. Opt-in ephemeral
  // captions have their own sequenced messages to the projection window.
  const room = useMapRoom({
    onUnconfirmed(message) {
      // The aborted writer can leave the old archive revision in place.
      // Never restore it automatically on the projection or a fresh phone.
      latest.current = checkingFrame.current
      sent.current = checkingFrame.current
      sentAtlas.current = null
      voice.clear('revoked')
      hold(null)
      setQuote(null)
      darken(true)
      say(message)
    },
    sessionId:
      !isAudience && !archive.paused && serverAvailable && location.protocol === 'http:' && infinite && studio.mode === 'on'
        ? live?.localArchiveId || live?.id
        : null,
    copy: !!live?.localArchiveId && live.localArchiveId !== live.id,
    shadow: studio.shadow,
  })
  // A storage fork keeps the same live take, but its audience must opt in
  // again. Only replace the ordinary save notice if there was a live link.
  const sharedCanvas = useRef(null)
  const archiveId = live?.localArchiveId || live?.id
  useLayoutEffect(() => {
    const prior = sharedCanvas.current
    if (prior && prior.take === live?.id && prior.id !== archiveId) {
      say('已另存副本。原扫码链接已结束，请重新开启「扫码浏览」。')
    }
    sharedCanvas.current = room.sharing && live?.id ? { take: live.id, id: archiveId } : null
  }, [live?.id, archiveId, room.sharing, say])
  // Capture callbacks outlive the render that started the microphone.
  // Get the current projector, room and full-screen state at the event.
  useLayoutEffect(() => {
    protectDisplay.current = () => screenGate.pause({
      present: stage,
      guard: (signal, mask, finish) => room.protect(signal, mask, finish),
      resend: () => sendAudience({ type: 'show', data: checkingFrame.current }),
      mask: ticket => {
        latest.current = sent.current = checkingFrame.current
        sentAtlas.current = null
        posterRevision.current++
        voice.clear('revoked')
        flushSync(() => {
          askToResume(null)
          setScreenCheck(ticket)
          setCaptionSession(null)
          setQuote(null)
          hold(null)
          setFieldArt(null)
          studio.hidePicture()
        })
        sendAudience({ type: 'show', data: checkingFrame.current })
      },
      changed: setScreenCheck,
    })
  })
  useLayoutEffect(() => () => {
    protectDisplay.current = null
    screenGate.reset()
  }, [screenGate])
  function approveDisplay() {
    if (archive.blocked() || studio.correctingArchive() || pendingRepair || stage) {
      askToResume(null)
      return say('请先回到讲者窗口核对原件与校对状态')
    }
    if (!screenGate.allow(resumeCheck)) return askToResume(null)
    setScreenCheck(null)
    askToResume(null)
    // Never restore the frozen scene, quote or caption that preceded the pause.
    hold(null)
    setQuote(null)
    if (manualBlack) say('原有黑屏已保留，可另行恢复投影')
  }
  const frame = displayQuote
    ? { quote: displayQuote, motion: visuals.motion, theme: visuals.theme }
    : canvasGraph
      ? {
          infinite: {
            graph: previewOnly ? legacyCanvas : canvasGraph,
            view: previewOnly ? null : screenView,
            captionSpace: captionsOn && !previewOnly,
            canvasMotion: visuals.canvasMotion,
          },
          visuals,
        }
      : {
          visuals,
          live: displayMap,
          doc: live ? fresh : doc,
          positions,
          focus,
          preview,
          index,
          follow,
          playing,
          ended,
          manual: manual
            ? { x: (space.x - cam.x) / cam.s, y: (space.y - cam.y) / cam.s, k: cam.s / fit.s }
            : null,
          instant,
        }
  latest.current =
    archive.paused || archive.interrupted || pendingRepair || blackout || permission?.failed || (invalid && (held || quote || !infinite))
      ? { blackout: true }
      : held || frame
  if (archive.checking || correctingArchive || screenGate.blocked()) latest.current = checkingFrame.current
  if ((room.qr || cameraHeld) && latest.current.infinite) {
    latest.current = {
      ...latest.current,
      infinite: { ...latest.current.infinite, ...(room.qr && { joinQR: room.qr }), ...(cameraHeld && { held: true }) },
    }
  }
  useLayoutEffect(() => {
    if (!archive.checking && !correctingArchive) return
    // Keep both edges. The actual archive check still needs a separate
    // stamped cover and a fresh receipt after our early local blackout.
    // Cancel a poster even if its async renderer outlasts the check.
    posterRevision.current++
    sent.current = checkingFrame.current
    sentAtlas.current = null
    sendAudience({ type: 'show', data: checkingFrame.current })
  }, [archive.checking, correctingArchive])
  useLayoutEffect(() => {
    if (!isAudience) room.publish(latest.current)
  })
  useEffect(() => {
    if (isAudience || !audienceConnected) return
    // Approval is scoped to this connected projector. Never store the index in
    // latest, which is also used by the phone room, frozen frames and reconnect.
    const activeAtlas = atlas.card && atlas.token.current === atlas.card && latest.current.infinite &&
      !held && !blackout && !invalid ? atlas.card : null
    const sameAtlas = sentAtlas.current === activeAtlas
    if (sameAtlas && sent.current === latest.current) return
    const old = sent.current
    sent.current = latest.current
    sentAtlas.current = activeAtlas
    if (
      !activeAtlas && studio.shadow.current &&
      !held &&
      frame.infinite &&
      latest.current.infinite?.graph === frame.infinite.graph
    ) {
      const probe = studio.shadow.current.publish(
        crypto.randomUUID(),
        frame.infinite.graph?.shortFocus ? studio.quickKey : null,
      )
      if (probe) frameProbes.current.set(frame.infinite.graph, probe)
    }
    // During a gesture only the centre and zoom need to cross windows.
    if (
      sameAtlas && old?.infinite &&
      old.infinite.held === latest.current.infinite?.held &&
      old.infinite.joinQR === latest.current.infinite?.joinQR &&
      old.infinite.captionSpace === latest.current.infinite?.captionSpace &&
      old.infinite.graph === latest.current.infinite?.graph &&
      old.visuals === latest.current.visuals
    ) {
      if (old.infinite.view !== latest.current.infinite.view)
        sendAudience({ type: 'canvas-view', data: latest.current.infinite.view })
      return
    }
    const next = activeAtlas
      ? { ...latest.current, infinite: { ...latest.current.infinite, atlas: activeAtlas } }
      : latest.current
    sendAudience({ type: 'show', data: next })
  }, [
    atlas.card,
    archive.paused,
    archive.checking,
    correctingArchive,
    audienceConnected,
    room.qr,
    blackout,
    hidden,
    displayQuote,
    canvasGraph,
    canvasView,
    captionsOn,
    previewOnly,
    held,
    cameraHeld,
    visuals,
    doc,
    live,
    positions,
    preview,
    playing,
    follow,
    focus,
    index,
    ended,
    manual,
    size.w,
    size.h,
    instant,
  ])
  useEffect(() => {
    let sleeping = false
    let projectionLost = false
    const showFrame = projectionReturn(
      isAudience && performance.getEntriesByType?.('navigation')?.[0]?.type === 'reload',
    )
    function disconnected() {
      sentAtlas.current = null
      atlas.reset.current?.()
      voice.connect(false)
      setAudienceConnected(false)
      directPort.current?.close()
      directPort.current = null
      sent.current = null
      if (!projectionLost) say('投影已断开，讲者画布已保留。可重新打开投影。')
      projectionLost = true
    }
    function clearProjectedBoard() {
      change(fresh)
      reposition(fresh.positions)
      setFocus('root')
      setSelection(null)
      setProjected(null)
      setRemote(null)
      setPreview(true)
      setPlaying(false)
    }
    function clearScreen() {
      voice.receive({ clear: true })
      darken(true)
      markReady(false)
      setPublishedCanvas(null)
      clearProjectedBoard()
      setQuote(null)
      pendingPaint.current = null
    }
    function handle(e) {
      if (sleeping) return
      if (
        e.target !== relay &&
        e.target !== direct?.port1 &&
        (e.source !== (isAudience ? window.opener : audienceWindow.current) || e.data?.id !== channelId)
      )
        return
      const { type, data } = e.data || {}
      if (isAudience && !receiver.accept(e.data)) return
      if (!isAudience && type === 'covered') {
        curtain.accept(e.data)
        screenGate.accept(e.data)
      }
      if (!isAudience && type === 'paintAck') studio.shadow.current?.painted(e.data.probe)
      if (type === 'hello' && !isAudience) {
        if ((!relay && !e.ports?.[0]) || !wire.connect(e.data.challenge)) return
        sentAtlas.current = null
        atlas.reset.current?.()
        voice.connect(true)
        if (!relay) {
          directPort.current?.close()
          directPort.current = e.ports[0]
        }
        setAudienceConnected(true)
        if (projectionLost) say('投影已重新连接')
        projectionLost = false
        // The old window may have been frozen when a different speaker
        // withdrew content. Do not send its snapshot on a new challenge.
        const checked = archive.reconnect()
        if (checked) {
          sendAudience({ type: 'show', data: { blackout: true } })
          checked.then(allowed => {
            if (!allowed) return
            sendAudience({ type: 'show', data: latest.current })
            narration.current?.attachProjection?.()
          })
        } else {
          sendAudience({ type: 'show', data: latest.current })
          narration.current?.attachProjection?.()
        }
      }
      if (type === 'gone' && !isAudience && wire.disconnect(e.data.challenge)) disconnected()
      if (type === 'caption' && isAudience) voice.receive(data)
      if (type === 'canvas-view' && isAudience) {
        // A discrete takeover must reach the stage before another show can
        // replace it. Keep ordinary pan/zoom samples on the batched path.
        const apply = () => setPublishedCanvas((old) => old && { ...old, view: data })
        if (data == null || data.fit || canvasRef.current?.current?.mode?.fit) flushSync(apply)
        else apply()
      }
      if (type === 'show' && isAudience) showFrame(viewport.current, data, () => flushSync(() => {
        if (data.blackout) return clearScreen()
        pendingPaint.current =
          data.infinite && !data.infinite.atlas && e.data.probe ? { graph: data.infinite.graph, probe: e.data.probe } : null
        if (!data.infinite) voice.receive({ clear: true })
        darken(false)
        if (data.quote || data.infinite) clearProjectedBoard()
        setQuote(data.quote || null)
        setPublishedCanvas(data.infinite || null)
        markReady(true)
        if (data.quote) {
          if (typeof data.motion === 'boolean')
            applyVisuals((old) => ({ ...old, theme: data.theme ?? old.theme, motion: data.motion }))
          return
        }
        if (data.visuals) applyVisuals(data.visuals)
        if (data.infinite) return
        change(data.doc)
        setProjected(data.live)
        reposition(data.positions)
        setFocus(data.focus)
        setPreview(data.preview)
        setPlaying(data.playing)
        setFollow(data.follow)
        setTime(data.ended ? duration : transcript[data.index].at)
        setRemote(data.manual)
        setInstant(data.instant)
      }))
      if (isAudience && type === 'show') curtain.shown(e.data, (challenge, receipt) => {
        if (!sleeping && receiver.challenge === challenge) signal('covered', receipt)
      })
    }
    // file: windows may have opaque origins. Only exchange a port in the
    // handshake. Actual frames are sent to that port, including after reload.
    let direct = isAudience && !relay ? new MessageChannel() : null
    if (direct) direct.port1.onmessage = handle
    function signal(type, receipt) {
      const message = { type, challenge: receiver.challenge, ...receipt }
      if (relay) relay.postMessage(message)
      else
        window.opener?.postMessage({ ...message, id: channelId }, '*', type === 'hello' ? [direct.port2] : [])
    }
    function sleep() {
      if (sleeping) return
      sleeping = true
      // Clear synchronously before a page is frozen. A restored page may
      // paint before its first heartbeat, even when the lease is still valid.
      flushSync(clearScreen)
      direct?.port1.close()
      signal('gone')
    }
    function resume() {
      if (!sleeping) return
      receiver.renew(crypto.randomUUID())
      if (direct) {
        direct = new MessageChannel()
        direct.port1.onmessage = handle
      }
      sleeping = false
      signal('hello')
    }
    if (relay) relay.onmessage = handle
    window.addEventListener('message', handle)
    if (isAudience) {
      signal('hello')
      window.addEventListener('pagehide', sleep)
      window.addEventListener('pageshow', resume)
      document.addEventListener('freeze', sleep)
      document.addEventListener('resume', resume)
    }
    const ping = setInterval(() => {
      if (!isAudience) {
        if (audienceWindow.current?.closed) {
          audienceWindow.current = null
          wire.endSession()
          disconnected()
        } else if (audienceWindow.current) sendAudience({ type: 'pulse' })
      } else if (!sleeping && receiver.expired()) {
        sleep()
        resume()
      }
    }, 1200)
    return () => {
      clearInterval(ping)
      direct?.port1.close()
      directPort.current?.close()
      window.removeEventListener('message', handle)
      window.removeEventListener('pagehide', sleep)
      window.removeEventListener('pageshow', resume)
      document.removeEventListener('freeze', sleep)
      document.removeEventListener('resume', resume)
    }
  }, [])
  // A frame acknowledgement is a rendering proxy, not proof that a specific
  // point was legible. Do not acknowledge a superseded or hidden frame.
  useEffect(() => {
    const pending = pendingPaint.current
    if (!isAudience || !pending || pending.graph !== canvasGraph || blackout) return
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => {
        if (pendingPaint.current !== pending || document.hidden) return
        const ack = { type: 'paintAck', probe: pending.probe }
        if (relay) relay.postMessage(ack)
        else window.opener?.postMessage({ ...ack, id: channelId }, '*')
        pendingPaint.current = null
      })
    })
    return () => cancelAnimationFrame(raf)
  }, [canvasGraph, blackout])
  function takeover(next, immediate = true) {
    setFollow(false)
    setInstant(immediate)
    setManual(next)
    setSelection(null)
    setFocus('root')
  }
  function zoomTo(factor) {
    if (canvasGraph) return canvasRef.current?.zoom(factor)
    takeover(zoomAt(cam, space, cam.s * factor), false)
  }
  useEffect(() => {
    const el = viewport.current
    if (!el || isAudience || canvasGraph) return
    function wheel(e) {
      if (e.target.closest('.player,.stage-controls,.iv-art')) return
      e.preventDefault()
      const r = el.getBoundingClientRect(),
        c = camRef.current
      const delta = e.deltaY * (e.deltaMode === 1 ? 20 : 1)
      const p = { x: e.clientX - r.left, y: e.clientY - r.top }
      const scale = c.s * Math.exp(-clamp(delta, -120, 120) * (e.ctrlKey ? 0.009 : 0.002))
      camRef.current = zoomAt(c, p, scale)
      takeover(camRef.current)
      clearTimeout(wheelTimeout.current)
      wheelTimeout.current = setTimeout(() => setInstant(false), 160)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [home, !!canvasGraph])
  function down(e) {
    if (
      isAudience ||
      canvasGraph ||
      displayQuote ||
      e.button !== 0 ||
      e.target.closest(
        'button:not(.node),.dock,.popover,.caption,.focus-indicator,.stage-controls,.mini-back',
      )
    )
      return
    const rec = gestures.current
    const point = { x: e.clientX, y: e.clientY }
    rec.pointers.set(e.pointerId, point)
    rec.start = point
    rec.initial = cam
    rec.moved = false
    rec.hit = !stage && !portrait && !balanced && e.target.closest('.node')?.dataset.id
    rec.elem = nodes.find((n) => n.id === rec.hit)
    blockClick.current = false
    if (rec.pointers.size === 2) {
      const [a, b] = [...rec.pointers.values()]
      const rect = viewport.current.getBoundingClientRect()
      rec.pinch = {
        d: Math.hypot(a.x - b.x, a.y - b.y),
        x: (a.x + b.x) / 2 - rect.left,
        y: (a.y + b.y) / 2 - rect.top,
      }
      rec.hit = null
    }
  }
  function move(e) {
    if (canvasGraph) return
    const rec = gestures.current
    if (!rec.start || !rec.pointers.has(e.pointerId)) return
    rec.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const dx = e.clientX - rec.start.x,
      dy = e.clientY - rec.start.y,
      c = rec.initial
    if (!rec.moved && Math.hypot(dx, dy) < 5) return
    if (!rec.moved) {
      rec.moved = true
      blockClick.current = true
      viewport.current.setPointerCapture(e.pointerId)
    }
    if (rec.pinch && rec.pointers.size === 2) {
      const [a, b] = [...rec.pointers.values()]
      takeover(zoomAt(c, rec.pinch, (c.s * Math.hypot(a.x - b.x, a.y - b.y)) / Math.max(rec.pinch.d, 1)))
    } else if (rec.hit && rec.hit !== 'root' && rec.elem) {
      const m = rec.elem
      if (!manual) takeover(c)
      const target = { x: Math.round(m.x + dx / c.s), y: Math.round(m.y + dy / c.s) }
      if (live) reposition((old) => ({ ...old, [m.id]: target }))
      else change((d) => ({ ...d, positions: { ...d.positions, [m.id]: target } }))
    } else takeover({ ...c, x: c.x + dx, y: c.y + dy })
  }
  function up(e) {
    const rec = gestures.current
    if (!rec.pointers.has(e.pointerId)) return
    rec.pointers.delete(e.pointerId)
    if (rec.pinch) {
      rec.pointers.clear()
      rec.pinch = null
    }
    if (!rec.pointers.size) {
      rec.start = null
      setInstant(false)
    }
  }
  // An Escape hint describes the specific overview left on screen. The
  // normal toast timeout can outlive a successful return or even a session.
  const canHintOverview = section && !suspended && !invalid && !cameraHeld &&
    !canvasGraph?.closing && !atlas.mode && !archive.reason
  const showBackHint = message => say({
    kind: 'overview-back', message, session: live?.id, page: section.index, anchor: sectionAnchor,
    view: canvasRef.current?.current.mode,
  })
  const expiredHint = toast?.kind === 'overview-back' &&
    (!canHintOverview || toast.session !== live?.id || toast.page !== sectionIndex ||
      toast.anchor !== sectionAnchor || !screenView?.fit || toast.view !== screenView)
  useLayoutEffect(() => {
    if (expiredHint) notify(old => old === toast ? '' : old)
  }, [expiredHint, toast])
  // Pair the keyboard scope with the mounted camera and overlay state.
  useLayoutEffect(() => {
    function keys(e) {
      if (e.defaultPrevented || document.querySelector('dialog[open]')) return
      if (isAudience) {
        if (e.key.toLowerCase() === 'f') document.fullscreenElement ? closeFull() : full()
        return
      }
      if (e.isComposing || e.keyCode === 229) return
      if (
        e.key.toLowerCase() === 'b' &&
        (audienceConnected || blackout) &&
        !modal &&
        !menu &&
        !studio.picture &&
        !editingText(e) &&
        !e.repeat &&
        !e.altKey &&
        !e.metaKey &&
        !e.ctrlKey
      ) {
        e.preventDefault()
        toggleBlackout()
        return
      }
      if (studio.picture) {
        if (e.key === 'Escape') studio.hidePicture()
        return
      }
      const overview = () => {
        // Like G and section jumps, finish the presenter's menu command.
        // A later Esc can then return from the map in one step.
        if (canvasGraph && menu === 'presenter') setMenu('')
        all()
      }
      if (atlas.enabled && (!menu || menu === 'presenter') && !editingText(e) &&
        !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !e.repeat) {
        const shortcut = e.key.toLowerCase()
        const action = shortcut === 'o' ? () => atlas.open('directory')
          : atlas.locked ? null
          : shortcut === 'r' ? () => atlas.open('evidence')
          : shortcut === '[' ? () => visitSection(sectionIndex - 1)
          : shortcut === ']' ? () => visitSection(sectionIndex + 1)
          : atlas.card && shortcut === 'escape' ? atlas.close
          : atlas.card && shortcut === 'g' ? followSpeech
          : atlas.card && shortcut === '0' ? () => { atlas.close(); overview() }
          : null
        if (action) {
          e.preventDefault()
          action()
          return
        }
      }
      if (!modal && !editingText(e) && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        openModal('ai')
        return
      }
      if (e.key === 'Escape') {
        if (modal) {
          closeModal()
          return
        }
        if (menu) {
          setMenu('')
          return
        }
        if (sidebar) {
          toggleSide(false)
          return
        }
        if (canvasGraph && !displayQuote && backInField(e, canvasRef.current, {
          leaveStage: stage || focus !== 'root' || !!manual,
          hint: canHintOverview && !toast ? showBackHint : undefined,
        })) return
        if (stage) {
          toggleStage()
          return
        }
        if (displayQuote) {
          backToMap()
          return
        }
        if (focus !== 'root' || manual) all()
        return
      }
      if (displayQuote && !['f', 't'].includes(e.key.toLowerCase())) return
      if (home || modal || editingText(e) || e.metaKey || e.ctrlKey || e.altKey) return
      const key = e.key.toLowerCase()
      if (canvasGraph && key === '0' && (e.repeat || e.shiftKey || (menu && menu !== 'presenter'))) return
      if (key === 'm' && screenView?.fit && canvasGraph?.engineVersion === 2 && !canvasGraph.closing &&
        !atlas.card && !e.shiftKey && !e.repeat && !displayQuote && (!menu || menu === 'presenter')) {
        e.preventDefault()
        canvasRef.current?.switchOverview()
        return
      }
      if (key === 'g' && canvasGraph && (!menu || menu === 'presenter')) {
        // fit/back mutate the mounted camera before React echoes its view.
        // Only use that local signal on the same unobscured section.
        const camera = canvasRef.current?.current
        const pending = !suspended && !invalid && !pendingRepair && !cameraHeld && !atlas.mode &&
          !archive.reason && !canvasGraph.closing && camera?.world?.sessionSection === canvasGraph.sessionSection &&
          camera?.mode
        if (followShortcut(e, canvasView || reviewingSection || pending)) {
          e.preventDefault()
          followSpeech()
          return
        }
      }
      if (canvasGraph && key === 's') {
        e.preventDefault()
        tour?.pause()
        canvasRef.current?.select()
        return
      }
      if (stage && !canvasGraph && !displayQuote && /^[1-4]$/.test(key) && sceneList[Number(key)]) {
        e.preventDefault()
        go(sceneList[Number(key)])
        setExpanded(true)
        return
      }
      if (key === ' ' && e.target.closest('button') && e.target.matches(':focus-visible')) return
      const action = {
        ' ': togglePlayback,
        f: toggleStage,
        arrowleft: () => moveStep(-1),
        arrowright: () => moveStep(1),
        pagedown: () => moveStep(1),
        pageup: () => moveStep(-1),
        0: overview,
        '+': () => zoomTo(1.2),
        '=': () => zoomTo(1.2),
        '-': () => zoomTo(1 / 1.2),
        t: toggleTranscript,
        '?': () => {
          if (canvasGraph) say(fieldHelp)
          else if (!live) openModal('help')
        },
      }[key]
      if (action) {
        e.preventDefault()
        action()
        if (stage && !['f', 't'].includes(key)) setExpanded(true)
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })
  const handset = useRemote({
    nodes,
    focus,
    title: displayMap?.title || (live ? '现场记录' : doc.name),
    demo: !live || !!(demoVoice || tour),
    playing: demoVoice ? narrating : tour ? tour.playing : playing,
    command: ({ command, id }) => {
      if (displayQuote) {
        if (command === 'home') backToMap()
        return
      }
      if (command === 'home') all()
      if (command === 'next') moveStep(1)
      if (command === 'previous') moveStep(-1)
      if (command === 'play') togglePlayback()
      if (!canvasGraph && command === 'focus' && nodes.some((n) => n.id === id)) go(id)
    },
  })
  const selectedLine =
    focus === 'root' || focus === group ? line : transcript.find((l) => l.node === focus) || line
  const cueVisible =
    !live &&
    !stage &&
    ((replay && playing) ||
      (focus !== 'root' && focus !== group && !manual && !selection) ||
      (replay && !manual && follow))
  const cue = playing || focus === 'root' || focus === group ? line : selectedLine
  const choose = (key) => setMenu(menu === key ? '' : key)
  function materials() {
    if (!live) return openModal('shelf')
    setMenu('')
    const id = screenView ? bookmarkTarget(screenView, canvasRef.current?.current) : canvasGraph?.activeId
    const point = !reviewingSection && !previewOnly && !invalid && !held && !blackout &&
      !permission?.failed && visiblePoint(canvasGraph,id)
    studio.showPicture(group === 'root' ? '' : topicKey(group),point)
  }
  async function returnHome() {
    if (live && !(await studio.exit())) return
    sectionViews.current.clear()
    // A completed exit can unmount the pressed node before pointerup.
    // Drop its cached artwork and the last published directory card.
    gestures.current = { pointers: new Map() }
    blockClick.current = false
    sentAtlas.current = null
    voice.connect(false)
    if (audienceWindow.current) sendAudience({ type: 'show', data: { blackout: true } })
    wire.endSession()
    screenGate.reset()
    askToResume(null)
    setScreenCheck(null)
    setCaptionSession(null)
    studio.clearDesk()
    setInfinite(false)
    setCanvasView(null)
    setMenu('')
    setModal('')
    handset.stop()
    toggleSide(false)
    resetPlayback()
    reposition({})
    setAudienceConnected(false)
    setQuote(null)
    hold(null)
    darken(false)
    sent.current = null
    directPort.current?.close()
    directPort.current = null
    audienceWindow.current?.close()
    audienceWindow.current = null
    applyVisuals((current) => ({ ...current, theme: preferredTheme.current }))
    releasePicturePlates()
    setHome(true)
  }
  function startVoiceDemo(kind) {
    const id = crypto.randomUUID()
    localExample.current = lectureExamples.has(kind) ? id : null
    startCanvas({ ...voiceRehearsal(kind).build(0), id, startExploring: true })
    toggleSide(false)
    setCaptionSession(null)
  }
  function startCanvas(data) {
    previousSession.current = null
    fieldPosition.current = null
    sectionViews.current.clear()
    resetPlayback()
    if (data && (activePresentation(data.desk) || (data.id && data.engineV2)))
      data = { ...data, startExploring: true }
    setInfinite(data?.startExploring === true)
    setCanvasView(null)
    setModal('')
    handset.stop()
    reposition(data?.positions || {})
    if (data?.theme) applyVisuals((current) => ({ ...current, theme: data.theme }))
    setHome(false)
    if (data) {
      const { openDesk, ...session } = data
      studio.enter(session)
      if (
        openDesk ||
        (session.sceneMode && session.sceneMode !== 'auto' && session.speech === 'local' && !session.id)
      )
        setModal('director')
    }
  }
  function runCommand(command, provider) {
    if (isAudience || modal || studio.picture) return
    setMenu('')
    if (home && command === 'review-key' && accountProviders.includes(provider)) {
      openModal('ai')
      setInitialVendor(provider)
      setAiTab('keys')
      return
    }
    if (home && command === 'session') {
      openModal('ai')
      setAiTab('session')
      return
    }
    if (home && !['ai', 'usage', 'studio'].includes(command)) return say('请先打开或新建一张画布')
    if (command === 'studio' && !stage) {
      if (!home) returnHome()
      else openModal('studio')
      return
    }
    if (command === 'present') return toggleStage()
    if (command.startsWith('scene-')) {
      if (canvasGraph) {
        if (command === 'scene-0') return all()
        const branch = canvasGraph.branches[Number(command.slice(6)) - 1]
        if (branch) canvasRef.current?.tourTo(branch.id)
        return
      }
      const id = sceneList[Number(command.slice(6))]
      if (id) go(id)
      return
    }
    if (command === 'record') return toggleTranscript()
    if (command === 'help' && canvasGraph) return say(fieldHelp)
    if (stage && !['ai', 'usage', 'minutes'].includes(command)) return say('请先退出全屏演示')

    if (command === 'help' && live) return say('按方向键切换话题，按 F 全屏演示，按 T 查看记录')
    if (command === 'audience') return openAudience()
    if (command === 'materials') return materials()
    if (command === 'png') return poster()
    if (command === 'md') return download()
    if (command === 'usage') {
      openModal('ai')
      setAiTab('budget')
      return
    }
    if (['ai', 'minutes', 'studio', 'help', 'remote'].includes(command)) openModal(command)
  }
  useEffect(() => {
    if (isDesktop && !isAudience) return window.zhiyu.onCommand(runCommand)
  })
  const settings = !isAudience &&
    modal === 'ai' && {
      activeSession: live,
      initial: aiHome || initialVendor,
      initialTab: aiHome ? 'keys' : aiTab,
      close: closeModal,
    }
  const cameraTools = canvasGraph && {
    graph: canvasGraph,
    apiRef: canvasRef,
    view: canvasView,
    sectionManual: reviewingSection,
    onFollow: followSpeech,
    sections: section && !displayQuote && (
      <SessionSections
        access={atlas.enabled ? atlas : undefined}
        blocked={!!(invalid || permission?.failed || modal || atlas.locked)}
        section={{
          ...section,
          go: visitSection,
          previous: () => visitSection(sectionIndex - 1),
          next: () => visitSection(sectionIndex + 1),
          follow: followSpeech,
        }}
      />
    ),
    captions: captionSwitch,
    share: room.trigger,
  }
  const handleFocus = focus !== 'root' || manual
  const showProjectionBar = !stage && !archive.reason && (audienceConnected || displayQuote || blackout)
  const liveCaption = captionsOn && !suspended
  const besideProjection = liveCaption && showProjectionBar && !home && !restoring
  const appTokens = styleTokens(visuals.theme)
  const notice = toast && !expiredHint && !isAudience && (
    <div className={'toast' + (liveCaption ? ' toast-live' : '')} role="status">
      {toast.kind === 'overview-back' ? toast.message : toast}
    </div>
  )
  return (
    <div
      {...appTokens}
      style={stage && archive.checking ? { ...appTokens.style, opacity: 0, pointerEvents: 'none' } : appTokens.style}
      onClick={releasePointerFocus}
      className={
        'app is-' +
        visuals.theme +
        (visuals.motion ? '' : ' motion-off') +
        (stage ? ' presenting' : '') +
        (isDesktop ? ' mac-studio' : '') +
        (isAudience ? ' audience' : '')
      }
    >
      {restoring ? (
        <div role="status">正在恢复工作台…</div>
      ) : home ? (
        <Home
          enter={startCanvas}
          demo={() => startCanvas()}
          voiceDemo={startVoiceDemo}
          settings={settings}
          visuals={visuals}
          setVisuals={setVisuals}
          open={runCommand}
          modal={modal}
          menu={menu}
          choose={choose}
        />
      ) : (
        <>
          {!isAudience && (
            <audio
              src={soundtrack}
              preload="auto"
              ref={audio}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => {
                setTime(duration)
                go('root', false)
                setPlaying(false)
              }}
            />
          )}
          {!stage && (
            <Header
              runCommand={runCommand}
              visualMenu={
                <VisualMenu
                  expanded={menu === 'looks'}
                  toggle={() => choose('looks')}
                  visuals={visuals}
                  setVisuals={setVisuals}
                  browse={materials}
                  showExample={
                    live
                      ? null
                      : () => {
                          resetPlayback()
                          handset.stop()
                          reposition({})
                          studio.enter(visualExample())
                        }
                  }
                />
              }
              name={live?.title || doc.name}
              saved={!live && saved}
              live={live}
              infinite={infinite}
              toggleInfinite={toggleInfinite}
              handset={handset}
              capturing={studio.state}
              spoken={studio.spoken}
              startLive={returnHome}
              exitLive={returnHome}
              menu={menu}
              choose={choose}
              present={toggleStage}
              open={openModal}
              reset={() => openModal('reset')}
              openAudience={openAudience}
              poster={poster}
              sidebar={sidebar}
              changeSidebar={toggleTranscript}
              download={download}
            />
          )}
          {demoVoice && (
            <VoiceDemo
              key={live.id}
              channel={voice}
              live={live}
              advance={studio.previewTopics}
              controller={narration}
              onPlaying={setNarrating}
              onSeek={() => setReplayCut((n) => n + 1)}
              onDraft={studio.previewPartial}
              reading={sidebar}
              camera={canvasRef}
              stage={stage}
              paused={!!(modal || quote || studio.previewBlocked)}
              onBlocked={() => {
                if (!studio.previewBlocked) return
                studio.showRecords()
                say('请先完成编辑或清空草稿，再继续试讲')
              }}
            />
          )}
          {!stage && !quote && live?.repeatSample && live.showcase && (
            <RepetitionDemo step={live.records.length} show={(n) => studio.previewRows(sampleExcerpt(n))} />
          )}
          {!quote && !infinite && live?.rhythmDemo && live.showcase && (
            <ConversationDemo
              key={live.id}
              step={live.topicStep}
              stage={stage}
              guide={studio.guide}
              advance={studio.previewTopics}
            />
          )}
          {!stage && !quote && live?.topicStep != null && !live.rhythmDemo && !demoVoice && live.showcase && (
            <div
              className={'topic-rehearsal' + (live.engineDemo ? ' ve-demo' : '')}
              role="group"
              aria-label="议题演变试演"
            >
              <div>
                {(live.exploration ? explorationSteps : live.engineDemo ? engineSteps : rehearsalSteps).map(
                  (name, i) => (
                    <button
                      key={name}
                      aria-pressed={live.topicStep === i}
                      onClick={() => {
                        studio.previewTopics(
                          live.exploration
                            ? explorationRehearsal(i)
                            : live.engineDemo
                              ? engineRehearsal(i)
                              : topicRehearsal(i),
                        )
                        go('root')
                      }}
                    >
                      {name}
                    </button>
                  ),
                )}
              </div>
              {live.engineDemo && !sidebar && !infinite && studio.guide.button}
              <span aria-live="polite">
                {live.exploration || (live.engineDemo ? live.topicStep !== 2 : !!live.topicStep)
                  ? '“' +
                    (live.engineDemo && live.topicStep === 8
                      ? live.records
                          .slice(-3)
                          .map((r) => r.text)
                          .join(' ')
                      : live.records.at(-1).text) +
                    '”'
                  : '“今天先把夜市要筹备的八件事列出来。”'}
              </span>
            </div>
          )}
          {resumeCheck && resumeCheck === screenCheck && !stage && (
            <ModalLayer label="核对投影范围" close={() => askToResume(null)}>
              <section className="dialog">
                <h3>哪些话可以投影？</h3>
                <p>两次听写对禁投范围理解不同。请先核对前后发言，撤下不想公开的内容。原记录未改动。</p>
                <p>确认后，当前画布和后续更新可在投影和手机分享中显示。原有手动黑屏会保留。</p>
                <div className="cta">
                  <button className="secondary" data-initial-focus onClick={() => askToResume(null)}>继续暂停</button>
                  <button className="confirm" onClick={approveDisplay}>已核对，允许展示</button>
                </div>
              </section>
            </ModalLayer>
          )}
          {showProjectionBar && (
            <ProjectionBar
              notice={besideProjection && notice}
              screenCheck={screenCheck?.state}
              blackout={blackout}
              toggleBlackout={toggleBlackout}
              capturing={studio.state}
              stop={studio.toggle}
              connected={audienceConnected}
              held={held}
              quote={displayQuote}
              back={backToMap}
              freeze={() => hold(frame)}
              push={() => {
                hold(frame)
                say('已送出当前画面，投影仍锁定')
              }}
              resume={() => hold(null)}
            />
          )}
          <main>
            <section
              className={'viewport ' + layout + (instant ? ' manipulating' : '')}
              ref={viewport}
              aria-label="无限画布"
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
              onDoubleClick={(e) => {
                if (isAudience) {
                  full()
                  return
                }
                if (!canvasGraph && !e.target.closest('button, .dock, .caption')) all()
              }}
            >
              {stage && screenCheck && !isAudience ? (
                <div className="ca-paused" onPointerDown={e => e.stopPropagation()}>
                  <section>
                    <h2 role="alert">展示已暂停</h2>
                    <button onClick={toggleStage}>退出演示</button>
                  </section>
                </div>
              ) : archive.reason ? (
                <ArchiveNotice reason={archive.reason} retry={archive.retry}
                  stage={stage} leaveStage={toggleStage} studio={studio} home={returnHome} />
              ) : !isAudience && !archive.paused && (archive.interrupted || (stage && blackout && room.unconfirmed)) ? (
                <div className="ca-paused" onPointerDown={e => e.stopPropagation()}>
                  <section>
                    <h2 role="alert">展示已暂停</h2>
                    <p>{room.unconfirmed
                      ? '部分设备还没确认清空。手机分享已结束，请检查设备，再重试刚才的操作。'
                      : '原件变更未能确认。请先回到修改的窗口检查保存结果。'}</p>
                    <div className="ca-actions">
                      {stage ? <button onClick={toggleStage}>退出演示</button> :
                        <button onClick={async () => {
                          if (await archive.inspect()) say('仅在本机查看，投影保持黑屏')
                        }}>核对本机原件</button>}
                    </div>
                  </section>
                </div>
              ) : archive.paused || (stage && correctingArchive) || (isAudience && (blackout || !ready)) ? (
                <div className="audience-blackout" />
              ) : displayQuote ? (
                <PublicCard
                  key={displayQuote.scene?.revision}
                  quote={displayQuote}
                  motion={visuals.motion}
                  paused={!!modal}
                  theme={visuals.theme}
                />
              ) : canvasGraph ? (
                <div className="infinite-work">
                  <div className="infinite-space">
                    <InfiniteStage
                      overviewMode="reading"
                      voiceChannel={voice}
                      canvasMotion={visuals.canvasMotion}
                      held={isAudience ? publishedCanvas?.held : cameraHeld}
                      captionSpace={isAudience ? publishedCanvas?.captionSpace : captionsOn}
                      scenes={visuals.scenes !== false}
                      graph={canvasGraph}
                      onAudio={rawGraph && !isAudience && !excerpt ? studio.playOriginal : undefined}
                      playing={rawGraph && !isAudience ? studio.playingOriginal : undefined}
                      onSettled={!isAudience && rawGraph ? planned.onSettled : undefined}
                      view={isAudience ? publishedCanvas.view : screenView}
                      splitFocus={carry && section && !section.manual ? studio.splitFocus : undefined}
                      exportRevoked={invalid}
                      exportPaused={archive.checking || archive.interrupted}
                      exportRevision={section ? studio.sessionGraph : undefined}
                      motion={visuals.motion}
                      apiRef={canvasRef}
                      onViewChange={isAudience ? undefined : setCanvasView}
                    />
                    {atlasVisible && (
                      <ProjectedAtlas card={atlasVisible} audience={isAudience} close={atlas.close}
                        follow={followSpeech} captions={isAudience ? publishedCanvas?.captionSpace : captionsOn} />
                    )}
                    <MapBadge qr={isAudience ? publishedCanvas?.joinQR : room.qr} />
                  </div>
                  {!stage && !isAudience && (
                    <div className="infinite-dock">
                      {cameraTools.sections}
                      <div className="dock">
                        <CanvasTools {...cameraTools} exit={toggleInfinite} tour={tour} />
                      </div>
                      {studio.bar}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <div
                    className="grid-bg"
                    style={{
                      backgroundPosition: cam.x + 'px ' + cam.y + 'px',
                      backgroundSize:
                        22 * clamp(cam.s, 0.76, 1.46) + 'px ' + 22 * clamp(cam.s, 0.76, 1.46) + 'px',
                    }}
                  />
                  {nativeTheme(visuals.theme) === 'ink' && (
                    <InkStage
                      setting={mapSetting({ detail: closeup && selected, intro, stage, focus, manual })}
                      cue={[focus, playing ? line.node : '', shown.size, live?.page].join('/')}
                      motion={visuals.motion}
                      paused={!!modal}
                    />
                  )}
                  {closeup ? (
                    <Spotlight
                      visuals={visuals}
                      key={focus}
                      node={selected}
                      branch={nodes.find((n) => n.id === group)}
                      space={space}
                      source={
                        !live &&
                        !selected.user && {
                          name: speakers[selectedLine.who],
                          text: selectedLine.text,
                          time: durationLabel(selectedLine.at),
                        }
                      }
                      onBack={() => go(group)}
                    />
                  ) : (
                    <Board
                      surface={stage ? 'stage' : 'work'}
                      visuals={visuals}
                      nodes={nodes}
                      focus={focus}
                      camera={cam}
                      cameraMs={
                        displayMap?.overview && !manual && focus === 'root'
                          ? displayMap.structure?.revisit
                            ? topicTiming.return
                            : displayMap.structure?.spotlight
                              ? topicTiming.focus
                              : displayMap.structure?.groups?.length
                                ? topicTiming.group
                                : topicTiming.reflow
                          : undefined
                      }
                      instant={instant}
                      manual={manual}
                      playing={playing}
                      current={line.node}
                      shown={shown}
                      onNode={clickNode}
                      story={story}
                    />
                  )}
                  {!stage && (
                    <>
                      {showRail && (
                        <TopicRail
                          items={sceneList}
                          active={manual ? '' : group}
                          jump={go}
                          labelOf={labelOf}
                        />
                      )}
                      {handleFocus && !showRail && (
                        <div className="mini-back dock">
                          <button onClick={all} aria-label="回到全景">
                            <ArrowLeft size={16} />
                            全景
                          </button>
                          {focus !== 'root' && (
                            <>
                              <i className="v-rule" />
                              <button onClick={() => go(group)}>{labelOf(group)}</button>
                            </>
                          )}
                          {closeup && !live && !selection && (
                            <button onClick={() => seek(selectedLine.at, true)} aria-label="播放这句">
                              <Play size={13} />
                              {durationLabel(selectedLine.at)}
                            </button>
                          )}
                          {selection && (
                            <button className="tool" aria-label="删除此观点" onClick={removeNote}>
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      )}
                      {cueVisible && !closeup && (
                        <div className="caption" key={cue.at}>
                          <span className={'avatar ' + (cue.who ? '' : 'host')}>{speakers[cue.who][0]}</span>
                          <b>{speakers[cue.who]}</b>
                          <span>{cue.text}</span>
                          {!playing && (
                            <button
                              className="inline-play"
                              title="播放这句"
                              aria-label="播放这句"
                              onClick={() => seek(cue.at, true)}
                            >
                              <Play fill="currentColor" size={12} />
                              {durationLabel(cue.at)}
                            </button>
                          )}
                        </div>
                      )}
                      <div className="dock-belt">
                        <div className="left-tools">
                          <div className="dock zoom">
                            <button
                              className="tool"
                              aria-label="缩小"
                              data-tip="缩小  −"
                              onClick={() => zoomTo(0.84)}
                            >
                              <Minus />
                            </button>
                            <button className="readout" data-tip="重置缩放" onClick={all}>
                              {closeup ? '全景' : zoom + '%'}
                            </button>
                            <button
                              className="tool"
                              aria-label="放大"
                              data-tip="放大  +"
                              onClick={() => zoomTo(1 / 0.84)}
                            >
                              <Plus />
                            </button>
                            <div className="v-rule" />
                            <button
                              className="tool"
                              aria-label="适应画布"
                              data-tip="回到全景  0"
                              onClick={all}
                            >
                              <Scan />
                            </button>
                          </div>
                        </div>
                        {live ? (
                          studio.bar
                        ) : (
                          <Player
                            {...{ playing, ended, time, seek, muted, rate }}
                            toggle={togglePlayback}
                            mute={() => setMute(!muted)}
                            speed={() => setRate({ 1: 1.25, 1.25: 1.5, 1.5: 2, 2: 0.75, 0.75: 1 }[rate])}
                          />
                        )}
                        {!live && (
                          <div className="right-tools">
                            <div className="dock follow">
                              <button
                                onClick={turnAuto}
                                aria-label="自动跟随"
                                role="switch"
                                aria-checked={follow}
                                data-tip="回放时跟随当前话题"
                              >
                                <Focus className="follow-icon" size={17} />
                                自动跟随
                                <span className={'toggle' + (follow ? ' on' : '')}>
                                  <i />
                                </span>
                              </button>
                            </div>
                            <button
                              className="dock add-note"
                              data-tip="添加观点或配图"
                              aria-label="添加观点"
                              onClick={() => openModal('add')}
                            >
                              <Plus size={20} />
                            </button>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </>
              )}
              {stage && !isAudience && !archive.reason && (
                <StageControls
                  expanded={expanded}
                  expand={() => setExpanded(true)}
                  collapse={collapse}
                  more={menu === 'presenter'}
                  toggleMore={() => {
                    if (menu !== 'presenter') {
                      tour?.pause()
                      toggleSide(false)
                    }
                    choose('presenter')
                  }}
                  tools={cameraTools}
                  tour={tour}
                  play={!live || demoVoice ? togglePlayback : null}
                  playing={demoVoice ? narrating : playing}
                  voice={demoVoice}
                  step={tour || demoVoice || (!canvasGraph && sceneList.length > 1) ? moveStep : null}
                  topics={
                    !canvasGraph && !demoVoice && sceneList.length > 1
                      ? { items: sceneList, active: manual ? '' : group, jump: go, labelOf }
                      : null
                  }
                  recording={studio.state}
                  toggleMic={live && live.speech !== 'local' ? studio.toggle : null}
                  micDisabled={studio.recordDisabled}
                  quote={displayQuote}
                  back={backToMap}
                  push={
                    held && audienceConnected
                      ? () => {
                          hold(frame)
                          say('已单次上屏')
                        }
                      : null
                  }
                  transcript={sidebar}
                  toggleTranscript={toggleTranscript}
                  settings={() => openModal('ai')}
                  exit={toggleStage}
                />
              )}
            </section>
            {!isAudience && sidebar && !(stage && archive.reason) && (
              <TranscriptWindow follow={!!(live && infinite && !screenView && !reviewingSection)}>
                {live ? (
                  studio.panel(download, group !== 'root' ? topicKey(group) : null)
                ) : (
                  <Transcript
                    minutes={() => openModal('minutes')}
                    index={index}
                    active={!preview}
                    playing={playing}
                    close={() => toggleSide(false)}
                    download={download}
                    jump={(t) => {
                      if (window.innerWidth < 800) toggleSide(false)
                      seek(t, true)
                    }}
                  />
                )}
              </TranscriptWindow>
            )}
          </main>
          {studio.illustration}
        </>
      )}
      {modal === 'studio' && <StudioSetup visuals={visuals} close={() => setModal('')} enter={startCanvas} />}
      {modal === 'remote' && handset.dialog(() => setModal(''))}
      {room.dialog}
      {!home && settings && <AiSettings {...settings} />}
      {!isAudience && modal === 'minutes' && minutesSource && (
        <Minutes
          source={minutesSource}
          permitted={() => activeMinutes.current === minutesSource}
          refresh={() => setMinutesSource(reportSource(live, transcript))}
          live={live}
          recording={!!studio.state}
          suggested={aiHome}
          report={savedReport?.stamp === minutesSource.stamp ? savedReport : null}
          settings={(provider) => {
            setAiHome(provider)
            setModal('ai')
          }}
          commit={(result) => {
            if (activeMinutes.current !== minutesSource) return
            const report = { ...result, stamp: minutesSource.stamp }
            if (live) studio.saveReport(report)
            else setDemoReport(report)
          }}
          close={closeModal}
        />
      )}
      {modal === 'interview' && !isAudience && (
        <InterviewPicker
          visuals={visuals}
          initialNames={!hidden}
          records={live ? deskSource.records : sampleRows}
          demo={!live}
          initial={live ? deskSource.records.findLastIndex(r => r.text) : index || 1}
          connected={audienceConnected}
          held={held}
          close={closeModal}
          commit={(card, names) => {
            if (deskView?.failed) return say('原文暂不可核对，未发送')
            studio.setDesk((old) => ({ ...old, hideNames: !names }))
            setQuote(card)
            closeModal()
            toggleSide(false)
          }}
        />
      )}
      {modal === 'director' && !isAudience && !restoring && (
        <Director
          bookmark={bookmark}
          infinite={infinite}
          restoreSample={(scene) => setQuote({ scene })}
          handset={handset}
          deskView={deskView}
          repair={{
            original: live,
            projection: studio.projection,
            rows: studio.shadow.current?.rows || [],
            origins: sceneOrigins.current,
            pending: pendingRepair,
            remember: rememberRepair,
            blocked: studio.repairBlocked,
            save: (draft, confirmSpeaker = false) => {
              const next = studio.saveRepair(draft, confirmSpeaker)
              setQuote(null)
              hold(null)
              // Protect the first handshake too, even if no window exists yet.
              darken(true)
              return next
            },
            send: (scene, index) => {
              if (screenGate.blocked()) return say('请先在讲者窗口核对投影范围')
              if (!sceneAllowed(deskView, scene, [index])) return say('原话已变更或未公开，未发送')
              const next = { scene: { ...scene, revision: Date.now() } }
              if (!audienceConnected || !audienceWindow.current || audienceWindow.current.closed) {
                say('投影已断开，请重新连接后确认')
                return
              }
              rememberRepair(null)
              sceneOrigins.current.set(next.scene, [live.records[index]])
              setQuote(next)
              hold({ quote: next, motion: visuals.motion, theme: scene.theme })
              darken(false)
              say('已发送校对原话，投影保持锁定')
            },
          }}
          inspect={(index) => {
            closeModal()
            setQuote(null)
            studio.showRecord(index)
          }}
          desk={studio.desk}
          openPresentation={activePresentation(studio.desk) ? () => {
            closeModal()
            studio.showPresentation()
          } : null}
          setDesk={studio.setDesk}
          saveState={
            !live?.saving ? '本场暂存' : studio.saveError ? '保存失败' : studio.saved ? '已存本机' : '保存中'
          }
          records={live ? deskSource.records : sampleRows}
          live={deskSource}
          demo={!live}
          frame={audienceConnected || blackout ? held || frame : frame}
          blackout={blackout}
          toggleBlackout={toggleBlackout}
          visuals={visuals}
          connected={audienceConnected}
          openAudience={openAudience}
          recording={studio.state}
          partial={studio.partial}
          spoken={studio.spoken}
          reviewGap={studio.gap && !studio.state ? {
            time: studio.gap.time,
            conflict: studio.gap.conflict,
            short: studio.gap.short,
            inspect() {
              if (studio.gap.inspect()) closeModal()
            },
          } : null}
          warning={studio.warning}
          stop={studio.toggle}
          publish={(slide, revision = Date.now(), indices = []) => {
            if (!sceneAllowed(deskView, slide, indices)) return say('原话已变更或未公开，未发送')
            const next = { scene: { ...slide, revision } }
            if (live && indices.length) sceneOrigins.current.set(next.scene, indices.map(i => live.records[i]))
            setQuote(next)
            hold({ quote: next, motion: visuals.motion, theme: slide.theme })
            toggleSide(false)
          }}
          close={closeModal}
        />
      )}
      {modal && !['remote', 'studio', 'minutes', 'ai', 'interview', 'director'].includes(modal) && (
        <Dialog
          visuals={visuals}
          view={modal}
          close={() => setModal('')}
          name={doc.name}
          save={saveView}
          group={group}
        />
      )}
      {!besideProjection && notice}
    </div>
  )
}
