import React, { useLayoutEffect, useRef, useState } from 'react'
import { posterStopStatus, stopPresentedPoster, stopSpokenPoster } from './engine/captureVeto.js'
import { focusedOriginal, posterImageState, posterShortcut } from './engine/posterControl.js'
import { posterCautionScope, posterCautionTurn } from './posterCaution.js'
import { soloPosterSession } from './engine/posterTiming.js'
import { accountScope } from './accountScope.js'
import './posterStop.css'

// Keep the prompt outside the transcript, presentation graph and archive.
// Speech callbacks outlive their original render. Invalidate immediately,
// even while a stale button is still waiting for React to unmount it.
export function usePosterStop({
  enabled, pausable, session, current, capture, shadow, material, projection, fieldGraph,
  fieldPosition, fieldArt, saveError, apply, solo, materialEpoch, returnToStage, pauseProjection,
}) {
  const anchor = useRef(null)
  const permission = useRef(null)
  const [armed, setArmed] = useState(false)
  const active = useRef(null)
  const sequence = useRef(0)
  const seen = useRef(null)
  const host = useRef(null)
  const [choice, setChoice] = useState(null)
  const [waiting, setWaiting] = useState(null)
  const [hearing, setHearing] = useState(null)
  function forget() {
    setHearing(null)
    if (!active.current) return
    setWaiting(null)
    seen.current = null
    active.current = null
    setChoice(null)
  }
  function offer(ticket) {
    if (!ticket || !capture.current) return
    active.current = { ticket, stream: capture.current, key: ++sequence.current,
      epoch: materialEpoch.current, doc: material.current, account: accountScope.identity(['aliyun']) }
    setChoice(active.current)
  }
  const adapter = shadow.current, cards = material.current?.cards
  const eligible = solo && soloPosterSession(session) && !accountScope.paused('aliyun') &&
    !!accountScope.identity(['aliyun']) &&
    cards?.some(c => c.visibility === 'auto' && !c.region && !c.excluded)
  function reset() {
    forget()
    if (!permission.current) return
    permission.current = null
    setArmed(false)
  }
  function permit(packet) {
    // This callback runs before Studio merges the interim transcript.
    // Show only a generic local caution. It is not a ticket or a grant.
    const live = current.current
    const turn = packet && posterCautionTurn(packet, live?.records?.at(-1))
    if (turn && live?.records && capture.current && document.hasFocus()) {
      const position = fieldPosition?.current
      const view = position?.graph && !position.view && frame(position.graph)
      if (view?.state === 'ready')
        setHearing(posterCautionScope(turn, live, position, capture.current, material.current,
          materialEpoch.current, view.image.currentSrc))
    }
    const p = permission.current
    if (!p || current.current?.id !== p.id || !soloPosterSession(current.current) ||
        capture.current !== p.stream || p.doc !== material.current || p.cards !== material.current?.cards ||
        p.epoch !== materialEpoch.current || p.adapter !== shadow.current ||
        p.account !== accountScope.identity(['aliyun']) || accountScope.paused('aliyun')) return
    if (packet && !available()) return
    if (packet?.partial || packet?.private) {
      const position = fieldPosition?.current
      if (!position || position.view || !available(position.graph)) return
    }
    return p
  }
  function change(event) {
    if (!event.isTrusted || event.defaultPrevented || !document.hasFocus() || !eligible ||
        current.current !== session || !capture.current ||
        !event.currentTarget.closest('dialog[open]') || document.hidden || document.fullscreenElement ||
        accountScope.paused('aliyun') || material.current?.cards !== cards) return
    if (permission.current) reset()
    else {
      if (stream !== capture.current || adapter !== shadow.current || !accountScope.identity(['aliyun'])) return
      permission.current = { id: session.id, stream: capture.current, doc: material.current,
        epoch: materialEpoch.current, cards, adapter: shadow.current, account: accountScope.identity(['aliyun']) }
      setArmed(true)
    }
    returnToStage()
  }
  const setting = eligible && (
    <div className="poster-solo">
      <span><strong>独讲撤图 · {armed ? '已开启' : '默认关闭'}</strong>
        点名的原图刚上屏时，说“别展示……这张图”，中间停顿也能撤下。仅限屏上只有这一张原图时。
        <small>不区分人声，旁人也可能触发。仅本次收音有效，重连、换资料或切窗后需重新开启。</small></span>
      <button type="button" onClick={change}>{armed ? '关闭' : '开启'}并返回画布</button>
    </div>
  )
  const args = [choice?.ticket, session, adapter, projection, cards]
  function currentChoice() {
    return choice && active.current === choice && capture.current === choice.stream &&
      current.current === session && materialEpoch.current === choice.epoch && material.current === choice.doc &&
      choice.account === accountScope.identity(['aliyun'])
  }
  const status = enabled && currentChoice() && posterStopStatus(...args, fieldGraph)
  const removed = status === 'removed'
  // Wait for the camera to settle on the requested original. The projection
  // alone may be ahead of what the presenter is actually looking at.
  const focused = (enabled || pausable) && focusedOriginal(session, projection, fieldGraph, fieldArt)
  const target = status === 'ready' && focused
  const visible = target && waiting !== choice
  const canPause = pausable && !removed && focused && !!pauseProjection && !waiting
  const stream = capture.current
  const relevant = hearing && !choice && pausable && !!pauseProjection && current.current === session &&
    hearing.active === fieldGraph?.activeId && hearing.active === fieldArt?.focusId &&
    fieldArt.sessionId === session?.id && (focused || fieldArt.revision !== fieldGraph.revision) &&
    hearing.matches(session, projection, stream, material.current, materialEpoch.current)
  const caution = canPause && relevant
  useLayoutEffect(() => {
    if (!hearing) return
    // A private append can advance the revision before the camera catches
    // up. Drop the reminder on a lost target, even if it comes back later.
    const view = relevant && frame(fieldGraph)
    if (view?.state !== 'ready' || !hearing.sameImage(view.image) ||
        !document.hasFocus() || fieldPosition?.current?.view) setHearing(null)
  })
  useLayoutEffect(() => {
    if (!hearing) return
    const timer = setTimeout(() => setHearing(old => old === hearing ? null : old), 2400)
    return () => clearTimeout(timer)
  }, [hearing])
  function frame(graph) {
    const work = (anchor.current || host.current)?.closest('.infinite-work')
    if (!work?.isConnected || document.hidden || document.fullscreenElement ||
        document.querySelector('dialog[open], .atlas-showing') || work.closest('.audience, [inert]')) return false
    if (!graph) return { state: 'ready' }
    const node = [...work.querySelectorAll('.infinite-stage .field-node[data-evidence]')]
      .find(n => n.dataset.id === graph.activeId)
    const image = node?.querySelector('.evidence-overview .evidence-paper img')
    return { state: posterImageState(graph, image, innerWidth, innerHeight), image }
  }
  function available(graph) {
    return frame(graph)?.state === 'ready'
  }
  useLayoutEffect(() => {
    if (armed && (!eligible || !permit())) return reset()
    if (!choice) return
    if (!status || (!removed && seen.current === choice && !target)) return forget()
    const view = frame(target && fieldGraph)
    if (target && view?.state === 'loading') {
      // Never auto-consume a delayed decode. Preserve a manual option
      // only for this exact image and recheck every guard on activation.
      seen.current = choice
      if (waiting !== choice) setWaiting(choice)
      const loaded = () => { if (active.current === choice) setWaiting(null) }
      const failed = () => { if (active.current === choice) forget() }
      view.image.addEventListener('load', loaded)
      view.image.addEventListener('error', failed)
      return () => {
        view.image.removeEventListener('load', loaded)
        view.image.removeEventListener('error', failed)
      }
    }
    if (view?.state !== 'ready') return forget()
    if (waiting) return setWaiting(null)
    if (!visible || seen.current === choice) return
    seen.current = choice
    // App installs the committed field position in its next layout effect.
    // Re-check it once, before paint. A stale position leaves manual control.
    if (permit()) queueMicrotask(() => remove(false))
  })
  useLayoutEffect(() => {
    if (!choice && !armed && !hearing) return
    const unlisten = accountScope.listen(changed => {
      if (changed.includes('aliyun')) reset()
    })
    const events = ['blur', 'pagehide', 'resize']
    for (const name of events) window.addEventListener(name, reset)
    document.addEventListener('visibilitychange', reset)
    document.addEventListener('fullscreenchange', reset)
    return () => {
      unlisten()
      for (const name of events) window.removeEventListener(name, reset)
      document.removeEventListener('visibilitychange', reset)
      document.removeEventListener('fullscreenchange', reset)
    }
  }, [choice, armed, hearing])
  function remove(manual) {
    if (!visible || !currentChoice() || !host.current?.isConnected || !document.hasFocus()) return
    const position = fieldPosition.current
    if (!available(fieldGraph) || !focusedOriginal(session, projection, position?.graph, fieldArt) ||
        position?.projection !== projection || position.view || position.graph?.revision !== fieldArt.revision ||
        shadow.current !== adapter || material.current?.cards !== cards) return manual && forget()
    const posterHolds = manual ? stopPresentedPoster(...args, position.graph)
      : stopSpokenPoster(permit(), ...args, position.graph)
    if (!posterHolds) return manual && forget()
    apply({ posterHolds })
  }
  // A trusted local action can cover the outputs even if speech did not
  // identify an authorized target. It must never write a transcript edit.
  function pause() {
    const position = fieldPosition.current
    if (!canPause || !document.hasFocus() || !stream || capture.current !== stream ||
        current.current !== session || shadow.current !== adapter || material.current?.cards !== cards ||
        !host.current?.isConnected || !available(fieldGraph) || position?.projection !== projection ||
        position.view || !focusedOriginal(session, projection, position.graph, fieldArt)) return
    reset()
    pauseProjection()
  }
  useLayoutEffect(() => {
    if (!visible && !canPause) return
    function shortcut(event) {
      if (!document.hasFocus()) return
      const action = posterShortcut(event)
      if (visible && action === 'remove') {
        event.preventDefault()
        remove(true)
      } else if (canPause && action === 'pause') {
        event.preventDefault()
        pause()
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  })
  const control = (status || canPause) && (
    <span ref={host} role="status" className="poster-stop" aria-atomic="true">
      {caution && <span className="poster-hearing">听到禁投提示<strong>原图仍在展示</strong></span>}
      {status === 'ready' && !visible && <span className="poster-hearing">撤图待确认<strong>正在核对画面</strong></span>}
      {canPause && <button type="button" className="poster-pause" aria-keyshortcuts="Alt+Shift+B"
        title="暂停投影和手机分享，保留画布内容。核对后再恢复。"
        onClick={e => e.isTrusted && !e.defaultPrevented && pause()}><strong>暂停投屏</strong><kbd>Alt ⇧ B</kbd></button>}
      {removed ? <span>原图已撤下<strong>{saveError ? '尚未保存' : '原件已保留'}</strong></span>
        : visible && <button key={choice.key} type="button" aria-keyshortcuts="Alt+Shift+H"
            title="仅撤下刚才的原图，保留原件和原话" onClick={e => e.isTrusted && !e.defaultPrevented && remove(true)}>
            {armed ? '未自动撤下 · 待确认' : '原图仍在展示 · 待确认'}<strong>撤下这张图 <kbd>Alt ⇧ H</kbd></strong></button>}
    </span>
  )
  return { offer, forget, reset, control, anchor, permit, setting, armed }
}
