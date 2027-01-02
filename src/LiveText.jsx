import React, { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { inputAction, inputNotice } from './inputStartup.js'
import { presenterHold } from './presenterHold.js'
import { alternativeReadings, gapNotice, shortReading } from './captureReview.js'
import { FillEditor, FillNote } from './GapFill.jsx'
import {
  AudioLines,
  Bookmark,
  Images,
  ArrowDown,
  Check,
  ChevronRight,
  Copy,
  Download,
  FileText,
  ListTree,
  Mic,
  NotebookPen,
  PanelRight,
  Square,
  X,
} from 'lucide-react'
import { clockLabel, speakerReviewLabel, transcriptSpeaker, transcriptText } from './listen'
import { transcriptTopics } from './publicReport.js'
import { downloadFile } from './sessions'
import { ModalLayer } from './ModalLayer.jsx'
import { textTransferNotice } from './textTransfer.js'
import './listening.css'

// The two headings remount when switching between reading and proofreading.
// Their placement belongs to the open window, not to the selected transcript.
export const TranscriptDock = React.createContext(null)

export function TranscriptHeading({ reading, switchView, close }) {
  const placement = React.useContext(TranscriptDock)
  const title = reading ? '实时转写' : '现场记录'
  return (
    <div className="side-title transcript-title">
      <h2>
        {reading ? <AudioLines size={19} /> : <FileText size={18} />}
        {title}
      </h2>
      <button
        className="to-notes"
        aria-label={reading ? '现场记录' : '返回实时转写'}
        title={reading ? '校对原文、补充发言和编辑提纲' : '返回实时转写'}
        onClick={(event) => {
          event.currentTarget.closest('.transcript-window')?.focus({ preventScroll: true })
          switchView()
        }}
      >
        {reading ? '现场记录' : '实时转写'}
        <ChevronRight size={14} />
      </button>
      {placement && (
        <button
          className="tool transcript-dock"
          title={placement.beside ? '恢复浮窗' : '并排显示，给画布留出空间'}
          aria-label="并排显示"
          aria-pressed={placement.beside}
          onClick={() => placement.dock(!placement.beside)}
        >
          <PanelRight size={16} />
        </button>
      )}
      <button
        className="tool"
        aria-label={'关闭' + title}
        aria-keyshortcuts="Escape"
        title="收起浮窗"
        onClick={close}
      >
        <X />
      </button>
    </div>
  )
}

export function MinutesButton({ open, available, primary }) {
  return (
    <button
      className={primary ? 'confirm' : 'live-minutes'}
      aria-label="会议纪要"
      title={available ? '从已定稿的发言或提纲整理会议纪要' : '有发言或提纲后即可整理会议纪要'}
      disabled={!available}
      onClick={open}
    >
      <NotebookPen size={16} />
      会议纪要
    </button>
  )
}

const names = { original: '逐句原文', outline: '要点速览', reviews: '长段复听' }
const engines = {
  openai: 'OpenAI',
  aliyun: 'Fun-ASR',
  whisper: 'Whisper',
  'whisper-speakers': 'Whisper',
  gemini: 'Gemini',
}

// Incoming syllables only change the draft, not the completed rows.
const Utterance = memo(function Utterance({ row, number, speech, pinRow, marked, replacing, hold, reviewTime, short, copyReading, chooseOriginal, fill }) {
  const { at, to, text, captionCheck, heard } = row
  const speaker = transcriptSpeaker(row)
  const reason = speakerReviewLabel(row.speakerReview)
  const single = short && copyReading && shortReading(row)
  const readings = single ? [single] : copyReading && alternativeReadings(row)
  return (
    <article data-review-target={reviewTime ? true : undefined} tabIndex={reviewTime ? -1 : undefined}>
      {fill && readings && <FillEditor choices={readings} fill={fill} />}
      <div>
        <time>{reviewTime || (at ? (to ? at + ' – ' + to : at) : '第 ' + number + ' 段')}</time>
        {speaker && <span>{speaker}{reason && ' · ' + reason}</span>}
        {captionCheck && <span>疑似无关字幕 · 待复核</span>}
        {row.gapReview && <span>{single ? '短句补听 · 仅供核对' : readings ? '听写有分歧 · 待复核' : '听写待复核'}</span>}
        {chooseOriginal && (
          <button className="live-pin" type="button" aria-haspopup="dialog"
            title="打开本场图片列表，选择前不改变画布" onClick={chooseOriginal}>
            <Images size={14} aria-hidden="true" />
            选择原图
          </button>
        )}
        {pinRow && (
          <button
            className="live-pin"
            type="button"
            aria-pressed={marked}
            title={marked ? '取消标记' : '仅标记这一段，停收后核对'}
            aria-label={marked ? '取消第 ' + number + ' 段标记' :
              (replacing ? '改标' : '标记') + '第 ' + number + ' 段，停收后核对'}
            onClick={() => pinRow(row, number - 1)}
          >
            <Bookmark size={13} fill={marked ? 'currentColor' : 'none'} aria-hidden="true" />
            {marked ? '取消标记' : replacing ? '改标此句' : '标记'}
          </button>
        )}
      </div>
      {readings ? (
        <section className="review-readings" aria-label={single ? '这段声音的本机补听' : '同一时段的两种读法'}>
          {readings.map((line, i) => (
            <section key={i} aria-label={single ? '本机补听' : '读法 ' + (i + 1)}>
              <header>
                <strong>{single ? '未加入原文' : '读法 ' + (i + 1)}</strong>
                <button type="button" aria-haspopup="dialog" aria-label={single ? '只复制这句' : '只复制读法 ' + (i + 1)}
                  onClick={() => copyReading(i)}>
                  <Copy size={13} aria-hidden="true" />{single ? '只复制这句' : '只复制这条'}
                </button>
              </header>
              <p>{line}</p>
            </section>
          ))}
        </section>
      ) : <p>{text}</p>}
      {hold && <small className="live-denial">{hold}</small>}
      {heard && heard !== text && (
        <details className="live-corrected">
          <summary>{speech === 'aliyun' ? '整句复听 · 查看实时原稿' : '专名修正 · 查看原识别'}</summary>
          <p>{heard}</p>
        </details>
      )}
    </article>
  )
})

function Draft({ state, long, checking, partial, playback, spoken, reviewRemaining }) {
  if (state === '收尾中' && reviewRemaining) return (
    <div className="live-draft" role="status" aria-atomic="true">
      <div><i />已停收 · 还在复听 {reviewRemaining} 段</div>
      <p>可以先回看画布。复听完成后再保存。</p>
    </div>
  )
  const opening = inputNotice(state)
  if (opening && !partial && !long && !playback) {
    return (
      <div className="live-draft input-pending" role="status">
        <div>{opening.title}</div>
        <p>{opening.detail}</p>
      </div>
    )
  }
  const importing = state.startsWith('导入') || state === '读取中'
  const label =
    playback ||
    (long
      ? '复听中'
      : checking
        ? '整句复听中'
        : state === '收尾中'
          ? '正在完成最后一句'
          : importing
            ? '识别录音中'
            : partial
              ? '识别中 · 尚未定稿'
              : state.startsWith('正在收音') ? spoken ? '正在听写' : '可以讲话了' : '正在听')
  return (
    <div className="live-draft" role="status">
      <div>
        <i />
        {label}
      </div>
      <p>
        {long
          ? '下一段完成后会出现在这里。'
          : partial ||
            (state === '收尾中'
              ? '正在核对本段发言…'
              : importing
                ? '正在处理录音…'
                : state.startsWith('试跑中')
                  ? '正在听写示例录音…'
                  : state.startsWith('正在收音')
                    ? spoken ? '等待下一句…' : '讲话时若电平没有变化，请检查输入设备。'
                    : '请自然讲话…')}
        <b />
      </p>
    </div>
  )
}

const reviewNotes = {
  waiting: '停收后可查看复听情况。',
  disabled: '未开启长段复听，无法定位复听稿。',
  missing: '没有可用的复听稿覆盖该时段，无法定位。',
  interrupted: '收音中断，无法确认对应的复听稿。',
  ambiguous: '多份复听稿重叠，请在「长段复听」按时间核对。',
  exact: '复听稿未加入逐句原文。',
  group: '复听稿包含相邻发言，请结合时间核对。',
}

function ReviewGap({ gap, active, latest, records }) {
  const multiple = gap.count > 1 && gap.ready
  return (
    <div className="review-gap">
      <div>
        <strong><time>{gap.time}</time></strong>
        {gap.index != null && (
          <button type="button" className="gap-link" onClick={() => gap.inspect()}>
            {active ? '重新定位' : '查看复听稿'}
          </button>
        )}
      </div>
      <span role="status">{gap.short
        ? '本机单独复听了这句话，未上屏。请对照原意核对。'
        : gap.shortened
          ? gapNotice(gap) + (gap.status === 'group' ? '复听稿包含相邻发言。' : '')
          : gapNotice(gap) + reviewNotes[gap.status]}</span>
      {gap.shortened && active && gap.visit?.ticket === gap.ticket && (
        <div className="review-contrast" tabIndex={0} aria-label="逐句定稿对照">
          <strong>逐句定稿 · 第 {gap.recordIndex + 1} 段</strong>　{records[gap.recordIndex]?.text}
        </div>
      )}
      {(multiple || latest) && (
        <div className="review-gap-picker">
          {multiple && (
            <>
              <button type="button" aria-label="上一处" title="上一处" disabled={!gap.previous} onClick={() => gap.inspect(gap.previous)}>
                <ChevronRight size={16} aria-hidden="true" /><span>上一处</span>
              </button>
              <span>{gap.number} / {gap.count}</span>
              <button type="button" aria-label="下一处" title="下一处" disabled={!gap.next} onClick={() => gap.inspect(gap.next)}>
                <ChevronRight size={16} aria-hidden="true" /><span>下一处</span>
              </button>
            </>
          )}
          {latest && <button type="button" aria-label="回到最新" title="回到最新" onClick={latest}>
            <ArrowDown size={16} aria-hidden="true" /><span>回到最新</span>
          </button>}
        </div>
      )}
    </div>
  )
}

function emptyText({ long, summary, demo, manual }) {
  if (long) return ['暂无复听稿', '收音时会在本机重新识别较长的段落。']
  if (summary) return ['暂无要点', '画布整理好的话题和要点会同步到这里。']
  if (demo) return ['等待播放', '播放试讲时，原文会跟着旁白逐句出现。']
  if (manual) return ['暂无发言', '在现场记录中补充发言，就能在这里查看原文。']
  return ['准备好就开讲', '点击下方「开始收音」，这里会连续显示你的发言。']
}

export function LiveText({
  heading,
  gap,
  fills,
  spoken,
  pinning,
  chooseOriginal,
  sourceNotes,
  minutes,
  session,
  hideNames = session.hideNames,
  partial,
  narrating,
  clearDrafts,
  state,
  seconds,
  reviewing,
  reviewRemaining,
  checking,
  toggle,
  recordDisabled,
  meter,
  say,
  warning,
}) {
  const manual = session.speech === 'local'
  const demo = session.voiceDemo && session.showcase
  const onlyOutline = manual && session.writer === 'local' && !session.records.length
  const [mode, setMode] = useState(onlyOutline ? 'outline' : 'original')
  const [pinned, pin] = useState(true)
  const [copied, copiedText] = useState(false)
  const [request, setRequest] = useState(null)
  const [inspecting, locate] = useState(null)
  const [first, showFrom] = useState(0)
  const scroller = useRef()
  const [inserted, selectFill] = useState()
  const lastFill = useRef()
  const removed = useRef(false)
  const anchor = useRef()
  const summary = mode === 'outline'
  const long = mode === 'reviews'
  const topics = useMemo(() => {
    if (!summary) return []
    // Old archives can contain an outline computed before an attribution
    // was challenged. Apply the same source check on view, copy and save.
    return transcriptTopics(session, hideNames)
  }, [summary, session, hideNames])
  const rows = summary ? topics : long ? session.reviews || [] : session.records
  const from = pinned ? Math.max(0, rows.length - 80) : first
  const drafts = mode === 'original' ? session.interruptedDrafts || [] : []
  const tail = rows.at(-1)?.text
  const recording = state.startsWith('正在收音')
  const opening = inputNotice(state)
  const active = !!state
  const pending = !summary && (long ? active && reviewing : active || (demo && !!partial))
  const engine = demo
    ? session.writer === 'excerpt'
      ? '历史听写'
      : '模拟转写'
    : manual
      ? onlyOutline
        ? '手写提纲'
        : '文字输入'
      : engines[session.speech]
  const status = state || (demo || manual ? session.title : session.records.length || spoken ? '已停止' : '等待收音')
  const [emptyTitle, emptyDescription] = spoken && !active && !summary && !long
    ? ['暂无定稿', '只有完成听写的原话会出现在这里。']
    : emptyText({ long, summary, demo, manual })
  const name = names[mode]
  // Approval only covers the displayed revision. A late final, a new
  // session or a change of audience permissions requires a new action.
  useLayoutEffect(() => {
    setRequest(null)
  }, [mode, session.id, session.title, session.records, session.reviews, session.interruptedDrafts,
    session.spokenEdits, session.hideNames, session.desk?.hideNames, hideNames])
  const target = long && inspecting && inspecting === gap?.visit ? gap.index : null
  const exact = target != null && !active && (gap.conflict || gap.short) && gap.status === 'exact'
  // Selecting a reading never approves exporting the whole review.
  // Recheck the visit, row identity and exact wording on confirmation.
  async function transfer(action, approved = false, reading) {
    const copying = action === 'copy'
    const draft = action === 'drafts'
    const row = exact && rows[target]
    const single = !!row && gap.short === true
    const line = reading == null ? null : single
      ? (reading === 0 ? shortReading(row) : undefined)
      : alternativeReadings(row)?.[reading]
    const batch = draft ? drafts : rows
    if (reading != null && (!copying || !line || ![0, 1].includes(reading))) return setRequest(null)
    if (!batch.length) return setRequest(null)
    const notice = textTransferNotice(session, draft ? 'drafts' : mode, hideNames, copying)
    if (approved && (request?.action !== action || request.notice !== notice || request.reading !== reading ||
        (line && (request.visit !== gap.visit || request.row !== row || request.line !== line)))) return setRequest(null)
    if (!approved && (notice || line)) {
      const label = line
        ? (single ? '只复制这句' : '只复制读法 ' + (reading + 1))
        : (copying ? '复制' : '保存') + (draft ? '临时稿' : name)
      setRequest({ action, label, notice, copying, ...(line ? { reading, row, line, visit: gap.visit } : {}) })
      return
    }
    setRequest(null)
    if (copying) {
      try {
        await navigator.clipboard.writeText(line ?? transcriptText(batch))
        if (line) say((single ? '已复制这句' : '已复制读法 ' + (reading + 1)) + '，原文和画布未改动')
        else copiedText(true)
      } catch {
        say(line ? '复制失败，请手动选取这条读法' : '复制失败，请导出文字')
      }
    } else {
      downloadFile(
        session.title + ' · ' + (draft ? '未定稿' : name) + '.txt',
        new Blob([transcriptText(batch)], { type: 'text/plain;charset=utf-8' }),
      )
    }
  }
  function follow() {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }
  useLayoutEffect(() => {
    if (!pinned) return
    const resize = new ResizeObserver(follow)
    resize.observe(scroller.current)
    return () => resize.disconnect()
  }, [pinned])
  useLayoutEffect(() => {
    const el = scroller.current
    if (anchor.current != null) {
      el.scrollTop += el.scrollHeight - anchor.current
      anchor.current = null
    } else if (pinned) follow()
  }, [rows.length, tail, partial, pinned, mode, first, state])
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => copiedText(false), 1800)
    return () => clearTimeout(timer)
  }, [copied])
  function toggleTab(next) {
    locate(null)
    setMode(next)
    pin(true)
    showFrom(0)
    copiedText(false)
  }
  function commitFill(edit, text) {
    const note = fills?.commit(edit, text)
    if (!note) return false
    locateFill(note)
    return true
  }
  function locateFill(note) {
    anchor.current = null
    lastFill.current = note.version
    selectFill(note.version)
    toggleTab('original')
    pin(false)
    showFrom(Math.max(0, note.position - 2))
  }
  function nextFill() {
    if (!notes?.length) return
    const at = notes.findIndex(note => note.version === lastFill.current)
    locateFill(notes[(at + 1) % notes.length])
  }
  function undoFill(note) {
    removed.current = true
    fills.undo(note)
  }
  // Keep every pin, clip, copy and download bound to its original index.
  // Additional lines exist only between those rows in the presenter panel.
  const notes = mode === 'original' ? fills?.notes : null
  const additions = index => notes?.filter(note => note.position === index)
    .map(note => <FillNote key={note.version} note={note} undo={undoFill} />)
  useLayoutEffect(() => {
    const list = scroller.current
    if (removed.current) {
      removed.current = false
      const panel = list.closest('.live-text')
      const next = panel.querySelector('.locate-fill') || panel.querySelector('.gap-link') ||
        panel.querySelector('.live-switch button[aria-pressed=true]')
      next?.focus({ preventScroll: true })
    }
    if (!inserted || mode !== 'original') return
    const node = list.querySelector('[data-local-fill="' + inserted + '"]')
    selectFill(undefined)
    if (!node) return
    list.scrollTop += node.getBoundingClientRect().top - list.getBoundingClientRect().top - 12
    node.focus({ preventScroll: true })
  }, [mode, notes, inserted])
  // A tap navigates the existing review, without copying it to a record,
  // the graph or a correction. A late packet alone cannot change tabs.
  useLayoutEffect(() => {
    if (!gap?.visit) {
      if (inspecting) toggleTab('original')
      return
    }
    anchor.current = null
    if (gap.index == null) {
      toggleTab('original')
      return
    }
    setMode('reviews')
    copiedText(false)
    pin(false)
    showFrom(Math.max(0, gap.index - 2))
    locate(gap.visit)
  }, [gap?.visit, gap?.index])
  useLayoutEffect(() => {
    if (target == null) return
    const list = scroller.current
    const article = list.querySelector('[data-review-target=true]')
    if (!article) return
    list.scrollTop += article.getBoundingClientRect().top - list.getBoundingClientRect().top - 12
    if (list.scrollHeight <= list.clientHeight + 1) pin(true)
    article.focus({ preventScroll: true })
  }, [target, inspecting])
  return (
    <aside className="transcript live-text" data-stopped-review={!!gap && !active || undefined} aria-label="实时转写面板" data-following={pinned && mode === 'original'}>
      {heading}
      <div className="live-meta">
        <span className={active && !opening ? 'is-listening' : ''} title={opening?.detail}>
          {!manual && <i />}
          {status}
        </span>
        <span>{long ? '本机 Whisper' : engine}</span>
        {!manual && <time>{clockLabel(seconds)}</time>}
      </div>
      {recording && (
        <div className="mic-level" ref={meter} aria-label="麦克风输入电平">
          <span />
        </div>
      )}
      {!onlyOutline && (
        <div className="live-switch" role="group" aria-label="阅读方式">
          {Object.entries(names).map(([key, label]) =>
            key !== 'reviews' || reviewing || session.reviews?.length ? (
              <button key={key} aria-pressed={mode === key} onClick={() => toggleTab(key)}>
                {label}
              </button>
            ) : null,
          )}
        </div>
      )}
      {warning && (
        <div className="listen-warning" role="status">
          {warning}
        </div>
      )}
      {gap && <ReviewGap gap={gap} records={session.records} active={target != null}
        latest={!pinned && (target != null || notes?.length) ? () => toggleTab(mode) : null} />}
      <div className="live-viewport">
        <div
          ref={scroller}
          className="live-scroll"
          onScroll={(e) => {
            const el = e.currentTarget
            const next = el.scrollHeight - el.scrollTop - el.clientHeight < 46
            if (next !== pinned) {
              if (!next) showFrom(from)
              pin(next)
            }
          }}
        >
          {long && <p className="live-help">本机按约 20 秒一组重新听写，逐句原文会保留。</p>}
          {from > 0 && (
            <button
              className="earlier-records"
              onClick={() => {
                pin(false)
                anchor.current = scroller.current.scrollHeight
                showFrom(Math.max(0, from - 80))
              }}
            >
              查看之前的发言
            </button>
          )}
          {rows.slice(from).map((row, i) =>
            summary ? (
              <section key={mode + (i + from)} className="live-topic">
                <h3>{row.label}</h3>
                {row.points.length > 0 && (
                  <ul>
                    {row.points.map((text, j) => (
                      <li key={j}>{text}</li>
                    ))}
                  </ul>
                )}
              </section>
            ) : (
              <React.Fragment key={mode + (i + from)}>
                {additions(i + from)}
                <Utterance
                  row={row} number={i + from + 1} speech={session.speech}
                  fill={exact && target === i + from && fills?.open ? { open: fills.open, commit: commitFill, visit: gap.visit } : null}
                  reviewTime={target === i + from ? gap.reviewTime : undefined}
                  short={exact && gap.short && target === i + from}
                  copyReading={exact && target === i + from ? index => transfer('copy', false, index) : undefined}
                  chooseOriginal={!long && i + from === rows.length - 1 ? chooseOriginal : undefined}
                  pinRow={!long && pinning?.targets.get(row)?.index === i + from ? pinning.pinRow : undefined}
                  marked={pinning?.index === i + from}
                  replacing={pinning?.index != null}
                  hold={!long && presenterHold(row, sourceNotes?.get(row), session.writer)}
                />
              </React.Fragment>
            ),
          )}
          {additions(rows.length)}
          {!!drafts.length && (
            <details className="interrupted-drafts">
              <summary>中断时的临时稿 · {drafts.length} 段 · 仅本机可见</summary>
              {drafts.map((draft, i) => (
                <p key={i}>
                  <time>{draft.at}</time>　{draft.text}
                </p>
              ))}
              <button onClick={() => transfer('drafts')}>另存临时稿</button>
              <button onClick={clearDrafts}>清除临时稿</button>
            </details>
          )}
          {pending && (
            <Draft
              spoken={spoken}
              long={long}
              state={state}
              reviewRemaining={reviewRemaining}
              checking={checking}
              partial={partial}
              playback={demo && (narrating ? '回放中 · 尚未定稿' : '已暂停 · 尚未定稿')}
            />
          )}
          {!rows.length && !pending && !drafts.length && !notes?.length && (
            <div className="text-empty">
              {summary ? <ListTree size={26} /> : <AudioLines size={26} />}
              <strong>{emptyTitle}</strong>
              <p>{emptyDescription}</p>
            </div>
          )}
        </div>
        {!pinned && target == null && !notes?.length && (
          <button
            className="live-follow"
            onClick={() => {
              pin(true)
              follow()
            }}
          >
            <ArrowDown size={14} />
            回到最新
          </button>
        )}
      </div>
      <div className="live-footer">
        {notes?.length ? (
          <button type="button" className="locate-fill" onClick={nextFill}
            aria-label={'本轮补写 ' + notes.length} title="逐条定位补写 · 仅本机可见">
            <span>本轮</span>补写 {notes.length}
          </button>
        ) : <span>{rows.length} {summary ? '项' : '段'}</span>}
        <button
          disabled={!rows.length}
          aria-label={'复制' + name}
          title={'复制' + name}
          onClick={() => transfer('copy')}
        >
          {copied ? <Check size={16} /> : <Copy size={16} />}
        </button>
        <button
          disabled={!rows.length}
          aria-label={'导出' + name}
          title={'导出' + name + ' TXT'}
          onClick={() => transfer('save')}
        >
          <Download size={16} />
        </button>
        {minutes}
        {!manual && (
          <button
            className={'confirm' + (active && !opening ? ' danger' : '')}
            disabled={recordDisabled}
            onClick={toggle}
          >
            {active ? <Square size={12} fill="currentColor" /> : <Mic size={15} />}
            {inputAction(state)}
          </button>
        )}
      </div>
      {request && (
        <ModalLayer label={request.label + '？' + request.notice} close={() => setRequest(null)}>
          <section className="dialog">
            <h3>{request.label}？</h3>
            <p>{request.notice}{request.copying ? '其他应用可能读取剪贴板。' : '请仅保存到可信位置。'}</p>
            <div className="cta">
              <button className="secondary" data-initial-focus onClick={() => setRequest(null)}>取消</button>
              <button className="confirm" onClick={() => transfer(request.action, true, request.reading)}>
                {request.copying ? '仍要复制' : '仍要保存'}
              </button>
            </div>
          </section>
        </ModalLayer>
      )}
    </aside>
  )
}
