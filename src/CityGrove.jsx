import React, { memo } from 'react'
import './cityGrove.css'

const ink = '#173f3d'
const pine = '#245b50'
const gold = '#f5b24e'
const cream = '#fff3d5'

// Dimetric projection. A run of eight on either ground axis rises or drops
// three screen units. Vertical edges stay vertical, including during assembly.
const along = 'matrix(1 .375 0 1 0 0)'
const across = 'matrix(1 -.375 0 1 0 0)'
const place = (x, y, size = 1) => `translate(${x} ${y}) scale(${size})`
const time = (ms) => ms + 'ms'

function Enter({ at, x = 0, y = 0, size = 1, children }) {
  return (
    <g transform={place(x, y, size)}>
      <g className="cg-enter" style={{ '--cg-at': time(at) }}>
        {children}
      </g>
    </g>
  )
}

function Stroke({ at, ...props }) {
  return <path className="cg-stroke" style={{ '--cg-at': time(at) }} pathLength="1" fill="none" {...props} />
}

function Sky({ forest }) {
  return (
    <>
      <Enter x={forest ? 352 : 337} y={70} at={290}>
        <circle r="44" fill="#f4bb61" />
        <path
          d="M-70 -5H-52Q-47 -14 -41 -13Q-29 -33 -16 -17Q-4 -18 -1 -10H16L21 -5Z"
          fill="#fff4cf"
          opacity=".91"
        />
        <path d="M1 15H25Q33 6 41 10Q53 -1 62 13L78 15Z" fill="#ffefbf" />
      </Enter>
      <g
        stroke={ink}
        strokeWidth="2.7"
        transform={forest ? 'translate(-25 -3) scale(.86)' : 'translate(-2 -2) scale(.86)'}
      >
        <Stroke at={1230} d="M89 39Q96 38 102 45Q105 35 115 34" />
        <Stroke at={1430} d="M127 22Q133 19 138 26Q140 20 148 20" />
        <Stroke at={1550} d="M142 38Q149 38 153 43Q156 37 161 36" />
      </g>
    </>
  )
}

const slab = 'M18 162L229 83L251 83L462 162V170L251 249H229L18 170Z'

function Land({ forest = false, children }) {
  return (
    <>
      <Stroke d={slab} at={0} stroke={pine} strokeWidth="2.6" />
      <g className="cg-ground">
        <path d="M3 192L250 121L477 198L260 282H223Z" fill={ink} opacity=".1" />
        <path d="M12 192L240 109L468 194L250 277H229Z" fill={ink} opacity=".18" />
        <path d="M18 166L240 246L462 166V193L251 272H229L18 193Z" fill={forest ? '#70472e' : '#82715a'} />
        <path d="M18 166L229 242V272L18 193Z" fill={forest ? '#b77e4d' : '#b6a07a'} />
        <path d="M18 170L229 249H251L462 170V185L251 264H229L18 185Z" fill={forest ? '#ac643d' : '#a28a66'} />
        <path d="M18 170L229 249V264L18 185Z" fill={forest ? '#d49a5f' : '#d5bc91'} />
        <path d="M18 170L229 249H251L462 170V177L251 256H229L18 177Z" fill={forest ? '#436b49' : '#736955'} />
        <path d="M18 170L229 249V256L18 177Z" fill={forest ? '#8da158' : '#ad9166'} />
        <path
          d="M31 187L38 184L48 190L41 194ZM64 203L71 200L75 206ZM112 217L116 214L124 221L118 222ZM175 242L184 239L188 245L180 249ZM197 252L201 251L202 254ZM270 254L275 247L282 250L277 256ZM337 226L343 223L345 226L337 231ZM403 207L407 200L416 200L410 205Z"
          fill="#fce2ab"
          opacity=".61"
        />
        <path
          d="M18 181L229 260H251L298 242M324 232L462 181"
          stroke="#603f2b"
          opacity=".26"
          strokeDasharray="14 6 27 5"
          fill="none"
        />
        <path d={slab} fill={forest ? '#aec477' : '#f1d6a1'} />
        {children}
      </g>
    </>
  )
}

const palettes = {
  russet: ['#9e482d', '#d87332', '#f6ae3e', '#ffda72'],
  elm: ['#205245', '#42805c', '#80a453', '#c3ce6b'],
  willow: ['#214d41', '#397768', '#66a68a', '#aecb80'],
  fir: ['#153f3b', '#216157', '#348470', '#76aa85'],
  cedar: ['#204941', '#377458', '#6b994d', '#b2c562'],
  blue: ['#153e41', '#275a58', '#438075', '#84b89c'],
}

function Crown({ hue = 'elm' }) {
  const [shade, mid, light, gleam] = palettes[hue]
  return (
    <>
      <path
        d="M-8 -3L-4 -13L-6 -39L-21 -55L-17 -53L-5 -46L0 -73L4 -42L17 -57L21 -58L3 -34L5 -10L9 0L0 2Z"
        fill="#734124"
      />
      <path d="M-6 -2L-3 -14L-5 -38L-14 -49L-2 -41L1 -61L-1 -8L-2 0Z" fill="#b66d3c" />
      <path
        d="M-15 -38Q-40 -38 -37 -57Q-46 -77 -26 -82Q-22 -109 5 -98Q26 -104 30 -81Q45 -72 37 -58Q39 -42 20 -40Q10 -32 -2 -45Z"
        fill={shade}
      />
      <path
        d="M-25 -43Q-43 -50 -34 -67Q-41 -76 -26 -82Q-20 -110 8 -98Q23 -100 27 -87Q17 -91 15 -78Q24 -86 31 -74Q36 -60 21 -58L26 -52Q15 -43 8 -52Q9 -65 -7 -65Q0 -56 -9 -51L-16 -56Q-25 -57 -25 -43Z"
        fill={mid}
      />
      <path
        d="M-37 -57Q-44 -75 -29 -81Q-26 -95 -15 -98Q-3 -106 8 -97Q25 -100 28 -85Q13 -92 8 -81Q7 -88 -8 -83Q-14 -81 -11 -72Q-19 -76 -25 -69Q-24 -63 -37 -57Z"
        fill={light}
      />
      <path
        d="M-30 -81Q-26 -96 -14 -98Q-2 -105 8 -97Q17 -98 22 -93Q4 -97 -2 -90Q-12 -95 -16 -83Q-24 -87 -30 -81Z"
        fill={gleam}
      />
      <path
        d="M-28 -63l5 -2M-17 -77l3 -2M-6 -89l6 -2M12 -66l4 -3M21 -72l2 1M-21 -53l4 -2"
        stroke={gleam}
        strokeWidth="2.7"
      />
    </>
  )
}

function Tree({ x, y, size, hue, at = 760 }) {
  return (
    <Enter {...{ x, y, size, at }}>
      <ellipse cx="11" cy="2" rx="32" ry="8" fill={ink} opacity=".18" />
      <Crown hue={hue} />
    </Enter>
  )
}

function Shrub({ x, y, size = 1, hue = 'elm' }) {
  const [shade, mid, light, gleam] = palettes[hue]
  return (
    <g transform={place(x, y, size)}>
      <ellipse cx="4" cy="0" rx="20" ry="5" fill={ink} opacity=".25" />
      <path d="M-18 0Q-22 -12 -12 -12Q-6 -26 6 -16Q15 -17 14 -8Q22 -8 18 1Q0 6 -18 0Z" fill={shade} />
      <path d="M-18 0Q-22 -12 -12 -12Q-6 -26 6 -16Q15 -17 14 -8Q6 -12 3 -6Q-5 -12 -9 -2Z" fill={mid} />
      <path d="M-18 -5Q-18 -12 -10 -13Q-6 -24 7 -16Q1 -15 -3 -10Q-11 -13 -11 -7Z" fill={light} />
      <path d="M-12 -9l2 -1M-4 -16l3 -1M4 -6l3 -2" stroke={gleam} strokeWidth="2.3" />
    </g>
  )
}

// A roof sheet has a shaded fascia, curved pans and a raised ridge. The
// individual spans slide independently along the timber frame.
function Roof({ count = 3, width = 32, depth = 28, height = 21, colour = 'red', fixed = false }) {
  const run = width * count
  const rise = height + depth * 0.75
  const cup = 5
  const edge = (i) => (i === 0 || i === count ? -cup : 0)
  return (
    <g transform={along} className={'cg-roof cg-' + colour}>
      {Array.from({ length: count }, (_, i) => {
        const a = edge(i),
          b = edge(i + 1)
        return (
          <g key={i} transform={place(i * width, 0)}>
            <g className={fixed ? '' : 'cg-tiles'} style={{ '--cg-bay': i }}>
              <path d={`M0 ${a}L${width} ${b}v6L0 ${a + 6}Z`} fill="#512f23" />
              <path
                d={`M0 ${a}L${depth} ${a - rise}L${width + depth + 0.5} ${b - rise}L${width + 0.5} ${b}Z`}
                fill="var(--cg-tile)"
              />
              <path
                d={`M0 ${a}L${width} ${b}M${depth} ${a - rise + 4}L${depth + width} ${b - rise + 4}`}
                stroke="var(--cg-deep)"
                strokeWidth="3"
              />
              {Array.from({ length: 6 }, (_, j) => {
                const x = (width * j) / 6
                const y = a + ((b - a) * j) / 6
                return (
                  <path
                    key={j}
                    d={`M${x + 1.8} ${y}l${depth} -${rise}`}
                    fill="none"
                    stroke={j % 3 ? 'var(--cg-rib)' : 'var(--cg-deep)'}
                    strokeWidth={j % 3 ? 2.8 : 2.2}
                  />
                )
              })}
              <path d={`M${depth} ${a - rise}l${width} ${b - a}`} stroke="var(--cg-deep)" strokeWidth="6" />
              <path
                d={`M${depth} ${a - rise - 2.4}l${width} ${b - a}`}
                stroke="var(--cg-glint)"
                strokeWidth="2.2"
              />
              <path d={`M0 ${a}l${width} ${b - a}`} stroke="var(--cg-glint)" strokeWidth="1.4" />
              {i === 0 && (
                <path d={`M${depth + 5} ${-rise - 5}q-10 0 -10 -8l6 2 1 4Z`} fill="var(--cg-deep)" />
              )}
              {i === count - 1 && (
                <path d={`M${depth + width - 4} ${-rise - 5}q11 0 11 -8l-6 2 -2 4Z`} fill="var(--cg-deep)" />
              )}
            </g>
          </g>
        )
      })}
      <g transform={place(run, 0)}>
        <g className={fixed ? '' : 'cg-tiles'} style={{ '--cg-bay': count - 1 }}>
          <path
            d={`M0 0L${depth} ${-rise - 4}L${2 * depth} ${-depth * 1.5}L${depth} ${-depth * 0.75 - 3}Z`}
            fill="#683e2a"
          />
          {height >= 20 && (
            <>
              <path d={`M9 -10L${depth} ${-rise + 2}L${2 * depth - 8} ${-depth * 1.5 - 4}Z`} fill="#ae6540" />
              <path
                d={`M12 -13L${depth} ${-rise + 5}L${2 * depth - 11} ${-depth * 1.5 - 6}M${depth} ${-rise + 5}V${-depth * 0.75 - 7}`}
                fill="none"
                stroke="#efb65e"
                strokeWidth="1.8"
              />
            </>
          )}
          <path
            d={`M0 -6L${depth} ${-rise - 6}L${2 * depth} ${-depth * 1.5 - 6}v6L${depth} ${-rise}L0 0Z`}
            fill="var(--cg-deep)"
          />
          <path
            d={`M0 -4L${depth} ${-rise - 4}L${2 * depth} ${-depth * 1.5 - 4}`}
            fill="none"
            stroke="var(--cg-glint)"
            strokeWidth="2"
          />
        </g>
      </g>
    </g>
  )
}

function Lantern({ x, y, size = 1 }) {
  return (
    <g transform={place(x, y, size)}>
      <path d="M0 -11V13" stroke="#984222" strokeWidth="2.2" />
      <path d="M-3 9H3L4 16H-4Z" fill={gold} />
      <ellipse rx="8" ry="9" fill="#bb3924" />
      <ellipse cx="-1.5" cy="-1" rx="6.4" ry="6.8" fill="#f3612e" />
      <path d="M-3 -5Q-7 -1 -3 4M-4 -9H4M-4 8H4" fill="none" stroke="#ffe28b" strokeWidth="2" />
    </g>
  )
}

function Gate() {
  return (
    <g transform={place(163, 131)}>
      <Enter at={390}>
        <path d="M-9 1L37 -19L121 11L72 35Z" fill={ink} opacity=".26" />
        <g transform={along}>
          <path d="M0 0V-44H65V0H49V-14A16 16 0 0 0 17 -14V0Z" fill="#da7b49" />
          <path d="M0 0V-7H17V0ZM49 0V-7H65V0ZM0 -37V-46H65V-37Z" fill="#af502e" />
          <path d="M17 0V-14A16 16 0 0 1 49 -14V0Z" fill="#492f26" />
          <path d="M14 0V-14A19 19 0 0 1 52 -14V0" stroke={cream} strokeWidth="3.8" fill="none" />
          <path d="M5 -14h4M54 -27h7M19 -37h9" stroke="#f09855" strokeWidth="3" />
          <path d="M65 0L99 -25V-70L65 -44Z" fill="#8d412b" />
          <path d="M65 0L99 -25V-32L65 -7Z" fill="#713524" />
          <path d="M71 -24L91 -39V-47L71 -32Z" fill="#de7234" />
        </g>
      </Enter>
      <Enter at={630} x={-10} y={-44}>
        <Roof count={3} width={28} depth={24} height={13} colour="blue" fixed />
      </Enter>
      <Enter at={805} x={13} y={-57}>
        <g transform={along}>
          <path d="M0 0H60V-26H0Z" fill="#f1ac56" />
          <path d="M60 0L86 -19.5V-46L60 -26Z" fill="#963821" />
          <path d="M0 0H60M0 -24H60M0 -6H60" stroke="#9e3e28" strokeWidth="4" />
          {[6, 22, 38].map((x) => (
            <g key={x} transform={place(x, -7)}>
              <path d="M0 0V-13H12V0Z" fill="#452922" />
              <path d="M3 -1V-12M9 -1V-12" stroke="#d67a39" strokeWidth="2" />
            </g>
          ))}
          <path d="M67 -10L79 -19V-32L67 -23Z" fill="#562d24" />
        </g>
      </Enter>
      <Enter at={950} x={2} y={-86}>
        <Roof count={3} width={26} depth={19} height={14} colour="blue" fixed />
      </Enter>
      <Enter at={1370}>
        <Lantern x={6} y={-31} size={0.72} />
        <Lantern x={60} y={-11} size={0.72} />
      </Enter>
    </g>
  )
}

function Bay({ i }) {
  return (
    <g transform={place(32 * i, 0)}>
      <g className={i === 1 ? 'cg-wall cg-door' : 'cg-wall'} style={{ '--cg-bay': i }}>
        <path d="M0 0V-58H32.5V0Z" className="cg-pigment" fill="var(--cg-lime)" />
        <path d="M3 -48H29V-39H3Z" fill="#d89c5e" />
        <path d="M7 -46V-41M13 -46V-41M19 -46V-41M25 -46V-41" stroke={cream} strokeWidth="3.5" />
        {i === 1 ? (
          <>
            <path d="M4 0V-36H28V0Z" fill="#543427" />
            <path d="M8 -3V-31H14V-3ZM18 -3V-31H24V-3Z" fill="#92442c" />
            <path d="M13 -14h.1M19 -14h.1" stroke="#edb055" strokeWidth="2.8" />
            <path d="M1 1H31" stroke="#f6dbab" strokeWidth="4" />
          </>
        ) : (
          <>
            <path d="M5 -14V-34H27V-14Z" fill="#2e5047" />
            <path d="M8 -18V-30H24V-18Z" className="cg-pigment" fill="var(--cg-window)" />
            <path d="M16 -34V-14M7 -25H25M10 -31V-16M22 -31V-16" stroke="#6c4834" strokeWidth="1.8" />
            <path d="M3 -13H29" stroke="#a55a36" strokeWidth="3" />
            <path d="M3 -11H29" stroke="#e7ae68" strokeWidth="1.2" />
          </>
        )}
        <path d="M1 -54V0M31 -54V0M1 -37H31" stroke="#92432c" fill="none" strokeWidth="2.6" />
      </g>
    </g>
  )
}

function Rubble() {
  return (
    <g className="cg-rubble">
      <path d="M-2 -6L26 -16L112 10L93 24L29 16Z" fill="#754a31" opacity=".23" />
      <path
        d="M-4 1L0 -10L11 -14L16 -21L32 -26L49 -14L68 -16L89 -8L108 -10L127 1L93 17L73 16L61 22L35 15Z"
        fill="#aa643f"
      />
      <path
        d="M-4 1L0 -10L11 -14L16 -21L32 -26L15 -7L44 -15L68 -16L55 -8L82 -9L97 2L76 1L58 14L34 5L18 10Z"
        fill="#e19e60"
      />
      <path d="M12 4L25 -3L44 2L31 10ZM72 10L89 3L109 8L91 15ZM45 -20L54 -25L70 -19L61 -14Z" fill="#ffdc99" />
      <path
        d="M0 -5L11 -12L21 -11L9 -4ZM34 13L52 7L58 14L42 17ZM62 -3L74 -9L84 -6L72 1ZM89 -5L98 -12L117 -6L109 -3Z"
        fill="#9b402a"
      />
      <path d="M19 -6L76 14M40 6L93 -14" stroke="#733f29" strokeWidth="6" />
      <path d="M19 -8L76 12M40 4L93 -16" stroke="#d99149" strokeWidth="2.3" />
    </g>
  )
}

// Trace just outside the eaves and plinth in the house's own coordinates.
const boundary =
  'M-8 4L-8 -50Q-16 -52 -13 -60L19 -99Q22 -102 30 -98L138 -57L144 -60L172 -36L152 -29L152 20Q152 23 148 24L101 43Q98 45 93 42L-5 9Q-9 8 -8 4Z'

function Boundary() {
  return (
    <g className="cg-boundary" fill="none" opacity="0" strokeDasharray="6.5 6">
      <path d={boundary} stroke={cream} strokeWidth="4.9" />
      <path className="cg-survey" d={boundary} stroke="#b65334" strokeWidth="2.9" />
    </g>
  )
}

function House({ x, y, size = 1, colour = 'red', delay = 0 }) {
  return (
    <g transform={place(x, y, size)} style={{ '--cg-house': time(delay) }}>
      <Enter at={510 + delay}>
        <path d="M-7 2L46 -18L169 15L107 49Z" fill={ink} opacity=".22" />
        <g transform={along}>
          <path d="M-4 1L53 -42H153L96 1Z" fill="#96795a" />
          <path d="M4 -5L48 -38H141L96 -5Z" fill="#d7ab70" />
          <path d="M-4 1V6H98L154 -36V-41L98 1Z" fill="#82634c" />
          <path d="M2 1V-4H35V1ZM62 1V-6H77V-11H90V-5H97V1Z" fill="#c38555" />
          <path d="M-4 1H98L154 -41" stroke="#f3ca86" strokeWidth="2.3" fill="none" />
        </g>
        <g transform={along}>
          <g className="cg-frame">
            <path
              d="M0 0V-56L26 -97L52 -76V-39M32 0V-56L58 -97L84 -76V-39M64 0V-56L90 -97L116 -76V-39M96 0V-56L122 -97L148 -76V-39M26 -97H122M0 -56H96M52 -76H148"
              fill="none"
              stroke="#a55730"
              strokeWidth="4"
            />
            <path
              d="M0 -57L26 -98H122M32 -57L58 -98M64 -57L90 -98M96 -57L122 -98M0 -57H96"
              stroke="#ffd480"
              strokeWidth="1.8"
              fill="none"
            />
          </g>
        </g>
        <g transform={place(96, 36)}>
          <g transform={across}>
            <g className="cg-wall cg-end" style={{ '--cg-bay': 2 }}>
              <path d="M0 0V-56L26 -79L52 -56V0Z" fill="#c8a575" />
              <path d="M0 -51L26 -75L52 -51Z" fill="#ebc286" />
              <path d="M1 -55H52M26 -75V-55M0 -6H52" stroke="#834432" strokeWidth="4" />
              <path d="M43 -18V-32H50V-18Z" fill="#835237" />
              <circle cx="24" cy="-31" r="11.5" fill="#fff0c6" />
              <circle cx="24" cy="-31" r="8.8" fill="#365247" />
              <path d="M15 -31H33M24 -40V-22M19 -37V-25M29 -37V-25" stroke="#b38b54" strokeWidth="1.7" />
              <path d="M4 -10H11M38 -14H43M34 -10H37M42 -42H48" stroke="#a67d56" strokeWidth="2.6" />
            </g>
          </g>
        </g>
        <g transform={along}>
          {[0, 1, 2].map((i) => (
            <Bay i={i} key={i} />
          ))}
          <g className="cg-beam">
            <path d="M-4 -55H100V-48H-4Z" fill="#522c21" />
            <path d="M-3 -49H99" stroke="#ba642d" strokeWidth="2" />
            <path d="M-3 -54H99" stroke="#fff1b3" strokeWidth="2" strokeDasharray="3 7" />
          </g>
        </g>
        <g transform={place(9, 6)}>
          <Rubble />
        </g>
      </Enter>
      <Enter at={875 + delay} x={-9} y={-54}>
        <Roof width={38} depth={32} colour={colour} />
      </Enter>
      <Enter at={1190 + delay}>
        <Boundary />
        <g transform={place(13, 16, 0.91)}>
          <g className="cg-plant">
            <ellipse rx="13" ry="3.8" fill={ink} opacity=".23" />
            <path d="M-9 -12H9L6 0H-6Z" fill="#ad4b2e" />
            <path d="M-9 -12H-2L0 0H-6Z" fill="#d97538" />
            <path d="M-10 -10H10" stroke="#f4aa52" strokeWidth="3.6" />
            <Shrub x={0} y={-13} size={0.67} hue="willow" />
            <path d="M-5 -18l1 -1M4 -17l1 -1" stroke="#ffc74f" strokeWidth="4" />
          </g>
        </g>
        <g className="cg-trim">
          <Lantern x={3} y={-37} />
          <Lantern x={92} y={-4} />
        </g>
        <g transform={along}>
          <g className="cg-scaffold">
            <path
              d="M-7 9V-72M25 9V-72M57 9V-72M89 9V-72M-12 -12H96M-12 -40H96M-12 -62H96"
              fill="none"
              stroke="#784221"
              strokeWidth="4"
            />
            <path
              d="M-7 7V-72M25 7V-72M57 7V-72M89 7V-72M-12 -13H96M-12 -41H96M-12 -63H96M-7 2L25 -40L-7 -62M57 -12L89 -40L57 -62"
              fill="none"
              stroke="#f2a840"
              strokeWidth="2.1"
            />
            <path
              d="M-8 -39H90M-7 -13H90"
              stroke="#783d25"
              strokeWidth="6"
              strokeDasharray="4 28"
              strokeLinecap="butt"
            />
          </g>
        </g>
      </Enter>
    </g>
  )
}

// Follow the exposed section below the streets. Reveal the ink with its
// paper edge, so the dashes keep their place as each bend is drawn.
const tunnel = [
  'M39 191C67 196 70 200 90 210S129 230 159 233',
  'M159 233C189 236 214 263 240 261S272 253 301 243',
  'M301 243C330 233 335 225 361 222S405 193 441 191',
]

function Underground() {
  return (
    <g className="cg-underground" opacity="0" fill="none">
      {tunnel.map((d, i) => (
        <g className="cg-tunnel" key={d} style={{ '--cg-at': time(i * 330) }}>
          <path d={d} stroke={cream} strokeWidth="8" />
          <path d={d} stroke="#28585b" strokeWidth="5.3" />
          <path d={d} stroke="#ffda87" strokeWidth="1.9" strokeDasharray="5 7" />
          {i === 0 && <circle cx="39" cy="191" r="4.5" fill={cream} stroke={ink} strokeWidth="2.3" />}
          {i === 2 && <circle cx="441" cy="191" r="4.5" fill={cream} stroke={ink} strokeWidth="2.3" />}
        </g>
      ))}
    </g>
  )
}

function Canal() {
  return (
    <>
      <path d="M418 149L196 232L229 249H251L462 170V162Z" fill="#4a8c82" />
      <path d="M453 160L220 246L229 249H251L462 170V162Z" fill="#79b6a2" />
      <path d="M202 236L418 155L431 158L214 240Z" fill="#34786e" />
      <path d="M195 234L417 151" stroke="#886f51" strokeWidth="9" strokeLinecap="butt" />
      <path d="M193 231L415 148" stroke="#fae2a8" strokeWidth="5" strokeLinecap="butt" />
      <path
        d="M219 234l16 -6M247 240l30 -11M320 205l18 -7M341 206l32 -12M392 178l11 -4M410 178l25 -9"
        fill="none"
        stroke="#cde0ba"
        strokeWidth="2.4"
      />
    </>
  )
}

function Bridge() {
  return (
    <Enter at={965} x={242} y={211}>
      <g transform={along}>
        <path d="M0 0L17 -13H77L60 0Z" fill={ink} opacity=".36" />
        <path d="M0 4Q30 -26 60 4V12H47C40 -7 20 -7 13 12H0Z" fill="#b16a41" />
        <path d="M0 4L17 -9Q47 -39 77 -9L60 4Q30 -26 0 4Z" fill="#f0bf78" />
        <path d="M60 4L77 -9V-1L60 12Z" fill="#754539" />
        <path d="M5 3Q30 -23 55 3M18 -8Q47 -36 76 -8" fill="none" stroke="#fee1a0" strokeWidth="3" />
        <path
          d="M2 2V-10M15 -7V-18M30 -10V-22M45 -7V-18M58 2V-10M20 -12V-24M47 -23V-35M74 -12V-24"
          stroke="#94381f"
          strokeWidth="4.6"
        />
        <path d="M1 -10Q30 -34 59 -10M19 -24Q47 -46 75 -24" stroke="#e4672c" strokeWidth="3.4" fill="none" />
        <circle cx="30" cy="-23" r="2.8" fill={gold} />
        <circle cx="47" cy="-36" r="2.8" fill={gold} />
      </g>
    </Enter>
  )
}

const Town = memo(function Town() {
  return (
    <>
      <Sky />
      <Land>
        <path d="M48 153L125 123L326 198L252 227Z" fill="#d8b780" />
        <path d="M155 110L174 103L372 177L352 184ZM47 170L62 165L244 232L230 238Z" fill="#c29e73" />
        <path
          d="M144 117L346 193M225 237L368 183M26 166L229 242"
          stroke="#ffedbd"
          strokeWidth="2.6"
          strokeDasharray="15 3"
        />
        <path
          d="M102 194L139 207M197 212L214 218M226 178L244 185M264 182L275 186M349 151L387 165M51 157L64 162"
          stroke="#b59267"
          strokeWidth="4"
          strokeDasharray="8 4"
        />
        <Canal />
        <Underground />
      </Land>
      <Tree x={128} y={126} size={0.8} hue="elm" at={520} />
      <Gate />
      <Tree x={384} y={150} size={0.89} hue="russet" at={630} />
      <House x={251} y={143} size={0.864} colour="blue" delay={250} />
      <Tree x={71} y={152} size={0.93} hue="russet" at={800} />
      <House x={88} y={156} size={1.055} />
      <Bridge />
      <Enter at={1030}>
        <Shrub x={55} y={166} size={0.91} />
        <Shrub x={78} y={176} hue="willow" />
        <Shrub x={381} y={154} size={0.8} />
        <Shrub x={165} y={209} size={0.81} hue="willow" />
        <Shrub x={189} y={218} size={0.73} />
        <Shrub x={216} y={198} size={0.6} hue="russet" />
        <Shrub x={341} y={178} size={0.66} hue="elm" />
        <path
          d="M104 187l8 3M111 183l6 2M133 198l9 3M233 163l9 -3M234 203l5 2M323 187l4 -2M385 160l8 -3"
          stroke="#fff2b7"
          strokeWidth="2.4"
        />
      </Enter>
    </>
  )
})

// Light on the left catches each separate whorl of branches. The cut
// surface belongs to the stump so it doesn't rotate with the falling bole.
function Fir({ hue }) {
  const [shade, mid, light, tips] = palettes[hue]
  return (
    <>
      <path d="M-4 0L-3 -87L3 -87L5 0Z" fill="#6e3826" />
      <path d="M-4 0L-3 -85H0L-1 0Z" fill="#b96232" />
      <path d="M-1 -14L0 -24M-2 -46L-1 -66" stroke="#e8a457" strokeWidth="1.6" />
      <path d="M4 -23L2 -29M4 -54L2 -57" stroke="#8d4b26" strokeWidth="1.7" />
      <ellipse cy="-86" rx="3.4" ry="1.4" fill="#ffcd73" />
      <g className="cg-boughs">
        <path d="M-2 -13L-14 -26M0 -18L14 -30" fill="none" stroke="#62381f" strokeWidth="3.4" />
        {[
          [-54, 1],
          [-73, 0.82],
          [-91, 0.64],
        ].map(([y, s]) => (
          <g key={y} transform={place(0, y, s)}>
            <path
              d="M0 -12L11 10L9 11L21 24L16 23L30 35L21 34L23 38L10 34L12 39L2 36L-7 41L-7 36L-22 39L-19 33L-31 36L-17 22L-22 23L-11 10L-13 10Z"
              fill={shade}
            />
            <path
              d="M0 -12L6 3L3 2L17 22L12 20L25 31L11 28L15 32L3 28L-2 34L-5 31L-19 35L-16 30L-28 32L-17 22L-21 22L-11 10L-13 10Z"
              fill={mid}
            />
            <path
              d="M0 -12L-1 4L-6 14L-2 12L-8 23L-1 20L-13 29L-12 25L-24 31L-16 21L-21 23L-9 10L-13 10Z"
              fill={light}
            />
            <path d="M-13 10L0 -12L-3 1L-8 7ZM-14 23L-6 15L-8 21ZM4 19L6 25L12 27Z" fill={tips} />
          </g>
        ))}
      </g>
    </>
  )
}

function Stump() {
  return (
    <>
      <path d="M-7 1L-6 -9H6L7 1L11 3L3 3L1 5L-3 2L-11 4Z" fill="#8c4427" />
      <path d="M-7 1L-6 -9H-1L-2 1L-4 -1L-10 3Z" fill="#ce7138" />
      <g className="cg-ring">
        <ellipse cy="-9" rx="6.5" ry="3" fill="#ffe1a0" />
        <ellipse cy="-9" rx="3.5" ry="1.3" fill="none" stroke="#c57d40" strokeWidth="1" />
      </g>
    </>
  )
}

function Timber({ x, y, size, hue, fall, at, log = false, regrow }) {
  const dx = fall < 0 ? 11 : -11
  return (
    <Enter x={x} y={y} size={size} at={440 + at}>
      <g
        className={log ? 'cg-timber cg-log' : 'cg-timber'}
        style={{ '--cg-start': time(at), '--cg-angle': fall + 'deg' }}
      >
        <ellipse rx="14" ry="4" cx="1" cy="1" fill="#533e2b" opacity=".34" />
        <path className="cg-shade" d="M-4 1L31 -9L63 2L24 8Z" fill={ink} opacity=".24" />
        <Stump />
        <g transform="translate(0 -8)">
          <g className="cg-trunk">
            <g className="cg-felled">
              <Fir hue={hue} />
            </g>
          </g>
        </g>
        <g className="cg-renew">
          <Shrub x={-dx * 0.58} y={2} size={0.77} hue={fall < 0 ? 'cedar' : 'elm'} />
          <path d="M1 -4L2 -6M-7 -10L-6 -11" stroke="#ffcf53" strokeWidth="3.8" />
        </g>
        <g transform={place(dx, 1)}>
          <g className="cg-support">
            <path d="M-7 0V-24M7 0V-24" stroke="#865132" strokeWidth="2.8" />
            <path d="M-8 -20L8 -15M8 -20L-8 -15" stroke="#f39834" strokeWidth="2.4" />
          </g>
          <g className="cg-sapling">
            <g className="cg-seedling">
              <ellipse rx="17" ry="5" cx="7" cy="1" fill={ink} opacity=".29" />
              {regrow === 'elm' || regrow === 'willow' ? <Crown hue={regrow} /> : <Fir hue={regrow} />}
            </g>
          </g>
        </g>
      </g>
    </Enter>
  )
}

function Creek() {
  return (
    <>
      <path
        d="M364 129L420 147C400 178 337 150 310 172C282 195 340 201 220 207Q176 209 158 222L99 200Q137 181 202 181C298 179 206 125 364 129Z"
        fill="#f4d799"
      />
      <path
        d="M377 130L410 143C374 166 307 149 292 174C281 196 314 198 219 201Q172 203 150 219L110 204Q128 187 200 185C294 185 221 135 377 130Z"
        fill="#347f76"
      />
      <path
        d="M388 135L410 143C374 166 307 149 292 174C281 196 314 198 219 201Q172 203 150 219L110 204Q134 194 206 191C313 187 213 141 388 135Z"
        fill="#7ac5b4"
      />
      <path d="M110 204L150 219V245L141 250L113 239L110 232Z" fill="#359690" />
      <path d="M110 204L139 215Q135 234 139 247L107 235Q112 228 110 204Z" fill="#83d4bf" />
      <path
        d="M105 228Q108 223 113 231Q121 226 127 236Q140 233 141 241Q155 237 157 247Q146 259 129 248Q113 248 105 239Q99 234 105 228Z"
        fill="#d3edc9"
      />
      <path
        d="M121 237Q133 240 132 245L149 249M147 257l8 1M97 241h8"
        stroke="#83bfa9"
        strokeWidth="3"
        fill="none"
      />
      <g fill="none" stroke="#fcf7cd" strokeWidth="2.8">
        <Stroke at={510} d="M384 144Q276 145 280 172Q282 197 197 196Q128 198 128 213V234" />
        <Stroke at={770} d="M202 191Q121 195 115 207V221M119 225V229M140 216V232M144 222V236" />
        <Stroke
          at={1170}
          d="M302 151L319 148M377 151L387 149M274 164L270 169M245 197L262 195M202 199H212M165 201L156 202"
        />
      </g>
    </>
  )
}

function Rock({ x, y, size = 1 }) {
  return (
    <g transform={place(x, y, size)}>
      <ellipse cx="4" cy="1" rx="14" ry="4" fill={ink} opacity=".25" />
      <path d="M-11 -1L-7 -10L0 -14L8 -10L13 -1L5 3L-5 2Z" fill="#536757" />
      <path d="M-11 -1L-7 -10L0 -14L8 -10L3 -4L1 2L-5 2Z" fill="#89977a" />
      <path d="M-9 -6L-7 -10L0 -14L8 -10L-1 -8L-4 -5Z" fill="#c4c9a4" />
    </g>
  )
}

const Grove = memo(function Grove() {
  return (
    <>
      <Sky forest />
      <Land forest>
        <path
          className="cg-earth"
          d="M37 162L207 99L271 96L339 124L316 144L280 149L233 178L137 190L73 184Z"
          fill="var(--cg-earth)"
        />
        <path
          d="M63 149L158 115L202 124L152 145L84 167ZM173 174L214 146L273 131L257 165Z"
          fill="#403d27"
          opacity=".1"
        />
        <path d="M265 226L315 194L397 154L446 167L251 242L205 241Z" fill="#8fa957" />
        <path
          d="M298 206L313 195L338 196L323 201ZM203 222L175 218L220 206L256 210L223 213ZM34 161L73 147L71 158L46 167Z"
          fill="#e0cd70"
        />
        <Creek />
        <path
          d="M109 152l4 -2M154 169l5 1M209 162l3 -3M277 129l4 -1M138 141l3 -1M170 179l7 -1M232 151l7 -3M93 166h4M183 213l5 -1M227 230l6 -2M310 208l3 -2M337 181l5 -2M389 161l3 -2M419 165l5 -1"
          stroke="#ffe2a2"
          strokeWidth="2.8"
        />
      </Land>
      <Tree x={169} y={112} size={0.68} hue="russet" at={560} />
      <Tree x={301} y={120} size={0.76} hue="willow" at={540} />
      <Timber x={219} y={119} size={1.04} hue="fir" fall={105} at={0} regrow="blue" />
      <Timber x={258} y={130} size={0.91} hue="cedar" fall={98} at={255} regrow="elm" log />
      <Timber x={135} y={131} size={0.97} hue="blue" fall={106} at={460} regrow="cedar" />
      <Tree x={372} y={134} size={0.58} hue="russet" at={760} />
      <Timber x={182} y={144} size={1.08} hue="cedar" fall={103} at={185} regrow="fir" log />
      <Timber x={86} y={151} size={0.8} hue="fir" fall={105} at={390} regrow="willow" />
      <Timber x={240} y={164} size={0.87} hue="blue" fall={-108} at={120} regrow="cedar" />
      <Timber x={137} y={174} size={0.96} hue="fir" fall={99} at={650} regrow="blue" log />
      <Timber x={204} y={176} size={0.66} hue="cedar" fall={-103} at={515} regrow="fir" />
      <Tree x={58} y={164} size={0.63} hue="elm" at={1010} />
      <Tree x={409} y={167} size={0.7} hue="elm" at={960} />
      <Enter at={960}>
        <Rock x={311} y={176} size={0.94} />
        <Rock x={327} y={178} size={0.61} />
      </Enter>
      <Timber x={349} y={184} size={0.9} hue="blue" fall={-106} at={340} regrow="fir" log />
      <Timber x={287} y={205} size={0.82} hue="cedar" fall={-107} at={600} regrow="willow" />
      <g className="cg-tree-risk" fill="none" opacity="0">
        <path d="M270 206Q276 214 291 212Q299 211 305 206" stroke={cream} strokeWidth="5" />
        <path d="M270 206Q277 214 291 212Q299 211 305 206" stroke="#b76c3e" strokeWidth="2.6" />
      </g>
      <Tree x={232} y={228} size={0.63} hue="russet" at={1200} />
      <Enter at={960}>
        <Shrub x={81} y={177} hue="willow" />
        <Shrub x={109} y={189} size={0.63} />
        <Shrub x={386} y={174} hue="cedar" size={0.84} />
        <Shrub x={269} y={224} hue="elm" size={0.97} />
        <Shrub x={190} y={221} hue="fir" size={0.75} />
        <Rock x={211} y={232} size={0.8} />
        <Rock x={180} y={193} size={0.55} />
        <Rock x={97} y={195} size={0.73} />
        <Rock x={163} y={220} size={0.74} />
        <Rock x={340} y={155} size={0.45} />
        <path
          d="M64 175l-3 -7M65 175l6 -7M159 190l-4 -6M159 190l2 -8M269 231l-3 -5M269 231l6 -7M365 182l-6 -7M366 182l4 -9M423 169l4 -8M423 169l-3 -5"
          stroke="#62782f"
          strokeWidth="2.8"
        />
        <path
          d="M81 180l.5 -2M88 184l-1 -1M242 239l2 -3M250 236l2 -3M362 172l1 -1M175 224l1 -3M313 213l.5 -1"
          stroke="#e8602c"
          strokeWidth="4"
        />
      </Enter>
    </>
  )
})

// Static exports must discard the same transient marks as live playback.
export function cityMarks({ subject, phase = 'intact', route, revisit, signal, protection }) {
  const town = subject === 'town'
  const standing = phase === 'intact' || phase === 'restored'
  return {
    'data-standing': town && standing && (route || revisit || protection === 'keep') ? true : undefined,
    'data-route': town && route ? true : undefined,
    'data-signal': subject === 'grove' && standing && signal === 'risk' ? signal : undefined,
    'data-protection':
      town && standing && (protection === 'risk' || protection === 'keep') ? protection : undefined,
  }
}

// All phases share one set of shapes. Changing a phase retargets CSS
// transitions in place, including if speech interrupts a previous change.
export function CityGrove({
  subject,
  phase = 'intact',
  motion = true,
  route = false,
  revisit = false,
  protection,
  signal,
  enter = true,
}) {
  return (
    <svg
      className="city-grove"
      data-enter={enter}
      data-subject={subject}
      data-phase={phase}
      {...cityMarks({ subject, phase, route, revisit, signal, protection })}
      data-scene-motion={motion}
      viewBox="0 0 480 288"
      aria-hidden="true"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {subject === 'grove' ? <Grove /> : <Town />}
    </svg>
  )
}
