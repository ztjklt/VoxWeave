import React, { useLayoutEffect, useRef, useState } from 'react'
import { bookLeaf, projectBook } from './bookMesh.js'

const point = (x, y, z) =>
  projectBook(x, y, z)
    .map((n) => n.toFixed(1))
    .join(',')
const steps = (from, to, fn, n = 12) =>
  Array.from({ length: n + 1 }, (_, i) => fn(from + ((to - from) * i) / n))
const path = (points) => 'M' + points.join('L') + 'Z'

function Paper({ turn, landscape = false }) {
  const vertex = bookLeaf(turn)
  function p(u, v) {
    const { x, y, z } = vertex(u, v)
    return point(x, y, z)
  }
  const zone = (lo, hi, top, bottom) =>
    path([...steps(lo, hi, (u) => p(u, top)), ...steps(hi, lo, (u) => p(u, bottom))])
  return (
    <g>
      <path d={zone(0, 1, 0, 1)} fill="#fff7de" stroke="#dba969" strokeWidth=".85" />
      {Array.from({ length: 18 }, (_, i) => {
        const u = i / 18,
          t = (i + 1) / 18
        const shade = 1 - vertex((u + t) / 2, 0).light + 0.42 * Math.exp(-u * 10)
        const color =
          'rgb(' + [255 - 38 * shade, 251 - 63 * shade, 232 - 86 * shade].map(Math.round).join(',') + ')'
        return (
          <path
            key={i}
            fill={color}
            stroke={color}
            strokeWidth=".55"
            d={path([p(u, 0), p(t, 0), p(t, 1), p(u, 1)])}
          />
        )
      })}
      {landscape ? (
        <>
          <path d={zone(0.16, 0.85, 0.16, 0.59)} fill="#b8d9c8" />
          <path
            d={path(
              steps(0, 2 * Math.PI, (a) => p(0.68 + 0.09 * Math.cos(a), 0.29 + 0.08 * Math.sin(a)), 24),
            )}
            fill="#ffda80"
          />
          <path
            d={path([
              p(0.16, 0.48),
              p(0.39, 0.26),
              p(0.63, 0.49),
              p(0.85, 0.33),
              ...steps(0.85, 0.16, (u) => p(u, 0.59)),
            ])}
            fill="#579980"
          />
          <path
            d={path([
              p(0.16, 0.47),
              p(0.4, 0.54),
              p(0.64, 0.39),
              p(0.85, 0.53),
              ...steps(0.85, 0.16, (u) => p(u, 0.59)),
            ])}
            fill="#265e54"
          />
        </>
      ) : (
        <path d={zone(0.38, 0.84, 0.16, 0.25)} fill="#cd5534" />
      )}
      {(landscape ? [0.69, 0.8] : [0.37, 0.48, 0.59, 0.7, 0.81]).map((v) => (
        <path
          key={v}
          d={zone(v > 0.76 && !landscape ? 0.42 : 0.16, v > 0.76 && landscape ? 0.62 : 0.84, v, v + 0.035)}
          fill="#bd8b50"
          opacity=".68"
        />
      ))}
    </g>
  )
}

function Binding({ side }) {
  const leaf = bookLeaf(side < 0 ? 1 : 0)
  const board = (u, v, depth) => point(side * 104 * u, v * 124 - 62, 11 * u - 12 - depth)
  const panel = (d) => path([board(0, 0, d), board(1, 0, d), board(1, 1, d), board(0, 1, d)])
  function edge(u, v, depth) {
    const { x, y, z } = leaf(u, v)
    return point(x, y, z - depth * (z - 10 * u + 10))
  }
  const section = (d) => [edge(1, 0, d), ...steps(1, 0, (u) => edge(u, 1, d))]
  return (
    <g>
      <path d={panel(8)} stroke="#163934" strokeWidth="5" strokeLinejoin="round" fill="#163934" />
      <path d={panel(4)} stroke="#27554b" strokeWidth="5" strokeLinejoin="round" fill="#27554b" />
      <path d={panel(0)} stroke="#73ad92" strokeWidth="2" strokeLinejoin="round" fill="#34796a" />
      <path d={path([...section(0), ...section(1).reverse()])} fill="#d9a564" />
      {[0.22, 0.5, 0.77].map((d) => (
        <path key={d} d={'M' + section(d).join('L')} fill="none" stroke="#ffe5ad" strokeWidth="1.35" />
      ))}
    </g>
  )
}

const base = (
  <>
    {[0, 1, 2, 3].map((i) => (
      <ellipse
        key={i}
        cx="135"
        cy="159"
        rx={117 - i * 5}
        ry={23 - i * 3}
        transform="rotate(-4 135 159)"
        fill="#173e32"
        opacity=".057"
      />
    ))}
    <path d="M132 155Q144 194 159 154Z" fill="#173e36" />
    <Binding side={-1} />
    <Binding side={1} />
    <path d="M81 148L87 193L97 184L108 190L101 143Z" fill="#b83e27" />
    <path d="M83 149L89 189L97 181L106 186L100 146Z" fill="#ed6b40" />
    <Paper turn={0} landscape />
    <Paper turn={1} />
    <path d="M48 21Q50 34 63 36Q50 38 48 51Q46 38 33 36Q46 34 48 21Z" fill="#d75532" />
    <path d="M21 48V60M15 54H27M212 16V31M205 23.5H219" fill="none" stroke="#468777" strokeWidth="4" />
  </>
)

export function OpeningBook({ motion = false }) {
  const [turn, setTurn] = useState(1)
  const eligible = useRef(motion)
  useLayoutEffect(() => {
    if (!motion) eligible.current = false
    if (
      !eligible.current ||
      typeof window === 'undefined' ||
      !window.matchMedia ||
      typeof requestAnimationFrame !== 'function'
    )
      return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (reduced.matches) return
    const start = performance.now()
    let frame
    function tick(now) {
      const t = Math.min(1, Math.max(0, (now - start) / 1940))
      setTurn(t * t * (3 - 2 * t))
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    function finish() {
      cancelAnimationFrame(frame)
      setTurn(1)
    }
    tick(start)
    reduced.addEventListener('change', finish)
    return () => {
      cancelAnimationFrame(frame)
      reduced.removeEventListener('change', finish)
    }
  }, [motion])
  return (
    <svg className="opening-book" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 200">
      {base}
      {motion && turn < 1 && (
        <g data-turning-leaf="">
          <Paper turn={turn} />
        </g>
      )}
    </svg>
  )
}
