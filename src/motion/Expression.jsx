import React, { useLayoutEffect, useRef } from 'react'
import { art } from './spread.js'
import { drawFace } from './face.js'
import { economyMode } from '../fieldPower.js'

// Keep a live expression as transient as its caption. The drawing receives
// only a pose and the local audio envelope, never the utterance itself.
export function Expression({ mood, picture, channel, motion }) {
  const canvas = useRef(null)
  useLayoutEffect(() => {
    const g = canvas.current.getContext('2d')
    const reduce = matchMedia('(prefers-reduced-motion: reduce)')
    const start = performance.now()
    let raf,
      last = -1000,
      value = 0,
      level = 0
    let painted = -100
    const off = channel.subscribe((packet) => {
      if (packet.level != null) {
        last = performance.now()
        value = packet.level
      }
    })
    function render() {
      cancelAnimationFrame(raf)
      const now = performance.now()
      const age = (now - start) / 1000
      const still = !motion || reduce.matches
      if (!still && economyMode() && now - painted < 49) {
        raf = requestAnimationFrame(render)
        return
      }
      level += ((now - last < 155 ? value : 0) - level) * 0.36
      if (picture) {
        if (still || now - painted > 45) {
          g.clearRect(0, 0, 192, 160)
          g.save()
          g.scale(0.4, 0.4)
          art[picture](g, { time: age, level, still })
          g.restore()
          painted = now
        }
      } else {
        g.clearRect(0, 0, 160, 160)
        drawFace(g, { mood, age, time: age, level, still })
        painted = now
      }
      if (!still) raf = requestAnimationFrame(render)
    }
    render()
    reduce.addEventListener('change', render)
    return () => {
      cancelAnimationFrame(raf)
      reduce.removeEventListener('change', render)
      off()
    }
  }, [mood, picture, channel, motion])
  return (
    <canvas
      className={picture ? 'voice-picture' : 'voice-expression'}
      width={picture ? 192 : 160}
      height={160}
      ref={canvas}
      aria-hidden="true"
    />
  )
}
