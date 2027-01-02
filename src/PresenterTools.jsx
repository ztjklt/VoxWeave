import React, { useEffect, useLayoutEffect, useRef } from 'react'
import {
  AudioLines,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  Ellipsis,
  Focus,
  Maximize,
  Mic,
  Minimize,
  Pause,
  Play,
  Scan,
  SlidersHorizontal,
  Square,
  Undo2,
} from 'lucide-react'
import { CanvasTourButton, CanvasTools } from './InfiniteStage'
import { StageTopics } from './Controls'
import { inputAction, inputNotice } from './inputStartup.js'
import { TranscriptDock } from './LiveText'

// Reserve space when following starts, then keep the same viewport during
// a pan, crop or topic visit. Only a deliberate window action undocks it.
export function TranscriptWindow({ children, follow = false }) {
  const [choice, dock] = React.useState(follow ? true : undefined)
  const beside = choice ?? follow
  useLayoutEffect(() => {
    if (follow && choice === undefined) dock(true)
  }, [follow, choice])
  const windowRef = useRef(null)
  const drag = useRef(null)
  const position = useRef(null)
  useLayoutEffect(() => {
    const panel = windowRef.current
    const opener = document.activeElement
    const bounds = panel.parentElement
    function constrain() {
      // offsetLeft/Top refer to the dock while it is active. Preserve the
      // user's last floating position independently of that temporary inset.
      if (position.current) place(panel, position.current.x, position.current.y)
    }
    const observer = new ResizeObserver(constrain)
    observer.observe(bounds)
    observer.observe(panel)
    if (!panel.contains(opener)) panel.focus({ preventScroll: true })
    return () => {
      observer.disconnect()
      if (panel.contains(document.activeElement) && opener?.isConnected) opener.focus({ preventScroll: true })
    }
  }, [])
  useLayoutEffect(() => {
    if (!beside && position.current) place(windowRef.current, position.current.x, position.current.y)
  }, [beside])
  function place(panel, x, y) {
    const parent = panel.parentElement
    const margin = 8
    panel.style.left = Math.max(margin, Math.min(x, parent.clientWidth - panel.offsetWidth - margin)) + 'px'
    panel.style.top = Math.max(margin, Math.min(y, parent.clientHeight - panel.offsetHeight - margin)) + 'px'
  }
  function move(x, y) {
    position.current = { x, y }
    // Moving an already floating window is also an explicit preference,
    // including when a manual camera visit preceded the first follow.
    if (choice !== false) dock(false)
    place(windowRef.current, x, y)
  }
  function start(e) {
    const handle = e.target.closest('.side-title')
    if (e.button !== 0 || !e.isPrimary || !handle || e.target.closest('button')) return
    const el = windowRef.current
    // Keep the click target on the handle so a double click still resets it.
    handle.setPointerCapture(e.pointerId)
    drag.current = {
      id: e.pointerId, x: e.clientX, y: e.clientY,
      dx: e.clientX - el.offsetLeft, dy: e.clientY - el.offsetTop,
    }
  }
  return (
    <div
      id="transcript-window"
      className="transcript-window"
      tabIndex={-1}
      ref={windowRef}
      role="region"
      aria-label="转写与记录浮窗"
      onPointerDown={start}
      onPointerMove={(e) => {
        const d = drag.current
        if (d?.id !== e.pointerId) return
        if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 3) return
        d.moved = true
        move(e.clientX - d.dx, e.clientY - d.dy)
      }}
      onLostPointerCapture={() => {
        drag.current = null
      }}
      onDoubleClick={(e) => {
        if (e.target.closest('.side-title') && !e.target.closest('button')) {
          position.current = null
          dock(follow ? true : undefined)
          windowRef.current.style.left = ''
          windowRef.current.style.top = ''
        }
      }}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return
        e.preventDefault()
        e.stopPropagation()
        const panel = windowRef.current
        move(e.key === 'ArrowLeft' ? 12 : panel.parentElement.clientWidth, panel.offsetTop)
      }}
    >
      <TranscriptDock.Provider value={{ beside, dock }}>{children}</TranscriptDock.Provider>
    </div>
  )
}

function Tool({ icon: Icon, name, hint, ...props }) {
  return (
    <button type="button" className="tool" aria-label={name} title={hint || name} {...props}>
      <Icon size={17} />
    </button>
  )
}

export function StageControls({
  tools,
  tour,
  play,
  playing,
  voice,
  step,
  topics,
  recording,
  toggleMic,
  micDisabled,
  quote,
  back,
  push,
  transcript,
  toggleTranscript,
  settings,
  exit,
  more,
  toggleMore,
  expanded,
  expand,
  collapse,
}) {
  const controls = useRef(null)
  const show = expanded || more || transcript
  useEffect(() => {
    if (!show || more || transcript) return
    const bar = controls.current
    let timer
    function reset() {
      clearTimeout(timer)
      timer = setTimeout(() => {
        const hovering = matchMedia('(hover: hover)').matches && bar.matches(':hover')
        if (!hovering && !bar.querySelector(':focus-visible')) collapse()
      }, 3800)
    }
    reset()
    bar.addEventListener('pointerleave', reset)
    bar.addEventListener('focusout', reset)
    return () => {
      clearTimeout(timer)
      bar.removeEventListener('pointerleave', reset)
      bar.removeEventListener('focusout', reset)
    }
  }, [show, more, transcript, collapse])
  const opening = inputNotice(recording)
  return (
    <div
      ref={controls}
      className="stage-controls dock menu-wrap"
      role="group"
      aria-label="演示控件"
      data-open={show}
    >
      {recording && (
        <Tool
          icon={Square}
          className="tool stage-stop"
          data-input={opening?.short}
          hint={opening && opening.action + ' · ' + opening.title + '。' + opening.detail}
          name={opening ? opening.action + ' · ' + opening.title : inputAction(recording)}
          disabled={micDisabled}
          onClick={toggleMic}
        />
      )}
      {!quote && tools?.sections}
      {(tools?.view || tools?.sectionManual) && !quote && !more && (
        <button
          type="button"
          className="tool stage-follow"
          aria-label="跟随发言"
          aria-keyshortcuts="G"
          title="跟随发言 · G"
          onClick={tools.onFollow || (() => {
            tour?.pause()
            tools.apiRef.current?.follow()
          })}
        >
          <Focus size={16} />
          <span>跟随</span>
          <kbd>G</kbd>
        </button>
      )}
      {!show ? (
        <Tool icon={Ellipsis} name="展开演示控件" aria-expanded={false} onClick={expand} />
      ) : (
        <>
          {quote ? (
            <Tool name="返回导图" icon={Undo2} onClick={back} />
          ) : (
            <>
              {play && (
                <Tool
                  icon={playing ? Pause : Play}
                  name={playing ? '暂停' : '播放'}
                  aria-keyshortcuts="Space"
                  hint={(playing ? '暂停' : '播放') + ' · 空格'}
                  onClick={play}
                />
              )}
              <CanvasTourButton tour={tour} compact />
              {step && <Tool icon={ChevronLeft} name="上一话题" onClick={() => step(-1)} />}
              {topics && <StageTopics {...topics} />}
              {step && <Tool icon={ChevronRight} name="下一话题" onClick={() => step(1)} />}
              {tools && (tour || voice) && (
                <Tool
                  icon={Scan}
                  name={tools.sections ? '查看本段全图' : '回到全景'}
                  hint={tools.sections ? '查看本段全图 · 0' : '查看全图 · 0'}
                  onClick={() => tools.apiRef.current?.fit()}
                />
              )}
            </>
          )}
          <Tool
            icon={AudioLines}
            name="实时转写"
            hint="实时转写 · T"
            aria-expanded={transcript}
            aria-keyshortcuts="T"
            onClick={toggleTranscript}
          />
          <Tool icon={Ellipsis} name="更多演示工具" aria-expanded={more} onClick={toggleMore} />
          <Tool
            icon={Minimize}
            name="退出演示"
            hint="退出全屏演示 · F"
            aria-keyshortcuts="F"
            onClick={exit}
          />
          {!transcript && <Tool icon={ChevronsRight} name="收起演示控件" onClick={collapse} />}
          {more && (
            <div className="stage-flyout dock" role="group" aria-label="演示工具">
              {!quote && tools && <CanvasTools {...tools} />}
              {push && (
                <button onClick={push}>
                  <Maximize size={16} />
                  单次上屏
                </button>
              )}
              {toggleMic && !recording && (
                <button disabled={micDisabled} onClick={toggleMic}>
                  <Mic size={16} />
                  开始收音
                </button>
              )}
              <button onClick={settings}>
                <SlidersHorizontal size={16} />
                模型设置
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
