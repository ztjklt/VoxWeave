import { plates } from './inkArt.js'
import { SceneShelf, hints as sceneHints } from './SceneShelf.jsx'
import { roundtable } from './roundtable.js'
import React, { useState, useEffect, useRef } from 'react'
import {
  PanelLeft,
  AudioLines,
  FileAudio,
  TextAlignStart,
  SlidersHorizontal,
  ChevronDown,
  ArrowRight,
  Settings2,
  Infinity as InfinityIcon,
  LoaderCircle,
  ChartSpline,
  ArrowUpFromLine,
  CirclePlay,
  Layers,
  Workflow,
} from 'lucide-react'
import { api, routes, localReview, isCloud, serviceName, usable, serverAvailable, isDesktop } from './ai'
import { fieldWriter, group2, liveOptions } from './modelGroup.js'
import { accountScope, accountChanged, requestAccounts } from './accountScope.js'
import { AiSettings, SessionModels, ModelReviews } from './AiPanel'
import { Library } from './CanvasLibrary.jsx'
import { ListeningArchive } from './ListeningArchive.jsx'
import { routesFor, textCanvas, textLimit, homeTitle } from './launch'
import { visualExample, pierExample } from './editorial'
import { RidgeSignature } from './RidgeSignature.jsx'
import { emphasisExample } from './FrequencyDemo'
import { TermTools } from './TermTools.jsx'
import { Scenarios } from './Scenarios'
import { wetlandDuration } from './wetlandTiming.js'
import { lectureExamples } from './lectureExamples.js'
import { launchChanges } from './launchReview.js'
import { localSpeakerChoice } from './localSpeakerChoice.js'
import { LaunchReview, ServiceChange } from './LaunchReview.jsx'
import { useArtChoice } from './ArtModes.jsx'
import { KeyPreparation } from './KeySettings.jsx'
import { liveKeyPlan } from './accountScope.js'

const wetlandLength = Math.round(wetlandDuration / 1000)
const wetlandTime = [Math.floor(wetlandLength / 60), wetlandLength % 60]
  .map((n) => String(n).padStart(2, '0'))
  .join(':')

const modes = [
  ['voice', '现场收音', AudioLines],
  ['file', '导入录音', FileAudio],
  ['text', '粘贴文字', TextAlignStart],
]
const options = {
  speech: [
    ['whisper-speakers', '本机听写 · 分人'],
    ['whisper', '本机听写'],
    ['aliyun', '百炼 Fun-ASR'],
    ['openai', 'GPT 实时'],
    ['gemini', 'Gemini 分段'],
  ],
  writer: Object.entries(routes.writer.options),
}
export function Home({
  enter,
  demo,
  voiceDemo,
  visuals,
  setVisuals,
  open,
  modal,
  settings,
  menu,
  choose,
  initialMode,
}) {
  const [sceneMode, setSceneMode] = useState('auto')
  const [mode, switchMode] = useState(initialMode || (serverAvailable ? 'voice' : 'text'))
  const [status, setStatus] = useState(serverAvailable ? null : {})
  const [preferred, select] = useState({})
  const [title, name] = useState('')
  const [hints, hint] = useState('')
  const [text, type] = useState('')
  const [file, attach] = useState(null)
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const [details, detail] = useState(false)
  const [exploreChoice, setExplore] = useState(() => {
    const engine = new URLSearchParams(location.search).get('engine')
    return engine === null ? null : engine === 'on'
  })
  const [structure, setStructure] = useState(true)
  const [relations, setRelations] = useState(true)
  const [animationChoice, setAnimation] = useState(null)
  const animationOn = animationChoice ?? status?.animation === true
  const [cleanTurns, setCleanTurns] = useState(false)
  const [approvedFile, confirmUpload] = useState(null)
  const picker = useRef(null)
  const stageScope = useRef(null)
  const [offline, unavailable] = useState(false)
  const [drawer, library] = useState(() => {
    const target = new URLSearchParams(location.search).get('open') || document.documentElement.dataset.start
    return target === 'archive' ? 'archive' : target === 'library'
  })
  const [scenes, preview] = useState(() => new URLSearchParams(location.search).get('open') === 'scenes')
  const pending = useRef(false)
  useEffect(() => {
    if (!serverAvailable || modal === 'ai') return
    let valid = true
    // File import can start while the microphone defaults are still being resolved.
    if (isDesktop)
      api('local')
        .then((next) => {
          if (valid) setStatus((old) => old || { ...next, waiting: true })
        })
        .catch(() => {})
    api('status')
      .then((next) => {
        if (!valid) return
        setStatus(next)
        unavailable(false)
        if (!next.whisper && !next.openai && !next.gemini && !next.aliyun) switchMode('text')
      })
      .catch(() => {
        if (valid) {
          setStatus({})
          unavailable(true)
          switchMode('text')
        }
      })
    return () => {
      valid = false
    }
  }, [modal])
  useEffect(() => {
    const handle = (e) => {
      if (e.key === 'Escape') {
        detail(false)
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [])
  const { speech } = routesFor(status || {}, mode, preferred)
  const [liveLimit, setLiveLimit] = useState(0)
  const art = useArtChoice(status, visuals, hints, speech, preferred.writer, exploreChoice)
  const explore = art.prepared || (exploreChoice ?? (mode === 'voice' || !!art.options.startFill))
  const { writer } = routesFor(
    status || {},
    mode,
    mode !== 'voice' && art.prepared && !preferred.writer ? { ...preferred, writer: 'excerpt' } : preferred,
  )
  const isText = mode === 'text',
    importing = mode === 'file'
  const keyPlan = liveKeyPlan(status, speech, writer, art.options.startFill, !isText && animationOn)
  const cloudImport = importing && isCloud(speech)
  useEffect(() => {
    confirmUpload(null)
    return accountScope.listen(changed => {
      if (changed.includes(speech)) confirmUpload(null)
    })
  }, [speech])
  const speechList = options.speech.filter(
    ([id]) =>
      (!importing || id.startsWith('whisper') || id === 'aliyun') &&
      (id === 'whisper-speakers' ? status?.whisper && status.speakers : status?.[id]),
  )
  const writerList = options.writer.filter(([id]) => usable(status || {}, id))
  const length = isText ? text.trim().length : 0
  const changes = launchChanges(status, mode, { speech, writer }, preferred)
  const speakerChoice = !error && !offline && !keyPlan.waiting
    ? localSpeakerChoice(status, mode, speech, writer, changes,
      status?.asrAI || (animationOn && status?.animationAI),
      art.prepared || art.options.startFill || art.options.startArtLimit)
    : null
  const ready =
    status && !busy && !changes.length && !keyPlan.waiting &&
    (isText
      ? length > 0 && length <= textLimit
      : !!speech && (!importing || (!!file && (!cloudImport || approvedFile === file))))
  function pick(f) {
    if (!f) return
    confirmUpload(null)
    attach(null)
    if (f.size > 104857600) return fail('单个录音最多 100 MB')
    if (!f.type.startsWith('audio/') && !/\.(mp3|wav|m4a|flac|ogg|aac|webm)$/i.test(f.name))
      return fail('请选择音频文件')
    attach(f)
    fail('')
  }
  async function submit(e) {
    e.preventDefault()
    if (!ready || pending.current) return
    if (!art.confirmAccount(mode === 'voice' && writer === 'deepseek' ? liveLimit : undefined)) return
    pending.current = true
    wait(true)
    fail('')
    try {
      const scope = accountScope.capture([speech, ...requestAccounts('outline', { provider: writer }),
        art.options.startFill?.grant?.provider, art.options.startFill?.photos && 'deepseek'].filter(Boolean))
      const titleValue = title.trim()
      const data = {
        title: homeTitle(mode, titleValue),
        subtitle: '',
        ...(mode === 'voice' && writer === 'deepseek' && { startLiveLimit: liveLimit }),
        hints: art.hints,
        manualHints: hints.trim(),
        sceneMode,
        saving: true,
        ...(mode === 'voice'
          ? explore || writer === group2
            ? liveOptions(writer, explore, structure, relations)
            : {}
          : exploreChoice === true
            ? { startExploring: true }
            : {}),
        speech,
        writer,
        outline: [],
        records: [],
        review: localReview(status, speech),
        ...art.options,
        ...(explore && { motionSession: true }),
        ...(!isText && { animation: animationOn, cleanTurns }),
      }
      if (isText) Object.assign(data, await textCanvas({ title: titleValue, text, writer, sceneMode }))
      else if (importing) {
        data.audioFile = file
        data.confirmedUpload = cloudImport && approvedFile === file
      } else {
        data.recordNow = true
        data.startWithCaptions = explore
      }
      if (!scope.valid()) throw Error(accountChanged)
      enter(data)
    } catch (e) {
      fail(e.message || '暂时无法整理，原文已保留')
      wait(false)
      pending.current = false
    }
  }
  const chosen = [
    !isText && speechList.find(([id]) => id === speech)?.[1],
    writerList.find(([id]) => id === writer)?.[1],
  ].filter(Boolean)
  const reviewEnabled = mode === 'voice' && explore && fieldWriter(writer) && (structure || relations)
  const models = settings && (
    <AiSettings
      {...settings}
      onStatus={setStatus}
      onDefaultsChanged={(task) =>
        select((current) => {
          const next = { ...current }
          delete next[task]
          if (task === 'speech') delete next.fileSpeech
          return next
        })
      }
      sessionOptions={
        <SessionModels
          speech={speech}
          writer={writer}
          speechList={speechList}
          writerList={writerList}
          onSpeech={
            isText ? undefined : (id) => select({ ...preferred, [importing ? 'fileSpeech' : 'speech']: id })
          }
          onWriter={(id) => select({ ...preferred, writer: id })}
          reset={() => {
            select({})
            setStructure(true)
            setRelations(true)
          }}
          changed={!!Object.keys(preferred).length || !structure || !relations}
        >
          {mode === 'voice' && explore && fieldWriter(writer) && (
            <ModelReviews direction={['auto', 'talk'].includes(sceneMode)} {...{ writer, structure, relations, setStructure, setRelations }} />
          )}
        </SessionModels>
      }
    />
  )
  if (drawer === 'archive')
    return (
      <>
        <ListeningArchive close={() => library(false)} enter={enter} />
        {models}
      </>
    )
  if (scenes)
    return (
      <>
        <Scenarios motion={visuals.motion} theme={visuals.theme} close={() => preview(false)} modal={modal} />
        {models}
      </>
    )
  const home = (
    <section
      className="loom-home"
      style={{ '--paper-grain': 'url(' + plates.paper + ')' }}
      aria-label="织语首页"
    >
      <header className="loom-top">
        <div className="ca-shortcuts">
          <button aria-label="画布库" className="loom-library" onClick={() => library(true)} disabled={busy}>
            <PanelLeft size={17} />
            画布库
          </button>
          <button
            aria-label="实测档案"
            title="实测档案"
            className="ca-shortcut"
            onClick={() => library('archive')}
            disabled={busy}
          >
            <AudioLines size={16} />
            实测档案
          </button>
        </div>
        <div className="loom-tools">
          <button
            className="loom-scenarios"
            aria-label="场景预览"
            onClick={() => preview(true)}
            disabled={busy}
          >
            <Layers size={16} />
            场景预览
          </button>
          <div className="menu-wrap">
            <button aria-expanded={menu === 'examples'} onClick={() => choose('examples')} disabled={busy}>
              <CirclePlay size={16} />
              示例画布
              <ChevronDown size={13} />
            </button>
            {menu === 'examples' && (
              <div className="popover loom-examples">
                <button onClick={() => voiceDemo('album')}>
                  <CirclePlay />
                  画中有声
                  <small>春天的来信 · 动态图文试讲</small>
                </button>
                <button onClick={() => voiceDemo('press')}>
                  <Layers />
                  随声动画
                  <small>手绘表情与山水 · 语音试讲</small>
                </button>
                {[...lectureExamples.values()].map(({ kind, label, name }) => (
                  <button key={kind} onClick={() => voiceDemo(kind)}>
                    <AudioLines />
                    {label}
                    <small>{name}</small>
                  </button>
                ))}
                <button className="wetland-story-entry" onClick={() => voiceDemo('wetland')}>
                  <svg aria-hidden="true" viewBox="0 0 28 28" fill="none">
                    <path
                      d="M13 19C13 11 10 7 6 5c1 4 4 6 7 7M14 16C15 10 18 7 23 6c-1 4-4 6-8 7"
                      fill="#73a27d"
                    />
                    <g stroke="currentColor" strokeLinecap="round" strokeWidth="1.5">
                      <path d="M12 19Q14 15 9 9m5 9q0-4 6-9m-6 5V5" />
                      <path d="M3 19q5 2 11 0t11 0M7 23q4 1 8 0t6 0" />
                    </g>
                    <circle fill="#bf6036" cx="20.5" cy="4" r="2.2" />
                  </svg>
                  湿地的变化<small>虚构故事 · {wetlandTime}</small>
                </button>
                <button onClick={() => voiceDemo('book')}>
                  <InfinityIcon />
                  春日书展<small>无限画布 · 00:50</small>
                </button>
                <button onClick={demo}>
                  <AudioLines />
                  创作者访谈<small>01:32</small>
                </button>
                <button onClick={() => enter({ ...roundtable(), openDesk: true })}>
                  <Layers />
                  滨水步道夜谈<small>辩论与控场</small>
                </button>
                <button onClick={() => enter(emphasisExample())}>
                  <Layers />
                  反复提及<small>动态重点</small>
                </button>
                <button onClick={() => enter(visualExample())}>
                  <ChartSpline />
                  河岸的周末<small>图表</small>
                </button>
                <hr />
                <p>同稿实测 · 离线查看</p>
                {['deepseek', 'openai'].map((id) => (
                  <button key={id} onClick={() => enter(pierExample(id))}>
                    <Layers />
                    老码头市集<small>{id === 'deepseek' ? 'DeepSeek Flash' : 'GPT-4o mini'}</small>
                  </button>
                ))}
              </div>
            )}
          </div>
          <i />
          <button
            className="loom-settings"
            disabled={busy}
            onClick={() => open('ai')}
            aria-label="模型设置"
            aria-haspopup="dialog"
            title="模型设置 · ⌘ / Ctrl K"
          >
            <SlidersHorizontal size={16} />
            模型设置
          </button>
        </div>
      </header>
      <div className="loom-scroll">
        <div className="loom-center">
          <RidgeSignature motion={visuals.motion} mode={mode} scene={sceneMode} />
          <div className="loom-content">
            <form className="loom-compose" onSubmit={submit}>
              <fieldset disabled={busy}>
                <div className="loom-tabs" role="group" aria-label="创建方式">
                  {modes
                    .filter(([key]) => serverAvailable || key === 'text')
                    .map(([key, label, Icon]) => (
                      <button
                        type="button"
                        key={key}
                        aria-pressed={mode === key}
                        onClick={() => {
                          confirmUpload(null)
                          switchMode(key)
                          fail('')
                        }}
                      >
                        <Icon size={16} />
                        {label}
                      </button>
                    ))}
                </div>
                <div className="loom-body">
                  {isText ? (
                    <textarea
                      aria-label="发言原文"
                      aria-invalid={length > textLimit}
                      value={text}
                      onChange={(e) => type(e.target.value)}
                      placeholder="粘贴发言原文、访谈逐字稿或会议笔记…"
                      onKeyDown={(e) => {
                        if (!e.nativeEvent.isComposing && e.key === 'Enter' && (e.metaKey || e.ctrlKey))
                          submit(e)
                      }}
                    />
                  ) : importing ? (
                    <button
                      type="button"
                      className="loom-drop"
                      onClick={() => picker.current.click()}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault()
                        pick(e.dataTransfer.files[0])
                      }}
                    >
                      <ArrowUpFromLine size={20} />
                      <span>
                        {file ? file.name : '拖入录音，或点此选择文件'}
                        <small>{cloudImport ? '云端听写 · 百炼 Fun-ASR' : '本机听写'} · 最长 30 分钟 · 100 MB 以内</small>
                      </span>
                    </button>
                  ) : (
                    <>
                      <input
                        className="loom-title"
                        value={title}
                        maxLength={11}
                        onChange={(e) => name(e.target.value)}
                        placeholder="这次想聊什么？"
                        aria-label="画布主题"
                      />
                      <span className="loom-tip">
                        {explore ? '随声动画 · 开始后显示实时字幕，可在画布中关闭' : sceneHints[sceneMode]}
                      </span>
                    </>
                  )}
                  <input
                    hidden
                    ref={picker}
                    type="file"
                    accept="audio/*,.m4a,.mp3,.wav,.flac"
                    onChange={(e) => {
                      pick(e.target.files?.[0])
                      e.target.value = ''
                    }}
                  />
                  {details && (
                    <div className="loom-extra">
                      {mode !== 'voice' && (
                        <input
                          value={title}
                          onChange={(e) => name(e.target.value)}
                          maxLength={11}
                          placeholder="画布主题（选填）"
                          aria-label="画布主题"
                        />
                      )}
                      {!isText && (
                        <>
                          <input
                            value={hints}
                            onChange={(e) => hint(e.target.value)}
                            maxLength={600}
                            placeholder={
                              speech.startsWith('whisper')
                                ? '专名词表，可选场景词表或导入；正字=误写/误写'
                                : '人名、产品名等专有名词（选填）'
                            }
                            title={
                              speech.startsWith('whisper')
                                ? '逗号分隔。只填专名用于提示，正字=误写/误写 还会替换同场错词，可核对原识别。'
                                : '专有名词'
                            }
                            aria-label="专有名词"
                          />
                          <TermTools value={hints} onChange={hint} />
                        </>
                      )}
                    </div>
                  )}
                  {details && !isText && (
                    <label className="save-toggle home-animation">
                      <input
                        type="checkbox"
                        checked={animationOn}
                        onChange={(e) => setAnimation(e.target.checked)}
                      />
                      讲者端显示 2D 动画浮窗，支持本场回放{status?.animationAI ? '（云端编排，可能计费）' : '（本机生成）'}
                    </label>
                  )}
                  {details && !isText && (
                    <label className="save-toggle home-animation">
                      <input
                        type="checkbox"
                        checked={cleanTurns}
                        onChange={(e) => setCleanTurns(e.target.checked)}
                      />
                      整理提纲时跳过疑似口误和重复句，保留原文供核对
                    </label>
                  )}
                  {cloudImport && file && (
                    <label className="save-toggle home-animation">
                      <input
                        type="checkbox"
                        checked={approvedFile === file}
                        onChange={(e) => confirmUpload(e.target.checked ? file : null)}
                      />
                      同意将这份录音发送至百炼 Fun-ASR 转写，可能产生费用
                    </label>
                  )}
                </div>
                {art.buttons}
                <ServiceChange changes={changes} accept={() => select({ ...preferred,
                  ...Object.fromEntries(changes.map(({task, after}) =>
                    [task === 'speech' && importing ? 'fileSpeech' : task, after])),
                })} />
                <KeyPreparation
                  compact status={status} ids={keyPlan.ids} update={setStatus} reveal={stageScope}
                  onRepair={id => open('review-key', id)}
                />
                <div className="loom-submit">
                  <div className="loom-routes">
                    <button
                      type="button"
                      aria-label="本次模型"
                      className="session-choice"
                      aria-haspopup="dialog"
                      title={'本次模型 · ' + chosen.join(' / ')}
                      onClick={() => open('session')}
                    >
                      <Workflow size={16} />
                      <span>{status ? chosen.join(' · ') || '本次模型' : '读取配置中…'}</span>
                      <ChevronDown size={13} />
                    </button>
                    <button
                      type="button"
                      className="loom-infinite"
                      aria-label="无限画布"
                      title={art.prepared ? '备用文档在无限画布中展示' : '创建后直接打开无限画布'}
                      disabled={art.prepared}
                      aria-pressed={explore}
                      onClick={() => setExplore(!explore)}
                    >
                      <InfinityIcon size={17} />
                      无限画布
                    </button>
                    <LaunchReview art={art} status={status} speech={speech} writer={writer}
                      mode={mode} title={isText ? title.trim() : homeTitle(mode, title)} text={text} explore={explore}
                      review={reviewEnabled} animation={animationOn} changes={changes}
                      limit={liveLimit} onLimit={mode === 'voice' ? setLiveLimit : undefined} />
                    <button
                      type="button"
                      title="主题与专有名词"
                      aria-label="更多设置"
                      aria-expanded={details}
                      className="loom-more"
                      onClick={() => detail(!details)}
                    >
                      <Settings2 size={16} />
                    </button>
                  </div>
                  <button
                    className="loom-go"
                    type="submit"
                    disabled={!ready}
                    title={isText ? '生成画布 (⌘ / Ctrl + Enter)' : undefined}
                  >
                    {busy ? (
                      <LoaderCircle size={17} className="spin" />
                    ) : mode === 'voice' ? (
                      <AudioLines size={17} />
                    ) : (
                      <ArrowRight size={17} />
                    )}
                    {busy ? '整理中…' : mode === 'voice' ? '开始收音' : importing ? '转写并生成' : '生成画布'}
                  </button>
                </div>
              </fieldset>
            </form>
            <div ref={stageScope} className="loom-scope" role={speakerChoice ? undefined : 'status'}>
              {length > textLimit ? (
                <strong>
                  原文已保留。每次最多 {textLimit} 字，超出 {length - textLimit} 字，请分段生成。
                </strong>
              ) : error ? (
                <strong>{error}</strong>
              ) : offline ? (
                '本机服务暂时不可用，可先粘贴文字做本地摘录'
              ) : status?.waiting && mode === 'voice' ? (
                '正在确认语音转写和实时导图模型…'
              ) : status?.desktopProfile && status.desktopProfile !== 'ready' && !isText && !speech ? (
                '还没有可用的语音服务。可以先粘贴文字生成画布。'
              ) : status && !isText && !speech ? (
                <strong>
                  {importing
                    ? '导入录音需要本机 Whisper 听写环境，或已配置百炼 Fun-ASR 云端回退'
                    : '请在模型设置中配置语音转写，或粘贴文字生成'}
                </strong>
              ) : (
                <>
                  <span role={speakerChoice ? 'status' : undefined}>{[
                    speakerChoice?.note || (!isText && speech === 'whisper-speakers' &&
                      '分人不确定的原话暂不投屏。单人讲述可在「本次模型」选「本机听写」'),
                    !isText && isCloud(speech) && '音频发送至 ' + serviceName(speech),
                    !isText && animationOn && status?.animationAI && '公开发言送至云端编排动画',
                    !isText && status?.asrAI && '疑似同音词送至云端消歧',
                    writer === group2
                      ? mode !== 'voice'
                        ? 'GPT-6.2 Sol 整理文字'
                        : explore
                          ? '公开文字按需发送至 OpenAI、DeepSeek' + (relations ? ' 和 Gemini' : '')
                          : 'GPT-6 Luna 整理文字'
                      : isCloud(writer) && '文字发送至 ' + serviceName(writer),
                  ]
                    .filter(Boolean)
                    .join('，') +
                  (reviewEnabled
                    ? '，含云端复核，另计费'
                    : isCloud(speech) || isCloud(writer) || (!isText && (status?.asrAI || (animationOn && status?.animationAI)))
                      ? '，可能计费'
                      : '')}</span>
                  {speakerChoice && (
                    <button type="button" className="loom-speaker-choice" disabled={busy}
                      title="仅更改本场听写方式，观点整理和默认设置保持不变"
                      onClick={() => {
                        if (!busy && !pending.current)
                          select(current => ({ ...current, ...speakerChoice.patch }))
                      }}>
                      {speakerChoice.action}
                    </button>
                  )}
                </>
              )}
            </div>
            <SceneShelf
              motion={visuals.motion}
              mode={sceneMode}
              change={setSceneMode}
              theme={visuals.theme}
              setTheme={(theme) => setVisuals({ theme })}
              disabled={busy}
              trial={
                !file && !text && !hints && !title
                  ? () => enter({ ...roundtable(sceneMode), sceneMode, openDesk: true })
                  : null
              }
            />
          </div>
        </div>
      </div>
    </section>
  )
  return (
    <>
      {drawer !== 'library-archive' && home}
      {art.dialog}
      {models}
      {drawer && (
        <Library
          close={() => library(false)}
          enter={enter}
          archive={drawer === 'library-archive'}
          showArchive={(show) => library(show ? 'library-archive' : true)}
        />
      )}
    </>
  )
}
