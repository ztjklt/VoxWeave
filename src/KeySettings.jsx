import React, { useEffect, useRef, useState } from 'react'
import {
  AudioLines, ChevronDown, CirclePause, ExternalLink, Image, KeyRound, LoaderCircle,
  LockKeyhole, Network, RefreshCw, ShieldCheck, TriangleAlert, Workflow,
} from 'lucide-react'
import { api, isDesktop, providerFor, routeDefaults, vendors } from './ai'
import { group2, groupProviders } from './modelGroup.js'
import {
  connectionReceipt, connectionState, currentPreparationNotice, keyIdentity, keyReadiness,
  preparationResult, preparationState,
} from './keyActions.js'
import './keySettings.css'

const managed = import.meta.env.MODE === 'railway'
const build = isDesktop && globalThis.zhiyu?.build
const services = {
  aliyun: {
    icon: AudioLines,
    url: 'https://help.aliyun.com/zh/model-studio/get-api-key/',
    hint: '在百炼控制台选择北京地域，复制同一工作空间的 ID 和 API Key。',
    usage: 'Fun-ASR 语音转文字',
  },
  deepseek: {
    icon: Workflow,
    url: 'https://platform.deepseek.com/api_keys',
    hint: '在 DeepSeek 开放平台创建 API Key。Flash 和 Pro 可以共用一把密钥。',
    usage: '观点整理、纪要与矢量插画',
  },
  gemini: {
    icon: Image,
    url: 'https://aistudio.google.com/apikey',
    hint: '从 Google AI Studio 复制 API Key。生图需要所属项目已开通图像模型权限。',
    usage: '语音转写、文字整理与生图',
  },
  openai: {
    icon: Network,
    url: 'https://platform.openai.com/api-keys',
    hint: '从 OpenAI 开放平台复制项目的 API Key。请确认该项目有对应模型的使用权限。',
    usage: '语音转写、文字整理与生图',
  },
}

function assignments(id, defaults) {
  const uses = []
  if (defaults.speech === id) uses.push(id === 'aliyun' ? 'Fun-ASR 语音转文字' : '语音转文字')
  if (defaults.writer === group2 && groupProviders.includes(id)) uses.push('联合整理')
  if (defaults.writer === id) uses.push(id === 'deepseek' ? 'Flash 观点整理' : '观点整理')
  if (providerFor(defaults.minutes) === id)
    uses.push(defaults.minutes === 'deepseek-v4-pro' ? 'V4 Pro 纪要' : '会议纪要')
  if (defaults.art === id) uses.push(id === 'deepseek' ? '矢量插画' : '按需生图')
  return uses.join(' · ')
}

function KeyForm({ id, meta, busy, cancel, connect, clear }) {
  const form = useRef(null)
  const [ready, setReady] = useState(false)
  const [rejected, setRejected] = useState(false)
  const [persist, keep] = useState(!!meta.canPersist)
  const storageId = React.useId()
  const storage = meta.storeLabel || '系统凭据库'
  const source = { env: '环境变量', memory: '本次服务', keychain: storage }[meta.source]
  useEffect(() => {
    form.current.querySelector('input').focus({ preventScroll: true })
    form.current.closest('[data-provider]').scrollIntoView({ block: 'nearest' })
  }, [])
  function draft() {
    const { secret, workspace } = form.current.elements
    return { secret: secret.value.trim(), workspace: workspace?.value.trim(), persist }
  }
  function changed() {
    const { secret, workspace } = draft()
    setReady(!!secret && (id !== 'aliyun' || !!workspace))
    setRejected(false)
    clear()
  }
  return (
    <form
      className="key-form"
      ref={form}
      onSubmit={(e) => {
        e.preventDefault()
        if (ready && !busy && !rejected) connect('save', draft())
      }}
    >
      <div className="key-help">
        <span>{services[id].hint}</span>
        <a href={services[id].url} target="_blank" rel="noopener noreferrer">
          获取密钥 <ExternalLink size={13} />
        </a>
      </div>
      <div className="key-fields">
        {id === 'aliyun' && (
          <label>
            北京工作空间 ID
            <input
              className="key-input"
              name="workspace"
              aria-label="北京工作空间 ID"
              autoComplete="off"
              spellCheck={false}
              placeholder="粘贴工作空间 ID"
              maxLength={63}
              disabled={!!busy}
              required
              onChange={changed}
            />
          </label>
        )}
        <label>
          {vendors[id]} API Key
          <input
            className="key-input"
            name="secret"
            aria-label={vendors[id] + ' API Key'}
            type="password"
            autoComplete="new-password"
            spellCheck={false}
            placeholder={id === 'aliyun' ? '粘贴同一工作空间的密钥' : '粘贴完整的 API Key'}
            maxLength={1024}
            disabled={!!busy}
            required
            onChange={changed}
          />
        </label>
      </div>
      <div className="key-options">
        <label className="persist" id={storageId}>
          <input
            type="checkbox"
            checked={persist}
            disabled={!meta.canPersist || !!busy}
            onChange={(e) => keep(e.target.checked)}
          />
          {meta.canPersist
            ? '保存到 ' + storage + (persist ? '' : '（未勾选，仅本次有效）')
            : storage + '不可用，仅本次有效，重启服务后失效'}
        </label>
        {meta.enabled && meta.source !== 'env' && (
          <button
            type="button"
            className="remove"
            disabled={!!busy}
            onClick={() => {
              if (confirm('从' + source + '移除 ' + vendors[id] + ' 密钥？不会注销服务商账户。'))
                connect('remove')
            }}
          >
            移除当前密钥
          </button>
        )}
      </div>
      <div className="key-controls">
        <button type="button" disabled={!!busy} onClick={cancel}>
          取消
        </button>
        <button
          type="button"
          className="key-outline"
          disabled={!!busy || !ready}
          onClick={async () => setRejected(!(await connect('test', draft())))}
        >
          {busy === 'test' ? '测试中…' : '测试连接'}
        </button>
        <button className="key-save" aria-describedby={storageId} disabled={!!busy || !ready || rejected}>
          {busy === 'save' ? '保存中…' : '保存密钥'}
        </button>
      </div>
    </form>
  )
}

const connectionLabels = {
  untested: ['未测', '本次打开设置后尚未测试当前密钥的连接'],
  connected: ['已连通', '本次成功读取模型列表，余额和实际调用权限仍需确认'],
  partial: ['有缺项', '已连通，服务商的列表未列出全部候选模型'],
  failed: ['待重试', '上次连接测试未通过，请检查服务或网络后重试'],
}

function KeyState({ meta, id, connection }) {
  const locked = meta.deferred
  const state = meta.invalid ? 'invalid' : locked ? 'pending' : !meta.enabled ? 'missing' :
    meta.source === 'memory' ? 'temporary' : meta.source === 'keychain' ? 'saved' : 'configured'
  const label = {
    invalid: '需更新', pending: '待授权', missing: '未配置',
    temporary: '本次有效', saved: '已保存', configured: '已配置',
  }[state]
  const source = { env: '环境变量', memory: '服务内存', keychain: meta.storeLabel || '系统凭据库' }[
    meta.source
  ]
  return (
    <div className="key-state" id={id} data-state={state}
      data-ok={meta.enabled && !locked && !meta.invalid} title={source}>
      <div className="key-condition">
        <span>{label}</span>
        {connection && <span className="key-connection" data-connection={connection}
          title={connectionLabels[connection][1]} aria-label={connectionLabels[connection][1]}>
          {connectionLabels[connection][0]}
        </span>}
      </div>
      {meta.enabled && (meta.tail ? <code>•••• {meta.tail.slice(-4)}</code> : <span>{source}</span>)}
    </div>
  )
}

export function KeySettings({ status, initial, update }) {
  // A repair opens an empty form for the affected account only.
  const [editing, edit] = useState(() => {
    const item = status.credentials[initial]
    return managed || !item || (item.enabled && !item.invalid) ? null : initial
  })
  const [busy, wait] = useState(null)
  const [feedback, show] = useState(null)
  const [receipts, setReceipts] = useState({})
  const connecting = useRef(null)
  React.useLayoutEffect(() => () => {
    connecting.current?.abort()
    connecting.current = null
  }, [])
  const triggers = useRef({})
  const prefix = React.useId()
  const defaults = routeDefaults(status)
  const rows = Object.keys(services).map((id) => ({ id, usage: assignments(id, defaults) }))
  const primary = rows.filter((row) => row.usage)
  const other = rows.filter((row) => !row.usage)
  // A locked profile has no usable routes yet. Honor manual expansion or
  // collapse across refreshes, otherwise follow the available defaults.
  const [expandedChoice, expand] = useState(null)
  const expanded = expandedChoice ?? (primary.length < 3 || other.some(({ id }) => id === initial))
  const { loaded, waiting } = keyReadiness(status, primary.map(row => row.id))

  useEffect(() => {
    if (initial) triggers.current[initial]?.focus()
  }, [initial])

  function finish(id) {
    edit(null)
    requestAnimationFrame(() => triggers.current[id]?.focus({ preventScroll: true }))
  }
  async function connect(id, action, draft) {
    if (busy || connecting.current) return
    const job = new AbortController()
    connecting.current = job
    wait({ id, action })
    show(null)
    const saveReceipt = result => {
      if (action !== 'test' || draft) return
      const receipt = connectionReceipt(status, id, result, draft)
      setReceipts(old => ({ ...old, [id]: receipt }))
    }
    try {
      // Let a submitted write report its new version even if this panel closes.
      const next = await api('credentials', { provider: id, action, ...draft },
        action === 'test' ? job.signal : undefined, status)
      if (job.signal.aborted) return false
      if (action === 'test') saveReceipt(next)
      else setReceipts(old => ({ ...old, [id]: undefined }))
      update(next)
      if (action !== 'test') finish(id)
      if (action === 'remove') expand(true)
      const text =
        action === 'test'
          ? (draft ? '新密钥测试通过，尚未保存。' : '连接测试通过。') +
            '仅核对模型列表，未验证余额和实际调用权限。'
          : action === 'save'
            ? draft.persist
              ? '密钥已保存，下次请求生效。'
              : '已切换临时密钥，重启服务后失效。'
            : next.credentials[id].enabled
              ? '已移除，已恢复原有配置。'
              : '密钥已移除。'
      show({ id, identity: keyIdentity(next.accountVersion, id), ok: true, text, checks: next.checks })
      return true
    } catch (e) {
      if (job.signal.aborted) return false
      saveReceipt()
      show({
        id,
        identity: keyIdentity(status.accountVersion, id),
        text: action === 'test' && draft ? e.message + '。新密钥未保存，请修改后再试或重新测试。' : e.message,
      })
      return false
    } finally {
      if (connecting.current === job) {
        connecting.current = null
        wait(null)
      }
    }
  }

  function row({ id, usage }) {
    const meta = status.credentials[id]
    const identity = keyIdentity(status.accountVersion, id)
    const Icon = services[id].icon
    const serviceId = prefix + '-' + id
    const stateId = serviceId + '-state'
    const describedBy = serviceId + ' ' + stateId
    const active = editing === id
    return (
      <div className="key-row" data-provider={id} role="group" aria-label={vendors[id]} key={id}>
        <div className="key-summary">
          <div className="key-identity">
            <span className="key-mark">
              <Icon size={21} strokeWidth={1.9} />
            </span>
            <div>
              <strong id={serviceId}>{vendors[id]}</strong>
              <span>{usage || services[id].usage}</span>
            </div>
          </div>
          <KeyState meta={meta} id={stateId} connection={busy?.id === id ? undefined : connectionState(status, id, receipts[id])} />
          {!active && (
            <div className="key-controls">
              {meta.enabled && (
                <button aria-describedby={describedBy} disabled={!!busy} onClick={() => connect(id, 'test')}>
                  {busy?.id === id ? '测试中…' :
                    status.keyPreparation && meta.deferred ? '授权并测试连接' : '测试连接'}
                </button>
              )}
              {!managed && (
                <button
                  className={meta.enabled ? 'key-outline' : 'key-save'}
                  aria-describedby={describedBy}
                  ref={(el) => {
                    triggers.current[id] = el
                  }}
                  disabled={!!busy}
                  onClick={() => {
                    show(null)
                    edit(id)
                  }}
                >
                  {meta.enabled ? '替换密钥' : '配置密钥'}
                </button>
              )}
            </div>
          )}
        </div>
        {active && (
          <KeyForm
            key={identity}
            id={id}
            meta={meta}
            busy={busy?.action}
            clear={() => show(null)}
            cancel={() => {
              show(null)
              finish(id)
            }}
            connect={(action, draft) => connect(id, action, draft)}
          />
        )}
        {feedback?.id === id && feedback.identity === identity && (
          <div role="status" aria-atomic="true" className={feedback.ok ? 'ai-ok' : 'ai-error'}>
            {feedback.text}
            {!!feedback.checks?.length && (
              <div className="check-list">
                {feedback.checks.map((c) => (
                  <span className={c.listed ? 'listed' : ''} key={c.label}>
                    {c.label} · {c.listed ? '已列出' : '未列出'}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    )
  }
  if (status.desktopProfile && status.desktopProfile !== 'ready')
    return <ProfileAccess status={status} update={update} />
  return (
    <div className="key-hub">
      {!busy && !editing && <KeyPreparation status={status} ids={primary.map(row => row.id)} update={update} />}
      {!!primary.length && (
        <>
          <div className="key-heading">
            <h3>默认模型使用的密钥</h3>
            <div>
              <span>{waiting ? '已载入' : '已配置'} {loaded} / {primary.length}</span>
              {waiting > 0 && <span className="key-waiting"> · {waiting} 项待授权</span>}
            </div>
          </div>
          <div className="key-list">{primary.map(row)}</div>
        </>
      )}
      {!!other.length && (
        <>
          <button
            className="key-more"
            aria-expanded={expanded}
            aria-label="其他服务"
            disabled={!!busy}
            onClick={() => {
              if (other.some(({ id }) => id === editing)) {
                edit(null)
                show(null)
              }
              expand(!expanded)
            }}
          >
            <ChevronDown size={15} />
            其他服务
            <span>{other.map(({ id }) => vendors[id]).join('、')}</span>
          </button>
          {expanded && <div className="key-list">{other.map(row)}</div>}
        </>
      )}
      <div className="key-privacy">
        <ShieldCheck size={16} />
        {managed ? '密钥由 Railway 管理，请在服务端更换。' : '密钥由本机服务保管，投影和手机遥控端均不显示。'}
      </div>
      <div className="key-build">
        {build ? (
          <>
            {build.trial ? '织语试用版' : build.code ? '织语正式版' : '织语桌面版'} {build.version}
            {build.code && <span>构建 {build.code}</span>}
          </>
        ) : isDesktop ? '织语桌面版' : managed ? '织语网页版 · 云端服务' : '织语网页版 · 本机服务'}
      </div>
    </div>
  )
}

const accessIcons = {
  ready: ShieldCheck, pending: KeyRound, locked: LockKeyhole, busy: LoaderCircle,
  paused: CirclePause, changed: RefreshCw, invalid: TriangleAlert,
}

// Scope errors and declined prompts need distinct guidance. An unrecognised
// failure must never be styled as a success or attributed to the user.
function warningState(text) {
  if (/^服务(?:配置|账号)已变更/.test(text)) return 'changed'
  if (/^(?:未获钥匙串授权|未解锁本机配置)/.test(text)) return 'paused'
  return 'invalid'
}

function ProfileAccess({ status, update }) {
  const messageId = React.useId()
  const [busy, setBusy] = useState(false)
  const [message, report] = useState('')
  const current = useRef(null)
  const locked = status.desktopProfile === 'locked'
  React.useLayoutEffect(() => {
    setBusy(false)
    report('')
    return () => {
      current.current?.abort()
      current.current = null
    }
  }, [status.accountVersion, locked])
  const alternative = status.whisper ? '也可选本机听写。' : '也可粘贴文字生成画布。'
  async function unlock() {
    if (!locked || busy || current.current) return
    const job = new AbortController()
    current.current = job
    report('')
    setBusy(true)
    try {
      await api('stage-keys', { provider: 'desktop', approved: true }, job.signal, status)
      const next = await api('status', {}, job.signal)
      if (!job.signal.aborted) update(next)
    } catch (error) {
      if (!job.signal.aborted) report(error.message)
    } finally {
      if (current.current === job) {
        current.current = null
        setBusy(false)
      }
    }
  }
  const state = busy ? 'busy' : message ? warningState(message) : locked ? 'locked' : 'invalid'
  const Icon = accessIcons[state]
  return (
    <div className="stage-access" data-state={state}>
      <Icon size={19} aria-hidden="true" />
      <div id={messageId} role="status" aria-live="polite" aria-atomic="true">
        <strong>{busy ? '正在解锁本机配置' : locked ? 'Mac 钥匙串未解锁' : '本机配置暂不可用'}</strong>
        <small>{busy ? '请在系统窗口确认，或取消本次解锁。' : message || (locked
          ? '解锁后可载入已保存的服务。' + alternative
          : '已保留原配置，请检查钥匙串和应用安装。' + alternative)}</small>
      </div>
      {locked && <button type="button" aria-describedby={messageId} disabled={busy} onClick={unlock}>
        {busy ? '请在 Mac 上确认' : '解锁本机配置'}
      </button>}
    </div>
  )
}

// Sessions can consume only credentials that the host has already prepared.
// Choosing a provider here never confirms an upload or spends a model call.
export function KeyPreparation({ status, ids, update, compact = false, reveal, onRepair }) {
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState(null)
  const current = useRef(null)
  const message = useRef(null)
  const messageId = React.useId()
  const preparedHere = useRef(false)
  const { services, pending, invalid, permission } = preparationState(status, ids)
  const active = currentPreparationNotice(notice, status, permission)
  const stopped = active?.removed || active?.replaced
  const needsUpdate = !stopped && invalid.length > 0
  const warning = active?.text || ''
  useEffect(() => {
    setNotice(value => currentPreparationNotice(value, status, permission))
    setBusy('')
    return () => {
      current.current?.abort()
      current.current = null
    }
  }, [permission])
  useEffect(() => {
    if (pending.length || !preparedHere.current) return
    preparedHere.current = false
    const label = message.current
    if (!label || !services.length || document.activeElement !== document.body) return
    // Stay put if the presenter has moved on. When the button disappears,
    // leave keyboard focus on the result, never on the microphone action.
    const box = label.getBoundingClientRect()
    if (box.bottom <= 0 || box.top >= window.innerHeight) return
    label.focus({ preventScroll: true })
    reveal?.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [pending.length, services.length, reveal])
  if (status?.desktopProfile && status.desktopProfile !== 'ready')
    return <ProfileAccess status={status} update={next => {
      preparedHere.current = next.desktopProfile === 'ready'
      update(next)
    }} />
  if (!services.length && !stopped) return null
  const desktop = status?.desktopProfile === 'ready'
  async function prepare() {
    if (current.current || stopped || !pending.length) return
    const job = new AbortController()
    current.current = job
    preparedHere.current = false
    let failure = ''
    setNotice(null)
    try {
      for (const provider of desktop ? pending.slice(0, 1) : pending) {
        if (job.signal.aborted) return
        setBusy(provider)
        await api('stage-keys', { provider, approved: true }, job.signal, status)
      }
    } catch (error) {
      if (!job.signal.aborted) {
        failure = error.message || '未完成授权，可重新准备。'
        setNotice({ permission, text: failure })
      }
    } finally {
      if (!job.signal.aborted) {
        try {
          const next = await api('status', {}, job.signal)
          if (!job.signal.aborted) {
            const result = preparationResult(status, next, ids, failure)
            preparedHere.current = result.prepared
            setNotice(result.notice)
            update(next)
          }
        } catch {
          if (!job.signal.aborted) setNotice({ permission, text: '状态未刷新，请重新打开模型设置。' })
        }
      }
      if (current.current === job) {
        current.current = null
        setBusy('')
      }
    }
  }
  const subjects = stopped || (busy ? [busy] : needsUpdate ? invalid : pending.length ? pending : services)
  const list = subjects.map(id => vendors[id]).join('、')
  const appName = status.runtime === 'trial' ? '织语试用版' : '织语'
  const state = stopped ? 'changed' : busy ? 'busy' : needsUpdate ? 'invalid' : warning ? warningState(warning) :
    pending.length ? 'pending' : 'ready'
  const Icon = accessIcons[state]
  const title = stopped ? '已停止准备' : busy ? (desktop ? '正在授权' : '正在准备 ' + (pending.indexOf(busy) + 1) + ' / ' + pending.length) :
    needsUpdate ? '请核对已保存的密钥' : state === 'changed' ? '请重新确认' : state === 'paused' ? '授权已暂停' :
    warning ? '未完成准备' : pending.length ? '待授权' : desktop ? '已自动载入' : '本次打开期间已就绪'
  return (
    <div className="stage-access" data-state={state} data-ready={state === 'ready'} data-compact={compact}>
      <Icon size={19} aria-hidden="true" />
      <div id={messageId} ref={message} tabIndex={-1} role="status" aria-live="polite" aria-atomic="true">
        <strong>{title} · {list}</strong>
        {needsUpdate && !busy ? (
          <small>这项配置不完整，已停止准备。{onRepair ? '替换时会保留其他服务。' : '请选择下方对应的「替换密钥」。'}</small>
        ) : busy ? <small>请在系统窗口确认，或取消本次授权。</small> :
          warning ? <small>{warning}</small> : pending.length ? (
          desktop ? <small>旧密钥逐项确认。本次只保存{vendors[pending[0]]}，不调用模型。</small> :
          status.localWebKeys ? <small>只读本机钥匙串，不调用模型。仅在你刚启动的本地网页中按需授权，请勿长期信任通用运行程序。</small> :
          <small>只读本机钥匙串，不调用模型。首次可能逐项询问，认准「{appName}」后可选「始终允许」。</small>
        ) : !compact && <small>可逐项测试连接。余额和调用权限请向服务商确认。</small>}
      </div>
      {needsUpdate && onRepair && !busy && (
        <button type="button" aria-describedby={messageId} onClick={() => onRepair(invalid[0])} aria-haspopup="dialog">
          更新{vendors[invalid[0]]}
        </button>
      )}
      {!stopped && pending.length > 0 && (!needsUpdate || (!desktop && !onRepair)) && <button type="button" aria-describedby={messageId} disabled={!!busy} onClick={prepare}>
        {busy ? '请在 Mac 上确认' : desktop ? '授权并保存 ' + vendors[pending[0]] : '一键准备'}
      </button>}
    </div>
  )
}
