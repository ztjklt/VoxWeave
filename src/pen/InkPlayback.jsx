import React, { useLayoutEffect, useRef, useState } from 'react'
import { Pause, Play, RotateCcw } from 'lucide-react'
import { drawPen, strokeMillis } from './drawing.js'
import './inkPlayback.css'

// A local inspection of the actual brush program. Its progress never
// changes the selected illustration or the clock of a live presentation.
export function InkPlayback({ entry, children, motion = true, large = false, replay = 0 }) {
  const sheet = useRef(null)
  const slider = useRef(null)
  const control = useRef(null)
  const slow = useRef(false)
  const [half, setHalf] = useState(false)
  const [phase, setPhase] = useState('still')
  const [reduced, setReduced] = useState(false)
  useLayoutEffect(() => {
    const surface = sheet.current
    const g = surface.getContext('2d')
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const scale = surface.width / 240
    g.setTransform(scale,0,0,scale,0,0)
    let frame, progress = 0, last, running = false
    function paint(p) {
      progress = Math.min(1, Math.max(0,p))
      g.clearRect(0,0,240,210)
      drawPen(g, entry, progress)
      if (slider.current) slider.current.value = String(Math.round(progress * 100))
    }
    function rest(p) {
      cancelAnimationFrame(frame)
      running = false
      paint(p)
      setPhase(p >= 1 ? 'still' : 'paused')
    }
    function step(now) {
      if (!running) return
      const p = progress + Math.max(0,now - last) / strokeMillis / (slow.current ? 2 : 1)
      last = now
      if (p >= 1) return rest(1)
      paint(p)
      frame = requestAnimationFrame(step)
    }
    function play() {
      if (running) return rest(progress)
      if (!motion || preference.matches || document.hidden) return rest(1)
      if (progress >= 1) paint(0)
      setPhase('playing')
      running = true
      last = performance.now()
      frame = requestAnimationFrame(step)
    }
    function mode() {
      setReduced(preference.matches)
      if (preference.matches || !motion) rest(1)
    }
    function hide() {
      if (document.hidden && running) rest(1)
    }
    control.current = { play, rest }
    preference.addEventListener('change', mode)
    document.addEventListener('visibilitychange', hide)
    mode()
    if (motion && !preference.matches) play()
    return () => {
      cancelAnimationFrame(frame)
      running = false
      preference.removeEventListener('change', mode)
      document.removeEventListener('visibilitychange', hide)
      control.current = null
    }
  }, [entry, motion, large, replay])
  const caption = phase === 'playing' ? '暂停' : phase === 'paused' ? '继续画' : '再画一次'
  const Icon = phase === 'playing' ? Pause : phase === 'paused' ? Play : RotateCcw
  const scale = large ? 4 : 2
  return <>
    <div className="pen-paper ink-playback">
      <canvas ref={sheet} width={240 * scale} height={210 * scale} role="img" aria-label={entry[1]} />
    </div>
    {children}
    {motion && <div className="ink-playbar" data-phase={phase} role="group" aria-label="查看绘制过程">
      {!reduced && <button type="button" className="ink-toggle" onClick={() => control.current?.play()}>
        <Icon size={15} aria-hidden="true" />{caption}
      </button>}
      <input type="range" ref={slider} min="0" max="100" step="1" defaultValue="100"
        aria-label="绘制进度" onInput={e => control.current?.rest(e.currentTarget.valueAsNumber/100)} />
      {!reduced && <button type="button" className="ink-rate" aria-label="半速绘制"
        aria-pressed={half} title={half ? '恢复原速' : '半速绘制'}
        onClick={() => { slow.current = !slow.current; setHalf(slow.current) }}>
        {half ? '0.5×' : '1×'}
      </button>}
    </div>}
  </>
}
