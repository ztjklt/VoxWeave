import React, { useState } from 'react'
import { CheckCheck, ChevronRight, Clock3, ListChecks, LockKeyhole, Mic, PenLine, Image, Monitor, X } from 'lucide-react'
import { isCloud, routes, serviceName, isDesktop } from './ai.js'
import { imageLimitLabel } from './imageLimits.js'
import { imageProviderName, photoChoice, photoModeLabel } from './artProvider.js'
import { ModalLayer } from './ModalLayer.jsx'
import { BudgetPicker } from './LiveBudget.jsx'
import { termPreview, liveTermState, openingFields } from './launchReview.js'
import './launchReview.css'

function Entry({ icon: Icon, label, value, children }) {
  return (
    <div className="lc-row">
      <div><Icon size={16} aria-hidden="true"/>{label}</div>
      <div><strong>{value}</strong>{children}</div>
    </div>
  )
}

function Omissions({ items }) {
  if (!items.length) return null
  return (
    <details className="lc-skip">
      <summary>未送入专名列表 · {items.length} 项</summary>
      <ul>{items.map(({ term, reason }, i) => <li key={i}>{term} · {reason}</li>)}</ul>
    </details>
  )
}

function Withheld({ count, removed = 0 }) {
  if (!count && !removed) return null
  return <p className="lc-withheld">
    {!!removed && <>已撤下 {removed} 项。旧热词在连接结束前仍可能影响识别，已发出的内容无法收回。</>}
    {!!count && <>已排除 {count} 项受限内容，不随专名发送。</>}
  </p>
}

export function ServiceChange({ changes, accept }) {
  if (!changes.length) return null
  return <div className="lc-change" role="alert">
    <span>{changes.map(({ task, before }) => routes[task].options[before] || '原服务').join('、')} 暂不可用。请确认本次选择，或在模型设置中修改。</span>
    <button type="button" onClick={accept}>本次使用 {changes.map(({ task, after }) =>
      routes[task].options[after] || '本地提纲').join('、')}</button>
  </div>
}

const build = import.meta.url.match(/\/[^/]*-([\w-]{6,})\.js(?:$|\?)/)?.[1]
const names = values => values.join('、') || '无'
const voiceLimits = {
  aliyun: '百炼最多 24 项、共 160 字。15 字以内可作即时热词，较长的只作文字提示。',
  openai: 'OpenAI 文字提示最多 24 项、共 160 字，其中前 20 项还会放入关键词字段。',
  gemini: 'Gemini 按段转写，使用文字提示，最多 24 项、共 160 字。',
  whisper: '本机 Whisper 文字提示最多 24 项、共 160 字。',
}
function FieldDetails({ art, status, mode, title, text, speech, writer, explore }) {
  const fields = openingFields(art, { mode, title, text, speech, writer, explore })
  const service = speech === 'whisper-speakers' ? 'whisper' : speech
  const other = Object.keys(voiceLimits).filter(key => key !== service && status?.[key] &&
    (mode !== 'file' || ['aliyun', 'whisper'].includes(key)))
  return <details className="lc-fields">
    <summary>查看逐项发送范围</summary>
    {voiceLimits[service] && <>
      <h3>听写</h3>
      <p>{voiceLimits[service]} 手填优先，每项最多 24 字。</p>
      {isCloud(speech) && <p>{mode === 'file' ? '录音内容' : '实时音频'}和文字提示送至 {serviceName(speech)}。
        提示可随讲话更新，来源包括选中的专名与读音、最近 3 段公开发言和最多 12 个公开话题。</p>}
      <p>开场文字提示 · {names(fields.terms)}</p>
      {service === 'aliyun' && <p>首次连接即时热词 · {names(fields.hotwords)}</p>}
      {service === 'openai' && <p>首次连接关键词 · {names(fields.keywords)}</p>}
      {!!fields.omitted && <p>已排除 {fields.omitted} 项，未发送。</p>}
      {!!other.length && <details>
        <summary>其他语音服务的限制</summary>
        <p>换服务需要重新确认。本场不会自动切换。</p>
        {other.map(key => <p key={key}>{voiceLimits[key]}</p>)}
      </details>}
    </>}
    <h3>观点与资料</h3>
    {isCloud(writer) ? <>
      {mode === 'text' ? fields.text ? <>
        <p>送至 {serviceName(writer)}。标题 · {fields.title || '未填写'}</p>
        <details><summary>已筛选的公开原文 · {fields.text.length} 字</summary><pre>{fields.text}</pre></details>
      </> : <p>当前没有需要发送的公开原文。</p> :
        <p>送至 {serviceName(writer)}。标题 · {fields.title}。{mode === 'file'
          ? '按段整理公开的转写文字，文件名留在本机。'
          : '按需发送公开定稿、对应段号、话题编号、已有标题和要点。'}</p>}
      {fields.topicWords && <p>只有在公开原话中也出现的专名和共享章节用词才会一同送出。共享章节序号 · {names(fields.chapters)}</p>}
    </> : <p>本机整理观点，不自动外发提纲。</p>}
    <p>文档全文、讲者备注、别名和原图不会随实时整理发送。单独点击资料摘要时，才把勾选的章节正文送给 DeepSeek。</p>
    <h3>图片与导出</h3>
    {art.prepared && <p>可自动展示的原图序号 · {names(fields.images.map(({ number, region }) =>
      region ? number + '（局部）' : number))}。只在讲到已公开的相关内容时上屏。图片名称和备注留在本机。</p>}
    <p>{fields.photos ? '仅将明确的公开实体短语送给 DeepSeek，再用英文短名查 Commons。已安装的核图模型只在本机运行。' +
      (fields.photoMode === 'auto' ? '来源和主体都核对通过才自动补到原处，拿不准就跳过。' : '候选由你确认后上屏。')
      : '没有授权自动检索实景图。'}{fields.drawing
      ? '自动生图已开启，仅将公开主题或物件描述、画风和位置送给 ' + imageProviderName(fields.drawing) + '。'
      : '没有授权自动生成示意图。'}内容不明确时保留文字。</p>
    <p>公开画布和纪要只包含获准的图文及必要署名。讲者本机存档保留原始资料，逐句原文、复听稿和临时稿可另存完整文本。撤销只影响后续使用，已发出的内容或已保存的副本无法收回。</p>
  </details>
}

export function LaunchReview({ art, status, speech, writer, review, animation, changes, limit, onLimit,
  mode = 'voice', title, text, explore }) {
  const [open, setOpen] = useState(false)
  const { terms, hotwords, textOnly, excluded } = termPreview(art.hints, art.exceeded)
  const voice = speech && speech !== 'local'
  const fun = speech === 'aliyun'
  const fill = art.options.startFill
  const { photos, photoMode } = photoChoice(fill)
  const drawing = fill?.grant?.provider
  const cloud = isCloud(speech) || isCloud(writer) || fill?.photos || drawing ||
    (voice && (status?.asrAI || (animation && status?.animationAI)))
  const runtime = status?.runtime === 'trial' ? '桌面试用版' : isDesktop ? '桌面版' :
    status?.runtime === 'web' ? '网页版' : import.meta.env?.DEV ? '开发版' : '本地版'
  const disclosure = [
    voice && animation && status?.animationAI && '公开发言送云端编排动画',
    voice && status?.asrAI && '疑似同音词送云端消歧',
    review && (writer === 'deepseek' ? '按需使用 DeepSeek V4 Pro 复核' : '含按需云端复核'),
  ].filter(Boolean)
  return <>
    <button type="button" className="lc-open" aria-label="本场检查" title="本场检查" aria-haspopup="dialog"
      onClick={() => setOpen(true)}>
      <ListChecks size={16}/><span>本场检查</span>
    </button>
    {open && <ModalLayer label="本场检查" close={() => setOpen(false)} className="veil lc-veil">
      <section className="lc-sheet">
        <header>
          <div>
            <h2>本场检查</h2>
            <small>织语 · {runtime}{build ? ' · ' + build : ''}</small>
          </div>
          <button type="button" data-initial-focus="" aria-label="关闭本场检查" onClick={() => setOpen(false)}><X size={20}/></button>
        </header>
        <div className="lc-scroll" tabIndex={0}>
          {!!changes.length && <p className="lc-warn">原选服务暂不可用。以下为候选配置，确认前不会启动。</p>}
          <Entry icon={Mic} label="输入" value={routes.speech.options[speech] || '等待读取语音配置'}>
            {voice && <p>{isCloud(speech) ? '音频、专名及近期公开上下文交给 ' + serviceName(speech) + '。' : '在本机听写。'}
              {speech === 'whisper-speakers' ? '按声音粗分说话人。' : '不区分说话人。'}</p>}
            {!voice && speech === 'local' && <p>文字输入不启动收音。</p>}
            {voice && (!!terms.length || !!excluded.length || !!art.withheld) && <div className="lc-terms">
              {fun ? <>
                <p>预计即时热词 {hotwords.length} 项{hotwords.length ? ' · ' + hotwords.join('、') : ''}</p>
                {!!textOnly.length && <p>超过 15 字，仅作文字提示 · {textOnly.join('、')}</p>}
              </> : !!terms.length && <p>本场专名 · {terms.join('、')}</p>}
              <Withheld count={art.withheld}/>
              <Omissions items={excluded}/>
              <small>手填优先，共 24 项、160 字，输入上限 600 字。{fun && '每个即时热词最多 15 字。'}</small>
            </div>}
          </Entry>
          <Entry icon={PenLine} label="观点" value={routes.writer.options[writer] || '本地提纲'}>
            <p>{isCloud(writer) ? '仅将获准的公开内容送至 ' + serviceName(writer) + '。' : '观点在本机整理。'}
              {!!disclosure.length && disclosure.join('，') + '。'}</p>
            {voice && writer === 'deepseek' && onLimit && <BudgetPicker limit={limit} change={onLimit}/>}
          </Entry>
          <Entry icon={Image} label="画面" value={art.prepared ? art.automatic + ' 张原图可自动展示' : art.options.autoArt === false ? '自动配图已关闭' : '本地素材'}>
            <p>{photos ? 'DeepSeek 搜实景' + imageLimitLabel(fill.photoLimit) + '，' + photoModeLabel(photoMode) : '自动搜图已关'} · {drawing
              ? imageProviderName(drawing) + ' 生图' + imageLimitLabel(fill.limit)
              : '自动生图已关'}</p>
            {fill && <p>按量计费。可在{art.prepared ? '「备用文档」的「原位补图」' : '「即兴配图」'}中分别调整或关闭。</p>}
          </Entry>
          <Entry icon={Monitor} label="投影" value={window.screen?.isExtended === true ? '系统检测到扩展屏' :
            window.screen?.isExtended === false ? '未检测到扩展屏' : '屏幕数量待确认'}>
            <p>开讲后可打开观众窗口。投影是否可读，需在现场确认。</p>
          </Entry>
          <FieldDetails {...{ art, status, mode, title, text, speech, writer, explore }}/>
        </div>
        <footer><LockKeyhole size={15}/><span>{cloud ? '本场可能计费。' : '当前选项仅在本机处理。'}检查不会发起模型调用。密钥能否使用以实际连接为准。</span></footer>
      </section>
    </ModalLayer>}
  </>
}

export function LiveTerms({ run, hints, update, compact = false, withheld = 0, exceeded = [] }) {
  const [show, toggle] = useState(false)
  const ss = liveTermState(hints, run, exceeded)
  const changed = !!(ss.pending.length || ss.removed)
  const visible = !!(ss.connected && (ss.active.length || ss.textOnly.length || ss.waiting.length ||
    changed || withheld || ss.excluded.length || run.switching))
  // Clearing all terms can unmount the modal without an explicit close.
  // A later grant must not reopen its contents for the presenter.
  React.useLayoutEffect(() => {
    if (!visible || !compact) toggle(false)
  }, [visible, compact])
  if (!visible) return null
  const blocked = !changed && !ss.active.length && !ss.textOnly.length && !ss.waiting.length &&
    !!(withheld || ss.excluded.length)
  const waiting = !!ss.waiting.length
  const Indicator = run.switching || changed || waiting ? Clock3 : blocked ? LockKeyhole : CheckCheck
  const title = run.switching ? '正在更新热词' : changed ? '热词待更新' : blocked ? '专名受限' :
    waiting ? '文字提示待发' : ss.active.length ? '即时热词' : '文字提示'
  const receipts = [
    ss.active.length && '已送即时热词 ' + ss.active.length + ' 项',
    ss.textOnly.length && (changed ? '文字提示已送 ' : '仅作文字提示 ') + ss.textOnly.length + ' 项',
    ss.waiting.length && '文字提示待发 ' + ss.waiting.length + ' 项',
    changed && '热词待更新',
  ].filter(Boolean)
  const summary = run.switching ? '正在更新热词' :
    ss.removed ? '旧热词 ' + ss.removed + ' 项待更新' :
    blocked ? '当前没有可发送的专名' : receipts.join(' · ')
  // A short name can already be in the text prompt while its instant
  // hotword is waiting for a new task. Show both states on one line.
  const pending = run.switching ? '热词切换中' : '热词待更新'
  const groups = [
    ['已送即时热词', ss.active],
    ['仅作文字提示', ss.textOnly.filter(word => !ss.pending.includes(word))],
    ['文字提示待发', ss.waiting.filter(word => !ss.pending.includes(word))],
    ['文字提示已送，' + pending, ss.textOnly.filter(word => ss.pending.includes(word))],
    ['文字提示待发，' + pending, ss.waiting.filter(word => ss.pending.includes(word))],
  ].filter(([, list]) => list.length)
  const body = <div className="lc-live-body">
      {!!groups.length && <p className="lc-receipts">{groups.map(([label, list]) =>
        <span key={label}>{label} · <strong>{list.join('、')}</strong></span>)}</p>}
      <Withheld count={withheld} removed={ss.removed}/>
      <Omissions items={ss.excluded}/>
      {changed && !run.switching && <>
        <p>可等下次收音。现在更新会新开一段百炼听写，<strong className="lc-charge">按量计费</strong>，不保证识别准确。</p>
        <p>请说完一句再切换。收音继续，声音暂存本机。若失败可能漏字，不会自动重发。</p>
      </>}
      {(changed || run.switching) && <button type="button" disabled={run.switching} onClick={update}>
        {run.switching ? '正在切换…' : '保持收音并更新热词'}
      </button>}
      {(run.switching || !changed) && <small role="status">{run.switching ?
        '等待新一段听写就绪，声音暂存在本机。百炼按量计费。' :
        blocked || waiting ? '听写已连接。' : '连接已建立。已送出不保证识别准确。'}</small>}
    </div>
  if (!compact) return (
    <details className="lc-live" data-changed={changed}>
      <summary><Indicator size={15}/>百炼 · {summary}<ChevronRight size={15}/></summary>
      {body}
    </details>
  )
  return <>
    <button className="action lc-vocabulary" type="button" onClick={() => toggle(true)}
      title={title} aria-label={title} data-changed={changed} aria-haspopup="dialog">
      <Mic size={15}/><span>{changed || run.switching || waiting || !ss.active.length ? title : '热词 ' + ss.active.length}</span>
    </button>
    {show && <ModalLayer label="本场热词" close={() => toggle(false)} className="veil lc-veil">
      <section className="lc-sheet">
        <header>
          <div><h2>本场热词</h2><small>百炼 · {summary}</small></div>
          <button type="button" data-initial-focus="" aria-label="关闭本场热词" onClick={() => toggle(false)}><X size={18}/></button>
        </header>
        <div className="lc-scroll" tabIndex={0}>{body}</div>
      </section>
    </ModalLayer>}
  </>
}
