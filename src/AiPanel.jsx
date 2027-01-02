import { ModalLayer } from './ModalLayer'
import React, { useState, useEffect, useRef } from 'react'
import {
  SlidersHorizontal,
  KeyRound,
  X,
  ChevronRight,
  Check,
  Copy,
  ShieldCheck,
  Download,
  LoaderCircle,
  Sparkles,
  AudioLines,
  Image,
  Workflow,
  FileText,
  RefreshCw,
  ChevronDown,
  ArrowRight,
  Gauge,
  RotateCcw,
  PanelsTopLeft,
  WifiOff,
} from 'lucide-react'
import {
  api,
  vendors,
  routes,
  providerFor,
  usable,
  routeDefaults,
  reportGroups,
  reportMarkdown,
  serverAvailable,
} from './ai'
import { saveModelChoices, talkModels, talkModelState } from './modelPreferences.js'
import { CostPanel } from './CostPanel'
import { group2, groupSummary, reviewOptions } from './modelGroup.js'
import { downloadFile } from './sessions'
import { KeySettings } from './KeySettings'

const icons = { minutes: FileText, writer: Workflow, art: Image, speech: AudioLines }
function Frame({ title, close, children, icon: Icon, kind }) {
  return (
    <ModalLayer label={title} close={close} className="veil ai-veil">
      <section className={'ai-window ' + kind}>
        <header>
          <span className="ai-icon">
            <Icon size={19} />
          </span>
          <h2>{title}</h2>
          {kind === 'config' && serverAvailable && (
            <kbd>{/mac/i.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}</kbd>
          )}
          <button aria-label="关闭" className="tool" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </section>
    </ModalLayer>
  )
}

const modelTasks = ['speech', 'writer', 'minutes', 'art']
const modelTabs = [
  ['session', '本次使用', PanelsTopLeft],
  ['routes', '默认模型', Workflow],
  ['keys', 'API 密钥', KeyRound],
  ['budget', '用量与费用', Gauge],
]

function ModelRow({ task, label = routes[task].label, note, value, options, change, status }) {
  const Icon = icons[task]
  return (
    <div className="route">
      <span className="route-icon">
        <Icon size={18} />
      </span>
      <div className="route-heading">
        <strong>{label}</strong>
        {note}
      </div>
      {options?.length ? (
        <span className="route-picker">
          <select aria-label={label} value={value} onChange={(e) => change(e.target.value)}>
            {options.map(([id, name]) => {
              const ready = !status || usable(status, id)
              return (
                <option key={id} value={id} disabled={!ready && task !== 'minutes'}>
                  {name}
                  {!ready && ' · 未配置'}
                </option>
              )
            })}
          </select>
          <ChevronDown size={15} />
        </span>
      ) : (
        <span className="route-value">{value || '未配置'}</span>
      )}
    </div>
  )
}

// A one-off choice lives in the creator's form. Only ModelRoutes writes preferences.
export function SessionModels({
  speech,
  writer,
  speechList,
  writerList,
  onSpeech,
  onWriter,
  changed,
  reset,
  children,
}) {
  return (
    <div className="route-list">
      <div className="route-scope">
        <small>仅用于本次创建</small>
        {changed && reset && (
          <button type="button" onClick={reset}>
            <RotateCcw size={14} />
            恢复默认
          </button>
        )}
      </div>
      {onSpeech && (
        <ModelRow task="speech" label="输入方式" value={speech} options={speechList} change={onSpeech} />
      )}
      <ModelRow task="writer" label="观点整理" value={writer} options={writerList} change={onWriter} />
      {children}
    </div>
  )
}

// Opt-ins expire with this launch form. A route change must never carry
// one service's checkboxes into the next provider's form.
export function useModelReviews(writer) {
  const [choice, setChoice] = useState(null)
  const { structure, relations, changed } = reviewOptions(writer, choice)
  useEffect(() => {
    setChoice(previous => previous?.writer === writer ? previous : null)
  }, [writer])
  return {
    structure, relations, changed,
    setStructure: value => setChoice({ writer, structure: value, relations }),
    setRelations: value => setChoice({ writer, structure, relations: value }),
    reset: () => setChoice(null),
  }
}

export function ModelReviews({ writer, structure, relations, setStructure, setRelations, direction }) {
  return (
    <div className="model-reviews">
      {writer === 'deepseek' && (
        <div className="model-direction">
          实时提炼使用 DeepSeek Flash。{direction && '可建议强调词、插图和镜头，情绪以讲者原话为准。'}
          {structure || relations ? '本场已选的 Pro 复核单独计费。' : '下方两项按需开启，仅限本场。'}
        </div>
      )}
      {direction && writer !== 'deepseek' && (
        <div className="model-direction">
          GPT-6 Luna 随定稿提炼要点，建议强调词、插画和镜头。情绪以讲者原话为准。
        </div>
      )}
      <label>
        <input type="checkbox" checked={structure} onChange={(e) => setStructure(e.target.checked)} />
        {writer === group2 ? 'GPT-6.2 Sol' : 'DeepSeek V4 Pro'} 复核分区
        <small>约每 50 秒发送公开摘要，另计费</small>
      </label>
      <label>
        <input type="checkbox" checked={relations} onChange={(e) => setRelations(e.target.checked)} />
        {writer === group2 ? 'Gemini 3.8 Flash' : 'DeepSeek V4 Pro'} 核对关系
        <small>按需发送公开要点和相关录音定稿，另计费</small>
      </label>
    </div>
  )
}

function ModelRoutes({ status, openKeys, onChange }) {
  const [pref, set] = useState(() => routeDefaults(status))
  const [feedback, report] = useState(null)
  const { missing, selected } = talkModelState(status, pref)
  function save(choices, text) {
    try {
      saveModelChoices(choices, status)
    } catch {
      report({ error: true, text: '无法保存选择，请检查本机存储和服务状态' })
      return
    }
    set({ ...pref, ...choices })
    report({ text })
    for (const task of Object.keys(choices)) onChange(task)
  }
  function change(task, id) {
    save({ [task]: id }, '已保存' + routes[task].label + '的默认选择')
  }
  function providerInfo(task, id) {
    const provider = providerFor(id)
    if (provider === group2) return <small>三家服务协作</small>
    const meta = status.credentials[provider]
    if (!meta) return <small>本机处理</small>
    return (
      <button
        className="provider-link"
        onClick={() => openKeys(provider)}
        aria-label={routes[task].label + ' · 管理 ' + vendors[provider] + ' 密钥'}
        title={'管理 ' + vendors[provider] + ' 密钥'}
      >
        <span className={'service-dot' + (meta.enabled ? ' on' : '')} />
        {meta.enabled ? vendors[provider] : '配置密钥'}
        <ChevronRight size={12} />
      </button>
    )
  }
  return (
    <div className="route-list">
      {serverAvailable && (
        <section className="talk-models" aria-label="演讲常用组合">
          <div>
            <strong>演讲常用组合</strong>
            <p>百炼听写 · DeepSeek Flash 整理 · Gemini 生图</p>
            <small>{missing.length
              ? '还需配置' + missing.map(id => vendors[id]).join('、')
              : '保留纪要设置。新场次按需生图和搜实景，默认不限次数，可在配图中调整。'}</small>
          </div>
          {missing.length ? (
            <button type="button" onClick={() => openKeys(missing[0])}>配置密钥</button>
          ) : (
            <button type="button" disabled={selected} onClick={() =>
              save(talkModels, '已保存演讲组合。新画布沿用以上设置。')}>
              {selected ? <><Check size={15}/> 已选用</> : '设为默认'}
            </button>
          )}
        </section>
      )}
      {modelTasks.map((task) => (
        <ModelRow
          key={task}
          task={task}
          note={providerInfo(task, pref[task])}
          value={pref[task]}
          options={Object.entries(routes[task].options)}
          change={(id) => change(task, id)}
          status={status}
        />
      ))}
      <div className="ai-note">
        <ShieldCheck size={16} />
        <span>
          {pref.writer === group2 && groupSummary}
          转写和导图用于新画布，纪要和配图在下次使用时生效。云端调用可能计费。
          {status.setup?.dataFlow?.summary && <span className="model-data-flow">{status.setup.dataFlow.summary}</span>}
        </span>
      </div>
      <div className={'route-feedback' + (feedback?.error ? ' ai-error' : '')} role="status">
        {feedback && !feedback.error && <Check size={14} />}
        {feedback?.text}
      </div>
    </div>
  )
}

function OfflineModels() {
  const local = { speech: '文字输入', writer: '原文摘录', minutes: '需连接服务', art: '仅本地配图' }
  return (
    <div className="route-list">
      {modelTasks.map((task) => (
        <ModelRow key={task} task={task} value={local[task]} />
      ))}
      <div className="ai-note">
        <WifiOff size={16} />
        <span>离线版保留文字和本地配图。请打开织语桌面端或本机网页版配置语音转写、云端模型和 API 密钥。</span>
      </div>
    </div>
  )
}

export function AiSettings({
  close,
  initial = 'deepseek',
  initialTab = 'routes',
  activeSession,
  sessionOptions,
  onStatus,
  onDefaultsChanged,
}) {
  const tabs = modelTabs.filter(([id]) =>
    id === 'session' ? !!sessionOptions : id === 'routes' || serverAvailable,
  )
  const [provider, choose] = useState(initialTab === 'keys' ? initial : null)
  const [selected, page] = useState(initialTab)
  const tab = tabs.some(([id]) => id === selected) ? selected : 'routes'
  const [status, set] = useState()
  const [error, fail] = useState('')
  const [attempt, retry] = useState(0)
  const needsStatus = serverAvailable && tab !== 'budget' && !status
  useEffect(() => {
    if (!needsStatus) return
    const controller = new AbortController()
    fail('')
    api('status', {}, controller.signal)
      .then(set)
      .catch((e) => {
        if (!controller.signal.aborted) fail(e.message)
      })
    return () => controller.abort()
  }, [needsStatus, attempt])
  useEffect(() => {
    if (status) onStatus?.(status)
  }, [status])
  function openKeys(id) {
    choose(id)
    page('keys')
  }
  return (
    <Frame title="模型设置" icon={SlidersHorizontal} close={close} kind="config">
      {tabs.length > 1 && (
        <div className="ai-tabs" role="group" aria-label="模型设置分类">
          {tabs.map(([id, label, Icon]) => (
            <button
              key={id}
              aria-pressed={tab === id}
              data-initial-focus={tab === id ? '' : undefined}
              onClick={() => {
                choose(null)
                page(id)
              }}
            >
              <Icon size={15} />
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="ai-scroll" key={tab}>
        {tab === 'routes' && activeSession && (
          <div className="current-models">
            <strong>本场使用</strong>
            <span>
              {activeSession.voiceDemo
                ? '试讲旁白 · 模拟转写'
                : [
                    routes.speech.options[activeSession.speech],
                    activeSession.writer === 'local'
                      ? '手写提纲'
                      : routes.writer.options[activeSession.writer],
                  ]
                    .filter(Boolean)
                    .join(' · ')}
            </span>
          </div>
        )}
        {tab === 'budget' ? (
          <CostPanel />
        ) : tab === 'session' ? (
          <div className="session-options">{sessionOptions}</div>
        ) : !serverAvailable ? (
          <OfflineModels />
        ) : error ? (
          <div className="model-error" role="alert">
            <p>{error}</p>
            <button className="secondary" onClick={() => retry(attempt + 1)}>
              <RefreshCw size={15} />
              重新读取
            </button>
          </div>
        ) : !status ? (
          <p className="loading-model">
            <LoaderCircle size={17} className="spin" />
            读取本机配置…
          </p>
        ) : tab === 'keys' ? (
          <KeySettings initial={provider} status={status} update={set} />
        ) : (
          <ModelRoutes
            status={status}
            openKeys={openKeys}
            onChange={(task) => {
              onDefaultsChanged?.(task)
              onStatus?.({ ...status })
            }}
          />
        )}
      </div>
    </Frame>
  )
}

function Item({ item, rows }) {
  const [show, toggle] = useState(false)
  return (
    <li>
      {item.title && <strong>{item.title}</strong>}
      <p>{item.text}</p>
      {item.owner !== undefined && (
        <small>
          负责人　{item.owner || '未明确'}　　期限　{item.due || '未明确'}
        </small>
      )}
      <button className="refs" aria-expanded={show} onClick={() => toggle((v) => !v)}>
        {rows[item.refs[0] - 1]?.at || '原文'} · {item.refs.length} 段依据
        <ChevronDown size={12} />
      </button>
      {show && (
        <div className="ref-list">
          {item.refs.map((id) => {
            const r = rows[id - 1]
            return r ? (
              <blockquote key={id}>
                <span>
                  {r.speaker || '原文'}　{r.at}
                </span>
                {r.text}
              </blockquote>
            ) : null
          })}
        </div>
      )}
    </li>
  )
}
export function Minutes({ source, report, commit, close, settings, live, recording, suggested, permitted, refresh }) {
  const [status, set] = useState(null),
    [model, pick] = useState('deepseek-flash'),
    [error, fail] = useState(''),
    [busy, wait] = useState(false),
    [copied, copy] = useState(false),
    [showRows, expand] = useState(false)
  const { title, rows } = source
  const cancel = useRef(null),
    scroll = useRef()
  useEffect(() => {
    api('status')
      .then((s) => {
        set(s)
        const preferred = routeDefaults(s).minutes
        pick(
          suggested && providerFor(preferred) !== suggested
            ? suggested === 'deepseek'
              ? 'deepseek-flash'
              : suggested
            : preferred,
        )
      })
      .catch((e) => fail(e.message))
    return () => cancel.current?.abort()
  }, [])
  const valid = permitted()
  useEffect(() => {
    if (!valid) cancel.current?.abort()
  }, [valid])
  if (!valid) return (
    <Frame title="AI 纪要" icon={Sparkles} close={close} kind="report">
      <div className="ai-scroll report-body">
        <p role="alert">原文或公开范围已变，旧预览已停用。已发出的内容无法从服务商撤回。</p>
      </div>
      <footer><button className="confirm" onClick={refresh}>重新预览</button></footer>
    </Frame>
  )
  const provider = providerFor(model),
    ok = status && usable(status, model)
  const generate = async () => {
    if (!ok || busy || !permitted()) return
    const controller = new AbortController()
    cancel.current = controller
    wait(true)
    fail('')
    copy(false)
    try {
      const result = await api(
        'minutes',
        { provider, model, title, records: rows.map(({ speaker, text }) => ({ speaker, text })) },
        controller.signal,
      )
      if (!controller.signal.aborted && permitted()) {
        commit(result.report)
        scroll.current?.scrollTo(0, 0)
      }
    } catch (e) {
      if (!controller.signal.aborted) fail(e.message || '生成失败，请重试')
    } finally {
      wait(false)
    }
  }
  const markdown = report ? reportMarkdown(report, rows, title) : ''
  return (
    <Frame title="AI 纪要" icon={Sparkles} close={close} kind="report">
      <div className="ai-scroll report-body" ref={scroll}>
        <div className="report-top">
          <h3>{title}</h3>
          <small>
            {live ? (source.recorded ? '现场记录' : '手动提纲') : '示例访谈'} · {rows.length} 段
            {recording ? ' · 仅含打开时已完成的发言' : ''}
            {report ? ' · ' + report.model : ''}
          </small>
        </div>
        {!!source.omitted && <small>已排除 {source.omitted} 段非公开、待核或失效记录。</small>}
        {!!rows.length && !busy && (
          <details className="report-preview" onToggle={e => expand(e.currentTarget.open)}>
            <summary>核对发送给 {vendors[provider]} 的标题与 {rows.length} 段文字</summary>
            {showRows && <>
              <p>{title}</p>
              <ol>{rows.map((row, i) => (
                <li key={i}>{row.speaker && <strong>{row.speaker}　</strong>}{row.text}</li>
              ))}</ol>
            </>}
          </details>
        )}
        {busy ? (
          <div className="report-wait">
            <LoaderCircle size={24} className="spin" />
            <strong>
              {vendors[provider]} 正在整理 {rows.length} 段文字
            </strong>
            <p>归纳核心观点，并为结论标注原文出处。</p>
          </div>
        ) : report ? (
          <>
            <div className="abstract">{report.summary}</div>
            {Object.entries(reportGroups).map(([group, label]) =>
              report[group].length ? (
                <section key={group}>
                  <h4>{label}</h4>
                  <ol>
                    {report[group].map((item, i) => (
                      <Item key={i} item={item} rows={rows} />
                    ))}
                  </ol>
                </section>
              ) : null,
            )}
            {!!Object.keys(reportGroups).filter((k) => !report[k].length).length && (
              <small>
                原文未明确提及
                {Object.keys(reportGroups)
                  .filter((k) => !report[k].length)
                  .map((k) => reportGroups[k])
                  .join('、')}
                。
              </small>
            )}
          </>
        ) : (
          <div className="report-intro">
            <FileText size={28} />
            <strong>{rows.length ? '从发言整理一份可核对的纪要' : '等待发言'}</strong>
            <p>
              {rows.length
                ? '提炼核心观点、会议决定、行动项和待讨论问题。展开每条依据即可核对原文。'
                : source.omitted ? '当前没有可发送的发言。请先在转写中核对。'
                : '开始收音、导入录音或补充文字后，再来生成纪要。'}
            </p>
          </div>
        )}
        {error && (
          <p className="ai-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <footer>
        {report && !busy && (
          <div className="export-report">
            <button
              onClick={() =>
                permitted() && navigator.clipboard
                  .writeText(markdown)
                  .then(() => copy(true))
                  .catch(() => fail('无法使用剪贴板，请导出纪要'))
              }
            >
              <Copy size={15} />
              {copied ? '已复制' : '复制'}
            </button>
            <button
              onClick={() =>
                permitted() && downloadFile(
                  title + ' · AI 纪要.md',
                  new Blob([markdown], { type: 'text/markdown;charset=utf-8' }),
                )
              }
            >
              <Download size={15} />
              导出 AI 纪要
            </button>
          </div>
        )}
        <div className="report-actions">
          <select
            aria-label="纪要模型"
            value={model}
            disabled={busy}
            onChange={(e) => {
              pick(e.target.value)
              fail('')
            }}
          >
            {Object.entries(routes.minutes.options).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <button
            className="tool"
            disabled={busy}
            title="模型设置"
            aria-label="配置纪要密钥"
            onClick={() => settings(provider)}
          >
            <SlidersHorizontal />
          </button>
          {status && !ok ? (
            <button className="confirm" onClick={() => settings(provider)}>
              配置密钥 <ArrowRight size={15} />
            </button>
          ) : (
            <button className="confirm" disabled={!ok || !rows.length || busy} onClick={generate}>
              {report ? <RefreshCw size={15} /> : <Sparkles size={15} />}
              {busy ? '整理中…' : report ? '重新生成' : '生成纪要'}
            </button>
          )}
        </div>
        <small>
          生成时将标题、文字{rows.some(row => row.speaker) ? '和发言人标签' : ''}发送给 {vendors[provider]}，可能产生费用。不会上传音频、图片、讲者备注或本机复听稿。
        </small>
      </footer>
    </Frame>
  )
}
