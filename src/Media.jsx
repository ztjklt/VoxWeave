import { manualPen } from './pen/manual.js'
import { PenStamp } from './pen/PenStamp.jsx'
import { systemFor } from './visualSystem.js'
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { brushArrival } from './brushArt.js'
import { portraits, localPrints } from './inkArt.js'
import { nativeTheme } from './visualIdentity.js'
import { printFor } from './themeArt.js'
import { hasPixels, isGif, stillFrame } from './artFallback.js'
export { decodeForExport, isGif, stillFrame } from './artFallback.js'
import './brushArt.css'

export const imageTypes = 'image/png,image/jpeg,image/webp,image/avif,image/gif'
export function readImage(blob, mb = 6) {
  return new Promise((resolve, reject) => {
    if (!imageTypes.split(',').includes(blob.type) || blob.size > mb * 1024 * 1024)
      return reject(Error('请选择 ' + mb + ' MB 以内的 GIF、PNG、JPG、WebP 或 AVIF 图片'))
    const reader = new FileReader()
    reader.onload = async () => {
      const image = new Image()
      image.src = reader.result
      try {
        await image.decode()
        if (!image.naturalWidth || image.naturalWidth * image.naturalHeight > 32000000) throw Error()
        resolve(reader.result)
      } catch {
        reject(Error('无法解码或分辨率过高，请换一张图片'))
      }
    }
    reader.onerror = () => reject(Error('读取图片失败'))
    reader.readAsDataURL(blob)
  })
}

function ArtText({ alt }) {
  return typeof alt === 'string' && alt.trim() ? <span>{alt}</span> : null
}
function Frozen({ src, alt, className }) {
  const [frame, set] = useState()
  useEffect(() => {
    let active = true
    stillFrame(src)
      .then((r) => active && set(r || null))
      .catch(() => active && set(null))
    return () => {
      active = false
    }
  }, [src])
  if (frame === null) return <ArtText alt={alt} />
  return <img className={className} data-art-still="" src={frame} alt={alt} draggable="false"
    onError={() => set(null)} onLoad={e => { if (!hasPixels(e.currentTarget)) set(null) }} />
}
function GifArtwork(props) {
  const [quiet, setQuiet] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  useLayoutEffect(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setQuiet(preference.matches)
    preference.addEventListener('change', update)
    return () => preference.removeEventListener('change', update)
  }, [])
  if (quiet || props.visuals?.motion === false) {
    return <Frozen key={props.src} className={props.fieldClass} src={props.src} alt={props.alt} />
  }
  return <Print {...props} />
}
export function Artwork(props) {
  return isGif(props.src) ? <GifArtwork {...props} /> : <Print {...props} />
}
function Print({ src, alt, visuals, fieldClass, preservePixels }) {
  // InfiniteStage already selected the approved source for this theme.
  const image = fieldClass ? src : printFor(src, visuals?.theme)
  // Keep the exact byte check per mounted source. An evidence board needs
  // an actual image for its intrinsic size, even with a valid pen marker.
  const drawn = useMemo(() => !preservePixels &&
    (fieldClass === 'field-art' || fieldClass === 'album-original') && manualPen(image),
    [preservePixels, fieldClass, image])
  if (drawn) return <PenStamp id={drawn} fieldClass={fieldClass}/>
  return <PrintImage key={image} image={image} alt={alt} fieldClass={fieldClass} motion={visuals?.motion !== false} />
}
function PrintImage({ image, alt, fieldClass, motion }) {
  const ref = useRef(null)
  const [unavailable, fail] = useState(false)
  useLayoutEffect(() => {
    if (!unavailable && motion && !fieldClass) return brushArrival(ref.current)
  }, [image, motion, fieldClass, unavailable])
  if (unavailable) return <ArtText alt={alt} />
  const lost = () => fail(true)
  return (
    <img
      ref={ref}
      data-brush-print=""
      className={fieldClass || (localPrints.has(image) ? 'ink-print' : undefined)}
      src={image}
      onError={lost}
      onLoad={e => { if (!hasPixels(e.currentTarget)) lost() }}
      alt={alt}
      draggable="false"
    />
  )
}

// Reactions annotate the phrase without replacing its content.
export function Reaction({ mood, theme, text = '' }) {
  if ((nativeTheme(theme) === 'ink' || !['wow', 'cheer'].includes(mood)) && Object.hasOwn(portraits, mood)) {
    const [label, ...choices] = portraits[mood]
    // The same utterance keeps its illustration on stage and in the replay.
    let hash = 0
    for (const ch of text) hash = (Math.imul(hash, 31) + ch.codePointAt(0)) >>> 0
    return (
      <img
        className="reaction ink-portrait"
        src={choices[hash % choices.length]}
        alt={label}
        draggable={false}
      />
    )
  }
  const wow = mood === 'wow'
  const sketch = theme === 'sketch'
  const night = theme === 'night'
  const swatch = systemFor(theme)?.colors
  const ink = swatch ? swatch.primary : sketch ? '#35445a' : night ? '#a8cffb' : '#5065bd'
  const accent = swatch ? swatch.accent : sketch ? '#dfa34a' : night ? '#ffce7c' : '#fc9457'
  return (
    <svg
      className="reaction"
      viewBox="0 0 60 60"
      aria-label={wow ? '惊喜' : '欢呼'}
      role="img"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {sketch ? (
        <>
          <path d="M14 43 Q27 36 46 35 M13 48 Q28 41 45 40" stroke="#f2cb70" strokeWidth="6" opacity=".52" />
          {wow ? (
            <g transform="rotate(9 29 28)">
              <path
                d="M30 11 Q31 22 42 25 Q32 27 31 42 Q28 29 17 27 Q28 23 30 11Z"
                fill="#fffdf3"
                stroke={ink}
                strokeWidth="2.25"
              />
              <path
                d="M28 15 Q28 23 16 26 M33 36 Q34 30 42 26 M12 19 l-5 -4 M18 14 l-2 -6 M44 40 l5 4"
                stroke={ink}
                strokeWidth="1.45"
              />
              <path
                d="M46 5 Q46 12 53 12 Q46 13 46 20 Q45 14 39 13 Q45 12 46 5"
                stroke={accent}
                strokeWidth="1.9"
              />
            </g>
          ) : (
            <g stroke={ink} strokeWidth="2.15">
              <path d="M11 46 Q17 31 22 23 Q22 31 37 37 Q26 42 11 46 Z M17 34 l6 7 M20 29 q4 6 10 10 M28 25 Q26 9 34 9 C40 12 34 16 31 11 M34 29 Q47 21 50 26 L46 32 Q50 35 54 33 M43 8 l3 10 m-7 -3 l11 -4" />
              <path d="M16 13 l2 4 M41 44 l3 3 M51 19 l2 -3" stroke={accent} />
            </g>
          )}
        </>
      ) : (
        <>
          <circle cx="30" cy="30" r="24" fill={swatch ? swatch.surface : night ? '#253d60' : '#eef1ff'} />
          {wow ? (
            <path d="M27 11 Q29 26 44 30 Q29 32 27 48 Q24 33 10 30 Q24 27 27 11Z" fill={ink} />
          ) : (
            <path
              d="M13 46 L22 20 Q25 31 39 36 Z M32 22 Q31 10 36 12 M37 27 Q46 21 49 25 M42 42 L45 45"
              stroke={ink}
              strokeWidth="3"
            />
          )}
          <path d="M44 8 Q45 15 52 16 Q45 17 44 24 Q43 17 36 16 Q43 15 44 8" fill={accent} />
          <circle cx="43" cy="40" r="2.4" fill={accent} />
        </>
      )}
    </svg>
  )
}
