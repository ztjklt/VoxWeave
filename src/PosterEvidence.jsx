import React, { useLayoutEffect, useRef, useState } from 'react'
import { Scan, ScanSearch, Undo2, BookOpenText } from 'lucide-react'
import { Artwork, isGif } from './Media.jsx'
import { resolvePosterRegion, sampleDimensions, validPosterBox } from './posterRegion.js'
import {
  evidenceLayout,
  fullPaper,
  maxReadingParts,
  readingPage,
  readingParts,
  readingScope,
  posterPeek,
  returnsToPoster,
} from './posterReading.js'
import './posterEvidence.css'

const locations = {
  nw: '左上角',
  ne: '右上角',
  sw: '左下角',
  se: '右下角',
  west: '左半部',
  east: '右半部',
  north: '上半部',
  south: '下半部',
  left: '左栏',
  middle: '中栏',
  right: '右栏',
  1: '第一栏',
  2: '第二栏',
  3: '第三栏',
  4: '第四栏',
}
export function posterWarning(n) {
  if (n.posterCaution === 'recognition') return '此前的误识别'
  if (n.posterCaution === 'mistake') return '此前的错误示例'
  if (n.posterPartial) return '授权局部 · 待核对'
  return n.posterMasked ? '遮盖副本 · 待核对' : '引述原图 · 待核对'
}

function dimensions(img, code, manual, selected, masked) {
  const w = img.naturalWidth,
    h = img.naturalHeight
  const ratio = w / h
  if (!code && (!selected || (!manual && ratio > 0.8))) return { ratio }
  try {
    const canvas = document.createElement('canvas')
    const [width, height] = sampleDimensions(w, h)
    canvas.width = width
    canvas.height = height
    const g = canvas.getContext('2d')
    g.drawImage(img, 0, 0, width, height)
    const pixels = g.getImageData(0, 0, width, height)
    const auto = resolvePosterRegion(code, pixels, masked)
    const parts = selected ? readingParts(pixels, manual || auto || (!code && fullPaper)) : undefined
    return { ratio, auto, parts }
  } catch {
    return { ratio }
  }
}

// Keep an authorized overview in the DOM. The detail is another view of
// that same bitmap, never a reference back to a page, a filename or a card.
export function PosterEvidence({ node: n, motion, view, selected }) {
  const full = useRef(null)
  const [sample, setSample] = useState(null)
  const manual = validPosterBox(view?.posterRegion) ? view.posterRegion : null
  const boxKey = manual?.join(',')
  const part = readingPage(view)
  const previous = useRef(null)
  // Source replacement and redaction can retain the point id. Never carry a
  // selection over to new pixels while a new presentation view is in flight.
  const scope = readingScope(previous.current, n, manual, part)
  const stale = scope.blocked
  useLayoutEffect(() => {
    previous.current = scope
  })
  useLayoutEffect(() => {
    const img = full.current?.querySelector('img')
    if (!img) return
    const inspect = () => {
      if (!img.naturalWidth || !img.naturalHeight) return
      const measured = isGif(n.image)
        ? { ratio: img.naturalWidth / img.naturalHeight }
        : dimensions(img, n.posterFocus, stale ? null : manual, selected, n.posterMasked)
      setSample({ ...measured, source: n.image, focus: n.posterFocus, masked: n.posterMasked, boxKey })
    }
    if (img.complete) inspect()
    img.addEventListener('load', inspect)
    return () => img.removeEventListener('load', inspect)
  }, [n.image, n.posterFocus, n.posterMasked, selected, motion, boxKey, stale])
  const ready = sample?.source === n.image && sample.focus === n.posterFocus &&
    sample.masked === n.posterMasked && sample.boxKey === boxKey
  const areaReady = ready && !stale && !view?.posterWhole
  const parts = selected && areaReady && sample.parts
  const reading = !!(part && parts && parts.length === view.posterParts)
  const area = areaReady && (reading ? parts[part - 1] : manual || sample.auto)
  const ratio = ready ? sample.ratio : 16 / 9
  const [x, y, r, b] = area || [0, 0, 1, 1]
  const detailRatio = (ratio * (r - x)) / (b - y)
  const layout = evidenceLayout(n, ratio, area, reading)
  const warning = posterWarning(n)
  const name = n.posterPartial ? '已授权局部' : n.posterMasked ? '遮盖副本' : '全图'
  const location = manual ? '手动框选' : locations[n.posterFocus] || name
  return (
    <span
      className="evidence-board"
      data-layout={layout}
      data-parts={parts?.length}
      data-part={reading ? part : undefined}
      data-caution={n.posterCaution ? true : undefined}
      data-zoomable={(ready && !!(manual || sample.auto)) || undefined}
    >
      <span className="evidence-heading">
        <span className="evidence-kind">{warning}</span>
        <span className="evidence-title">{n.label}</span>
      </span>
      <span className="evidence-overview">
        <span ref={full} className="evidence-paper" style={{ '--shape': ratio }}>
          <Artwork
            preservePixels
            fieldClass={n.folio ? 'album-original' : 'field-poster'}
            src={n.image}
            alt={name}
            visuals={{ motion }}
          />
          {area && (
            <span
              className="evidence-locator"
              style={{
                left: x * 100 + '%',
                top: y * 100 + '%',
                width: (r - x) * 100 + '%',
                height: (b - y) * 100 + '%',
              }}
            />
          )}
        </span>
      </span>
      {area && (
        <>
          <span className="evidence-position">
            {location} · {reading ? '第 ' + part + '/' + parts.length + ' 段' : '局部放大'}
          </span>
          <span className="evidence-detail" aria-label={location + '放大'}>
            <span className="evidence-paper" style={{ '--shape': detailRatio }}>
              <span
                className="evidence-crop"
                style={{
                  width: 100 / (r - x) + '%',
                  height: 100 / (b - y) + '%',
                  left: (-x * 100) / (r - x) + '%',
                  top: (-y * 100) / (b - y) + '%',
                }}
              >
                <Artwork fieldClass="evidence-detail-image" src={n.image} alt="" visuals={{ motion }} />
              </span>
            </span>
          </span>
        </>
      )}
    </span>
  )
}

function rect(a, b) {
  if (!a || !b) return null
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]
}
const clamp = (n) => Math.max(0, Math.min(1, n))

// Presenter-only tools sit outside the public field-piece button. Only a
// completed, normalized rectangle is passed to the existing projection view.
export function PosterTools({ node: n, view, change, following = false }) {
  // A round trip started in follow returns to follow. A deliberate
  // selection, pan or page turn keeps the presenter's manual framing.
  const peek = useRef(null)
  const root = useRef(null),
    pointer = useRef(null)
  const source = useRef({ image: n.image, focus: n.posterFocus, id: n.id })
  const [selecting, select] = useState(false)
  const [drag, draw] = useState(null)
  const [previous, remember] = useState(null)
  const region = validPosterBox(view?.posterRegion) ? view.posterRegion : null
  const zoom = !!(region || n.posterFocus)
  const overview = !!view?.posterWhole
  const part = readingPage(view)
  function move(patch) {
    // Keep a wide detail and its overview at the same safe framing. An
    // explicit reading action keeps the existing close-up on tall pages.
    const layout = root.current?.parentElement.querySelector('.evidence-board')?.dataset.layout
    const keepFit = !patch.posterPart && (
      layout === 'broad' || layout === 'rail' || (layout === 'whole' && view?.posterFit === true)
    )
    const next = { focusId: n.id, ...(keepFit && { posterFit: true }), ...patch }
    peek.current = posterPeek(following && !view, n, next)
    change(next)
  }
  const full = () => move({ posterWhole: true, ...(region && { posterRegion: region }) })
  const resumes = returnsToPoster(peek.current, n, view)
  function show() {
    if (resumes) {
      peek.current = null
      change(null)
    } else move(region ? { posterRegion: region } : {})
  }
  const available = () =>
    Number(root.current?.parentElement.querySelector('.evidence-board')?.dataset.parts)
  function turn(to) {
    const total = available()
    if (!Number.isInteger(total) || total < 2 || total > maxReadingParts || !Number.isInteger(to) || to < 1 || to > total) return
    if (part && view.posterParts !== total) return
    // Both windows resolve the cuts locally. Only the part index and count
    // join the current view, never any text, color profile or extra bitmap.
    move({ ...(region && { posterRegion: region }), posterPart: to, posterParts: total })
  }
  function readingKey(e) {
    if (!part || e.isComposing || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return
    const step = { ArrowLeft: -1, PageUp: -1, ArrowRight: 1, PageDown: 1 }[e.key]
    if (!step && e.key !== 'Escape') return
    e.preventDefault()
    e.stopPropagation()
    if (e.key === 'Escape') {
      root.current?.querySelector('.evidence-reader')?.focus({ preventScroll: true })
      show()
    } else if (!e.repeat) turn(part + step)
  }
  function startSelection() {
    remember(view || null)
    full()
    select(true)
  }
  function stop() {
    pointer.current = null
    select(false)
    draw(null)
  }
  function cancel() {
    stop()
    change(previous)
  }
  useLayoutEffect(() => {
    if (peek.current && !returnsToPoster(peek.current, n, view)) peek.current = null
    const before = source.current
    source.current = { image: n.image, focus: n.posterFocus, id: n.id }
    if (before.image === n.image && before.id === n.id &&
      (before.focus === n.posterFocus || region || !part)) return
    // A point can keep its ID after a bitmap is replaced or redacted.
    // A drag begun on the old pixels must not transfer to the replacement.
    stop()
    remember(null)
    if (view?.posterWhole || view?.posterFit || part || region) change({ focusId: n.id })
  }, [n.id, n.image, n.posterFocus, view, region, change, part])
  useLayoutEffect(() => {
    if (!selecting) return
    function key(e) {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      cancel()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [selecting, previous])
  const locate = (e) => {
    const bounds = root.current?.parentElement
      .querySelector('.evidence-overview .evidence-paper')
      ?.getBoundingClientRect()
    if (!bounds?.width || !bounds.height) return null
    return [clamp((e.clientX - bounds.left) / bounds.width), clamp((e.clientY - bounds.top) / bounds.height)]
  }
  function begin(e) {
    e.stopPropagation()
    if (e.button !== 0 || pointer.current) return
    const start = locate(e)
    if (!start) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    pointer.current = { id: e.pointerId, start }
  }
  function update(e, final) {
    if (e.pointerId !== pointer.current?.id) return
    e.stopPropagation()
    const box = rect(pointer.current.start, locate(e))
    if (!box) return
    if (final) {
      pointer.current = null
      draw(null)
      if (validPosterBox(box)) {
        stop()
        move({ posterRegion: box })
      }
      return
    }
    const bounds = root.current.parentElement
      .querySelector('.evidence-overview .evidence-paper')
      .getBoundingClientRect()
    const canvas = e.currentTarget.getBoundingClientRect()
    draw({
      left: (100 * (bounds.left - canvas.left + box[0] * bounds.width)) / canvas.width + '%',
      top: (100 * (bounds.top - canvas.top + box[1] * bounds.height)) / canvas.height + '%',
      width: (100 * ((box[2] - box[0]) * bounds.width)) / canvas.width + '%',
      height: (100 * ((box[3] - box[1]) * bounds.height)) / canvas.height + '%',
    })
  }
  return (
    <span ref={root} className="evidence-tools" data-guide="">
      {selecting && (
        <span
          className="evidence-select"
          onPointerDownCapture={begin}
          onPointerMoveCapture={(e) => update(e, false)}
          onPointerUpCapture={(e) => update(e, true)}
          onPointerCancelCapture={cancel}
        >
          {drag && <span style={drag} />}
        </span>
      )}
      <span className="evidence-actions" onKeyDown={readingKey}>
        {!selecting && (
          <>
            <button
              type="button"
              className="evidence-reader"
              aria-pressed={!!part}
              onClick={() => part ? show() : turn(1)}
              title={part ? '退出分段，回到原处（Esc）' : '按原图留白分段，用左右方向键翻段'}
            >
              <BookOpenText size={17} />
              {part ? '返回原处' : '分段看'}
            </button>
            {part && (
              <>
                <button type="button" aria-disabled={part === 1} onClick={() => turn(part - 1)}>
                  上一段
                </button>
                <span className="evidence-counter" role="status" aria-live="polite" aria-atomic="true">
                  {part} / {view.posterParts}
                </span>
                <button type="button" aria-disabled={part === view.posterParts} onClick={() => turn(part + 1)}>
                  下一段
                </button>
              </>
            )}
            {!part && zoom && (
              <button type="button" className="evidence-toggle" onClick={overview ? show : full}>
                <Scan size={17} />
                {overview ? (resumes ? '返回局部并跟随' : '返回局部') : n.posterPartial ? '看选区' : '看全图'}
              </button>
            )}
          </>
        )}
        {/* Keep the same native button through selection and cancellation.
            Removing it here drops keyboard focus onto the page. */}
        {(selecting || !part) && (
          <button
            type="button"
            aria-keyshortcuts={selecting ? 'Escape' : undefined}
            onClick={selecting ? cancel : startSelection}
          >
            {selecting ? '拖出要看的范围 · 取消' : (
              <>
                <ScanSearch size={17} />
                框选
              </>
            )}
          </button>
        )}
        {!selecting && view && (
          <button type="button" onClick={() => change(null)}>
            <Undo2 size={17} />
            跟随
          </button>
        )}
      </span>
    </span>
  )
}
