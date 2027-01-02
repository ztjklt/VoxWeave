import { withBrush } from './brush.js'
import { releaseCanvasOnUnmount } from '../releaseCanvas.js'
import React, { useEffect, useLayoutEffect, useRef } from 'react'
import { hiddenSpeech } from '../speechRelations.js'
import { disputed, unreliable, isQuestion } from '../statementChecks.js'
import { drawPrint } from './print.js'
import { drawReceipt } from './receipt.js'
import './liveInk.css'
import { economyMode } from '../fieldPower.js'

const object = /[账帐]单|小票|收据|发票|明信片|卡片|邀请函|贺卡|版画|名片|海报/gu
const sensitive =
  /隐私|敏感|私密|私下|内部|密[码钥]|口令|验证码|银行卡号|卡号|账号|帐号|身份证|手机号|电话号|住址|[0-9]{10,}|@|https?:|[<>]/iu
const defer =
  /[?？]|并非|否认|否定|有误|勿|先不|别[看提说讲放用画]|不[是要能必该对应想需用许准可算看显示得讲说提画放]|待会|稍后|预告|下次|下节|等会|之后再|未确认|待定|暂停|回头再/u

// Compare only a public noun, its position and the utterance id. No partial
// text, amount or microphone sample needs to be retained by the drawing.
function candidate(event) {
  if (!event.text || event.clipped || event.private || event.withdrawn || event.speakerReview) return
  const text = event.text.normalize('NFKC').replace(/\s+/gu, '')
  if (
    hiddenSpeech(text) ||
    isQuestion(text) ||
    disputed.test(text) ||
    unreliable.test(text) ||
    sensitive.test(text) ||
    defer.test(text)
  )
    return
  const hits = [...text.matchAll(object)]
  if (hits.length !== 1) return
  const { 0: word, index } = hits[0]
  if (
    /(?:没|未|无|别|不)[^，。！？,!.?]{0,9}$/u.test(text.slice(0, index)) ||
    /^(?:不|先不|没|尚未|未|暂不|作废|取消|先别)/u.test(text.slice(index + word.length))
  )
    return
  return { word, index, kind: /[账帐]单|小票|收据|发票/u.test(word) ? 'receipt' : 'print' }
}

const clamp = (n) => Math.max(0, Math.min(n, 1))
function trace(g, kind, t, level) {
  const p = 1 - (1 - clamp(t / 0.58)) ** 3
  g.clearRect(0, 0, 940, 280)
  g.save()
  g.translate(470, 140)
  // The wave at the opening pulls back from the centre to make room for
  // the blank sheet. It carries energy only, never an inferred fact.
  for (const side of [-1, 1]) {
    g.save()
    g.scale(side, 1)
    const glow = g.createLinearGradient(80, 0, 439, 0)
    glow.addColorStop(0, '#42786300')
    glow.addColorStop(0.27, '#42786388')
    glow.addColorStop(1, '#42786300')
    g.lineWidth = 0.96
    for (let i = 0; i < 11; i++) {
      const y = (i - 5) * 5,
        amp = 12 + level * 34
      g.strokeStyle = i === 5 ? '#b7532e83' : glow
      g.beginPath()
      g.moveTo(90 * p, 0)
      g.bezierCurveTo(141, y * 3 - amp * side, 175, y + amp * side, 228, -y * 0.6)
      g.bezierCurveTo(288, -y * 2 - amp * side, 335, y * 1.3, 428, 0)
      g.stroke()
    }
    g.restore()
  }
  g.translate(0, 13 * (1 - p) - level * 2)
  g.rotate((1 - p) * -0.09 + level * 0.024)
  g.scale(0.695, 0.695)
  if (kind === 'receipt') {
    g.translate(0, 24)
    withBrush(g, (ctx) => drawReceipt(ctx, { open: 0.18 + 0.63 * p, main: '', label: ' ', rows: [], level }))
  } else {
    withBrush(g, (ctx) =>
      drawPrint(ctx, { open: 0.45 + 0.55 * p, layer: 'line', time: Math.min(t, 0.7), level }),
    )
  }
  g.restore()
}

// This transient layer exists only while the empty map owns the opening.
// It is never a node and never participates in public graph serialization.
export function LiveInk({ channel, motion }) {
  const cover = useRef(null)
  const canvas = useRef(null)
  useEffect(() => releaseCanvasOnUnmount(canvas.current), [])
  useLayoutEffect(() => {
    if (!channel?.subscribe) return
    const el = cover.current,
      surface = canvas.current
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    let g,
      serial,
      prior,
      showing,
      started = 0,
      painted = -100,
      expires = 0,
      level = 0,
      raf = 0,
      timer = 0
    function reset() {
      clearTimeout(timer)
      cancelAnimationFrame(raf)
      raf = timer = expires = level = 0
      painted = -100
      serial = prior = showing = undefined
      el.hidden = true
      delete el.dataset.kind
      if (g) g.clearRect(0, 0, 940, 280)
    }
    function paint() {
      raf = 0
      if (!showing || Date.now() >= expires) return reset()
      const move = motion !== false && !reduce.matches
      const now = performance.now()
      if (move && economyMode() && now - painted < 49) {
        raf = requestAnimationFrame(paint)
        return
      }
      const t = move ? (now - started) / 1000 : 1
      if (!move) level = 0
      trace(g, showing, t, level)
      level *= 0.87 ** (economyMode() ? 3 : 1)
      painted = now
      if (move && (t < 0.63 || level > 0.012)) raf = requestAnimationFrame(paint)
    }
    const refresh = () => {
      if (showing && !raf) raf = requestAnimationFrame(paint)
    }
    const off = channel.subscribe((event) => {
      if (event.clear || event.hold || event.paused || event.withdrawn || event.private) return reset()
      const now = Date.now()
      if (expires && now >= expires) reset()
      if (Number.isFinite(event.level)) {
        if (showing && motion !== false && !reduce.matches) {
          level = Math.max(level, clamp(event.level))
          if (level > 0.01) refresh()
        }
        return
      }
      if (!Number.isSafeInteger(event.serial) || !Number.isFinite(event.expires) || event.expires <= now)
        return reset()
      if (event.serial !== serial) reset()
      const hit = candidate(event)
      if (!hit) return reset()
      const stable = prior?.word === hit.word && prior.index === hit.index
      if (!stable) reset()
      if (!stable && event.final) return
      serial = event.serial
      prior = hit
      expires = Math.min(event.expires, now + (event.final ? 1000 : 5500))
      clearTimeout(timer)
      timer = setTimeout(reset, expires - now)
      if (!stable || showing) return
      if (!g) {
        surface.width = 1880
        surface.height = 560
        g = surface.getContext('2d')
        if (!g) return reset()
        g.scale(2, 2)
      }
      showing = hit.kind
      started = performance.now()
      el.dataset.kind = showing
      el.hidden = false
      paint()
    })
    reduce.addEventListener('change', refresh)
    return () => {
      off()
      reset()
      reduce.removeEventListener('change', refresh)
    }
  }, [channel, motion])
  return (
    <span className="live-ink" ref={cover} hidden aria-hidden="true">
      <canvas ref={canvas} width="1" height="1" />
    </span>
  )
}
