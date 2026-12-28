import React, { memo, useId, useLayoutEffect, useRef } from 'react'
import './wetlandPlate.css'

// A cutaway illustration, not a map. Each bank, channel and stand of trees
// has its own geometry. Never infer real acreage, a count, or a location.
const top =
  'M54 232 354 99Q398 79 444 98L744 230Q796 253 747 279L445 412Q398 432 353 412L52 279Q3 256 54 232Z'
const face =
  'M32 256Q32 267 52 279L353 412Q398 432 445 412L747 279Q770 267 770 252V312Q769 329 746 340L445 472Q398 492 353 472L52 340Q32 328 32 314Z'
const seam = 'M29 269L353 413Q398 433 445 413L776 266'
const paths = {
  main: 'M556 107C531 151 588 163 540 198S407 209 401 254C391 314 536 308 457 350C418 371 337 341 316 402',
  inlet: 'M129 177C160 207 241 182 259 221S198 251 250 289Q293 320 405 272',
  tide: 'M727 209C700 244 628 227 608 267S545 308 479 314',
  // Draw vulnerable branches from their outer bank towards their confluence.
  side: 'M128 315Q143 313 159 302C198 279 223 288 253 286',
  trickle: 'M349 111Q404 149 362 178Q320 207 396 248',
}
const channels = [
  ['main', 47],
  ['inlet', 31],
  ['trickle', 17],
  ['tide', 25],
  ['side', 15],
]
// [x, ground contact, scale, tone, vulnerable]
const trees = [
  [378, 132, 0.74, 2, 1],
  [435, 139, 0.95, 0, 1],
  [339, 153, 0.88, 1, 1],
  [478, 159, 0.69, 1, 1],
  [286, 168, 1.18, 0, 1],
  [392, 179, 0.75, 0, 1],
  [218, 183, 0.9, 2, 1],
  [427, 197, 0.9, 2, 1],
  [310, 218, 0.94, 1, 1],
  [198, 251, 1.04, 2, 1],
  [121, 262, 0.82, 0, 1],
  [276, 272, 0.82, 0, 1],
  [616, 193, 0.72, 1, 0],
  [656, 212, 0.84, 0, 0],
  [575, 228, 0.97, 2, 0],
  [519, 262, 0.89, 0, 0],
  [578, 265, 1.15, 1, 0],
  [703, 272, 0.75, 2, 0],
  [668, 297, 0.88, 0, 0],
  [548, 337, 0.55, 2, 0],
  [322, 337, 0.93, 1, 1],
  [224, 342, 0.77, 0, 1],
  [272, 360, 1.06, 2, 1],
]
const reeds = [
  [172, 207, 0.9],
  [215, 240, 0.8],
  [256, 196, 0.8],
  [296, 247, 1.1],
  [164, 267, 1.2],
  [118, 282, 0.85],
  [200, 297, 0.7],
  [313, 152, 0.8],
  [398, 160, 0.8],
  [469, 193, 0.75],
  [539, 175, 0.6],
  [596, 228, 0.8],
  [535, 269, 0.8],
  [631, 231, 0.8],
  [554, 280, 1.1],
  [692, 283, 0.86],
  [616, 318, 0.7],
  [501, 360, 0.9],
  [424, 394, 1],
  [391, 387, 0.8],
  [244, 326, 1.1],
  [311, 353, 1],
]
const shimmer = [
  [557, 163, 21],
  [516, 206, 34],
  [476, 222, 19],
  [404, 242, 26],
  [411, 267, 27],
  [461, 309, 33],
  [459, 341, 25],
  [400, 356, 27],
  [344, 366, 19],
  [325, 382, 29],
  [617, 256, 17],
  [574, 293, 21],
  [195, 199, 16],
  [251, 227, 18],
  [256, 289, 20],
  [317, 299, 26],
]
const tones = [
  ['#153f3c', '#226452', '#448763', '#82aa67', '#c0cb69'],
  ['#235144', '#41815b', '#80aa53', '#acc85c', '#e9dc81'],
  ['#124841', '#206b5a', '#388d70', '#73b287', '#b4d681'],
]
const crownEdge =
  'M-42 -48Q-46 -64 -32 -69Q-35 -80 -21 -84Q-17 -97 -1 -94Q11 -100 19 -87Q35 -88 34 -73Q45 -71 41 -58Q50 -46 35 -39Q31 -27 12 -31Q5 -23 -6 -30Q-17 -24 -25 -32Q-41 -31 -42 -48Z'
function Canopy({ palette: [dark, shadow, leaf, tip, light] }) {
  return (
    <g>
      <path d={crownEdge} fill={dark} />
      <path
        d="M-44 -48Q-50 -58 -38 -68Q-39 -80 -24 -82Q-24 -92 -11 -92Q0 -104 15 -89Q30 -91 33 -77Q47 -72 38 -58Q37 -47 26 -49Q15 -39 9 -45Q-4 -35 -12 -45Q-26 -39 -30 -48Z"
        fill={shadow}
      />
      <path
        d="M-43 -56Q-42 -69 -32 -68Q-35 -79 -23 -80Q-22 -91 -11 -89Q-7 -101 7 -94Q15 -97 20 -86Q29 -85 28 -75Q23 -64 9 -69Q0 -56 -10 -60Q-13 -51 -24 -52Q-37 -45 -43 -56Z"
        fill={leaf}
      />
      <path
        d="M-35 -66Q-32 -78 -24 -78Q-24 -87 -12 -87Q-3 -99 9 -91L14 -86Q3 -87 -2 -81Q-9 -83 -15 -74Q-30 -74 -35 -66Z"
        fill={tip}
      />
      <path
        d="M-39 -60l7 -3 -3 5M-28 -76l8 -4 -5 6M-13 -88l8 -2 -6 5M6 -78l7 -5 -4 5M-21 -61l7 -5 -3 6M9 -61l10 -7 -4 7M20 -72l5 -4 -1 6"
        fill={light}
      />
      <path
        d="M3 -7Q4 -36 23 -49Q10 -41 6 -38L7 -60 0 -46 -19 -62 -7 -38 -23 -44Q-6 -34 -4 -6Z"
        fill="#544535"
      />
      <path d="M-3 -9Q-2 -31 -10 -39L0 -32L3 -46L1 -9Z" fill="#a88050" />
      <path
        d="M-8 -54l3 11M15 -53l-2 6m19 -9l-5 2m-57 14l6 -1m-9 -9l-3 1"
        stroke={tip}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </g>
  )
}
function WetlandDefs({ k }) {
  return (
    <defs>
      <linearGradient id={k + 'water'} gradientUnits="userSpaceOnUse" x1="270" y1="120" x2="450" y2="393">
        <stop stopColor="#337b78" />
        <stop offset=".49" stopColor="#439d98" />
        <stop offset=".85" stopColor="#6dc6bc" />
        <stop offset="1" stopColor="#98d9ce" />
      </linearGradient>
      <linearGradient id={k + 'land'} x1=".45" y1="0" x2=".55" y2=".95">
        <stop stopColor="#8eb27c" />
        <stop offset=".53" stopColor="#b3c878" />
        <stop offset="1" stopColor="#d4d587" />
      </linearGradient>
      <linearGradient id={k + 'mud'} gradientUnits="userSpaceOnUse" x1="209" y1="153" x2="344" y2="362">
        <stop stopColor="#b68b55" />
        <stop offset=".52" stopColor="#d3a467" />
        <stop offset="1" stopColor="#e0c177" />
      </linearGradient>
      <linearGradient id={k + 'wall'} x1="0" y1="0" x2="1" y2="0">
        <stop stopColor="#916238" />
        <stop offset=".43" stopColor="#b38042" />
        <stop offset=".51" stopColor="#a66e36" />
        <stop offset=".58" stopColor="#80532e" />
        <stop offset="1" stopColor="#58402c" />
      </linearGradient>
      <clipPath id={k + 'top'}>
        <path d={top} />
      </clipPath>
      <clipPath id={k + 'face'}>
        <path d={face} />
      </clipPath>
      <mask id={k + 'unveil'} maskUnits="userSpaceOnUse" x="-35" y="-40" width="890" height="600">
        <path
          className="wet-strokes"
          d="M-12 177L679 -24Q708 -20 666 2L38 257Q-20 283 44 265L787 51Q854 37 753 77L34 354Q-16 378 59 355L774 172Q825 164 776 184L38 478Q1 499 66 479L766 280Q820 267 784 286L192 537Q155 560 211 536L774 368Q805 360 754 389L417 547"
          fill="none"
          stroke="#fff"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="122"
          pathLength="1"
        />
        <rect className="wet-finish" x="-20" y="-20" width="855" height="610" fill="white" />
      </mask>
      {tones.map((p, i) => (
        <g key={i} id={k + 'tree' + i}>
          <Canopy palette={p} />
        </g>
      ))}
      <g id={k + 'sapling'}>
        <path
          d="M0 -1Q2 -19 -5 -37M0 -14L13 -28"
          fill="none"
          stroke="#574830"
          strokeWidth="4.8"
          strokeLinecap="round"
        />
        <path d="M-2 -22Q-23 -21 -25 -38Q-7 -39 -2 -22ZM1 -16Q5 -36 23 -35Q21 -18 1 -16Z" fill="#337b51" />
        <path
          d="M-5 -31Q-16 -46 -9 -55Q3 -46 -5 -31ZM7 -23Q12 -33 21 -33Q15 -24 7 -23Z"
          fill="#a5bf53"
          stroke="#487044"
          strokeWidth="1.6"
        />
      </g>
      <g id={k + 'roots'} fill="none" strokeLinecap="round">
        <path
          d="M-16 0Q-8 -16 -2 -15Q-8 -4 -5 1M-3 -21Q4 -12 8 1M4 -15Q18 -11 18 -2"
          stroke="#684632"
          strokeWidth="3"
        />
        <path d="M-13 -4Q-1 -17 0 -13L0 2M3 -11L13 0" stroke="#976337" strokeWidth="3" />
      </g>
      <g id={k + 'reed'}>
        <path d="M-2 1L-18 -14Q-9 -13 -6 -6L-7 -29L-1 -8L4 -34L5 -11L16 -22L9 -5L21 -7L8 1Z" fill="#4f7e42" />
        <path d="M-1 0L-13 -24L0 -10L-2 -35L4 -7L13 -16L7 0Z" fill="#789c43" />
        <path d="M-5 -2L-15 -24M7 -3L12 -28M1 -6L2 -30" fill="none" stroke="#b89e43" strokeWidth="2.6" />
        <path
          d="M-15 -24l-3 -8M12 -30l2 -7M2 -30l0 -9"
          fill="none"
          stroke="#925328"
          strokeLinecap="round"
          strokeWidth="4"
        />
      </g>
      <g id={k + 'heron'}>
        <path d="M-5 -3L-6 -21M2 -3L-3 -21" stroke="#55422c" strokeWidth="2" fill="none" />
        <path
          d="M-24 -16Q-8 -35 6 -25Q8 -29 1 -35Q-7 -44 3 -49Q10 -53 14 -46Q8 -41 5 -44Q0 -42 6 -36Q26 -17 3 -14Q-6 -13 -13 -18Z"
          fill="#fffff5"
          stroke="#558376"
          strokeWidth="1"
        />
        <path d="M12 -47L34 -43L12 -44" fill="#d78727" />
        <circle cx="8" cy="-47" r="1.45" fill="#1e453d" />
        <path d="M-18 -19Q-6 -29 4 -24Q-10 -23 -12 -18" fill="#d4e6d8" />
      </g>
    </defs>
  )
}
function Mangrove({ k, index, tree }) {
  const [x, y, s, p, cut] = tree
  // Start at the exposed near bank. The previous offset made even the
  // nearest trunk wait, on top of the time taken to hear the verb.
  const delay = Math.max(0, (x - 121) * .94 + (y - 262) * .23)
  return (
    <g
      transform={`translate(${x} ${y}) scale(${s})`}
      data-cut={cut ? 'yes' : 'no'}
      style={{
        '--fall': Math.round(delay) + 'ms',
        '--leans': x > 390 || (x > 212 && index % 3 === 0) ? '-76deg' : '73deg',
      }}
    >
      <g className="wet-shade" fill="#365c37">
        <ellipse cx="15" cy="-2" rx="35" ry="10" opacity=".22" />
        <ellipse cx="2" cy="0" rx="18" ry="5" opacity=".46" />
      </g>
      <use href={'#' + k + 'roots'} className="wet-aerial-root" />
      <g className="wet-stump">
        <path d="M-9 -15L8 -15L10 -4L15 0L5 -1L1 2L-4 -1L-14 1L-9 -5Z" fill="#71462f" />
        <ellipse cy="-15" rx="9.5" ry="4.3" fill="#ffda98" stroke="#75482c" strokeWidth="2" />
        <path d="M-5 -15Q-1 -18 4 -15" fill="none" stroke="#b77c42" strokeWidth="1.7" />
      </g>
      <g className="wet-crown">
        <use href={'#' + k + 'tree' + p} />
        {[1, 4, 7, 8, 9, 10, 11, 16, 18, 22].includes(index) && (
          <path className="wet-canopy-line" pathLength="1"
            d="M-43 -51Q-46 -64 -32 -69Q-35 -80 -21 -84Q-17 -97 -1 -94Q11 -100 19 -87Q35 -88 34 -73Q45 -71 41 -58" />
        )}
        {[4, 10, 22].includes(index) && <path className="wet-tree-risk" d={crownEdge} />}
        {[14, 16, 18].includes(index) && (
          <path
            className="wet-tree-kept"
            pathLength="1"
            d="M-39 -42Q-52 -58 -32 -69Q-35 -80 -21 -84Q-17 -97 -1 -94Q11 -100 19 -87Q35 -88 34 -73Q48 -66 42 -56"
          />
        )}
      </g>
      {!!cut && <use className="wet-sapling" href={'#' + k + 'sapling'} />}
      {[4, 10, 22].includes(index) && <ellipse className="wet-root-risk" cy="-5" rx="22" ry="12" />}
      {cut === 1 && [8, 10, 11, 20, 21].includes(index) && (
        <g className="wet-plan-mark" fill="none" stroke="#fffddc" strokeWidth="3.4" strokeLinecap="round">
          <ellipse
            rx="28"
            ry="12"
            className="wet-survey"
            pathLength="1"
            stroke="#74421f"
            strokeWidth="6"
            opacity=".84"
          />
          <ellipse rx="28" ry="12" className="wet-dashes" strokeDasharray="6 6" />
          <g className="wet-flag">
            <path d="M18 0V-41L46 -34L18 -25" stroke="#15463d" strokeWidth="5.8" />
            <path d="M18 0V-41L46 -34L18 -25" fill="#146a5a" strokeWidth="2.6" />
          </g>
        </g>
      )}
    </g>
  )
}
function Channels({ k }) {
  return (
    <>
      {/* Paint each bank as one network so tributaries actually meet. */}
      {[
        [19, '#79954d'],
        [11, '#a17b43'],
        [6, '#eadb96'],
        [0, 'url(#' + k + 'water)'],
      ].map(([pad, color]) => (
        <g fill="none" stroke={color} strokeLinecap="round" key={pad}>
          {channels.map(([name, w]) => (
            <path key={name} d={paths[name]} strokeWidth={w + pad} />
          ))}
        </g>
      ))}
      <path
        d="M520 196Q499 204 452 208T388 240M430 282Q485 304 492 324M436 371Q360 363 344 385M579 290Q603 278 605 256"
        fill="none"
        stroke="#277b75"
        strokeWidth="4.5"
        strokeLinecap="round"
        opacity=".58"
      />
      <g fill="none" strokeLinecap="round">
        {shimmer.map(([x, y, w], i) => (
          <path
            d={`M${x - w / 2} ${y}h${w}m-8 5h${w / 3}`}
            key={i}
            stroke="#e1fff1"
            strokeWidth={i % 2 ? 1.4 : 2.7}
            opacity=".83"
          />
        ))}
      </g>
      <path
        d="M188 201q9 5 23 2M352 374Q364 369 389 370M459 333Q467 322 448 317M550 187Q564 172 548 146M415 258Q425 237 443 237"
        stroke="#ecffdb"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
      />
    </>
  )
}
function FillEarth({ k }) {
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      {[
        [20, '#a97843'],
        [17, 'url(#' + k + 'mud)'],
        [-11, '#cf9857'],
      ].map(([pad, color]) => (
        <g stroke={color} key={pad}>
          {channels
            .filter(([n]) => !['main', 'tide'].includes(n))
            .map(([name, w], i) => (
              <path
                key={name}
                className="wet-channel"
                d={paths[name]}
                style={{ '--silting': i * 205 + 'ms' }}
                strokeWidth={w + pad}
                pathLength="1"
              />
            ))}
        </g>
      ))}
      <g className="wet-fissures" stroke="#91683e" strokeWidth="2.5">
        <path d="M236 226l17 -5 11 8 8 -5m-8 5 6 10 9 0M287 301l14 -10 10 7 14 -8m-14 8 -4 9M325 178l14 5 11 -7 2 -11m-2 11 14 4M187 202l14 -7 15 3M145 309l13 -9 10 3 8 -10" />
      </g>
      <g className="wet-old-bed" opacity="0" stroke="#885729" strokeWidth="4" strokeDasharray="7 10">
        {['inlet', 'side', 'trickle'].map((name) => (
          <path key={name} d={paths[name]} />
        ))}
      </g>
    </g>
  )
}
function Soil({ k }) {
  return (
    <>
      <path d={top} transform="translate(5 70)" fill="#36553a" opacity=".10" />
      <path d={top} transform="translate(3 65)" fill="#234735" opacity=".15" />
      <path d={face} fill={'url(#' + k + 'wall)'} />
      <g clipPath={'url(#' + k + 'face)'} fill="none">
        <path d={seam} transform="translate(0 17)" stroke="#613e29" opacity=".47" strokeWidth="3" />
        <path d={seam} transform="translate(0 40)" stroke="#dba05e" opacity=".78" strokeWidth="7" />
        <path d={seam} transform="translate(0 55)" stroke="#67462f" opacity=".85" strokeWidth="10" />
        <path d="M34 258L397 422 770 257" stroke="#7e813c" strokeWidth="35" />
        <path d={seam} transform="translate(0 10)" stroke="#87a347" strokeWidth="10" />
        <path d="M387 408l18 0 340 -158 50 62 -398 204Z" fill="#312f22" opacity=".17" />
        {Array.from({ length: 52 }, (_, i) => {
          const x = 52 + ((i * 73) % 690),
            y = 279 + 0.433 * (345 - Math.abs(x - 397)) + ((i * 45) % 54) + 3
          return (
            <path
              d={`M${x} ${y}l${(i % 5) + 2} 1`}
              stroke={i % 3 ? '#6c4733' : '#edbd82'}
              opacity=".52"
              strokeWidth={(i % 3) + 1.3}
              strokeLinecap="round"
              key={i}
            />
          )
        })}
        <path
          d="M97 291l0 14 8 7 -4 13m4 -13 14 13M164 322l-2 19 -9 11m9 -11 7 4 3 18M278 366l-4 19 -9 13m10 -13 11 19M483 381l6 23 -7 13m7 -13 10 10 2 12M632 302l4 16 -8 18m8 -18 11 3 4 10"
          stroke="#523a2a"
          strokeWidth="2"
          opacity=".76"
        />
        <path d="M293 385L342 406V417Q321 402 294 402Z" fill="#3f8382" />
        <path d="M298 398L336 414" stroke="#70b3a7" strokeWidth="2" />
        {/* The near tributary cuts through this face at (128, 312). */}
        <path d="M112 301l34 15 -4 14 -24 -10Z" fill="#704c32" />
        <path d="M112 301l34 15 -5 10 -22 -10Z" fill="#4faaa3" />
        <path className="wet-mud-plug" d="M112 301l34 15 -5 10 -22 -10Z" fill="#c99658" />
        <path
          className="wet-mud-plug"
          d="M118 308l12 6 6 1 5 4"
          fill="none"
          stroke="#805530"
          strokeWidth="2.4"
        />
      </g>
    </>
  )
}
const scar =
  'M38 219L366 79L518 127Q511 193 429 207Q380 217 380 268Q391 299 425 318L336 325L308 365L250 396L42 304Z'
const flattened = 'M56 217L358 81L460 109L357 158L323 204L265 237L119 290L64 263Z'
function Plain({ k }) {
  return (
    <g clipPath={'url(#' + k + 'top)'}>
      <path d={top} fill={'url(#' + k + 'land)'} />
      <path
        d="M101 210L434 95L290 190L123 289ZM470 98L652 165L716 205L485 274L477 241L588 194L422 200Z"
        fill="#fff3b4"
        opacity=".32"
      />
      <path
        d="M151 214Q202 200 276 260T415 151T652 234"
        stroke="#75a457"
        strokeWidth="54"
        fill="none"
        opacity=".35"
      />
      <g className="wet-grade">
        <path d={scar} className="wet-brown" fill={'url(#' + k + 'mud)'} />
        <path d={flattened} className="wet-bare" fill="#dfa661" />
      </g>
      {Array.from({ length: 91 }, (_, i) => {
        const x = 90 + ((i * 47) % 642),
          y = 110 + ((i * 31) % 280)
        return (
          <path
            d={`M${x} ${y}l${(i % 8) + 3} ${(i % 3) - 2}`}
            fill="none"
            key={i}
            opacity=".62"
            stroke={i % 4 ? '#f6e6a3' : '#517644'}
            strokeWidth={(i % 3) + 1.4}
            strokeLinecap="round"
          />
        )
      })}
      <g className="wet-clearing" stroke="#98673e" strokeLinecap="round" strokeWidth="2.3" fill="none">
        <path d="M138 229l173 -75m-162 80 134 -58m77 45 98 -41m-72 40 76 -33M224 263l29 -14m-23 18 29 -14M181 293l60 -28m-52 31 68 -30" />
        <path d="M177 238l74 -32M346 158l47 -22M318 206l31 -14" stroke="#ffe6a1" strokeWidth="5" />
      </g>
      <Channels k={k} />
      <FillEarth k={k} />
      <g className="wet-kept-route" fill="none" strokeLinecap="round">
        {['main', 'tide'].map((name) => (
          <g key={name}>
            <path d={paths[name]} pathLength="1" stroke="#1a615d" strokeWidth="12" />
            <path d={paths[name]} pathLength="1" stroke="#fbf8cb" strokeWidth="5" />
          </g>
        ))}
      </g>
      <g className="wet-glint" stroke="#fffadc" strokeWidth="5" fill="none" strokeLinecap="round">
        <path d={paths.main} pathLength="1" />
        <path d={paths.tide} pathLength="1" />
      </g>
      <g className="wet-side-trace" stroke="#fff6c3" strokeWidth="6.5" fill="none" strokeLinecap="round">
        <path d={paths.inlet} pathLength="1" />
        <path d={paths.side} pathLength="1" />
        <path d={paths.trickle} pathLength="1" />
      </g>
      <g className="wet-water-risk" fill="none" strokeLinecap="round">
        {['inlet', 'side'].map((name) => (
          <g key={name}>
            <path d={paths[name]} stroke="#774329" strokeWidth="9" />
            <path d={paths[name]} stroke="#ffcf78" strokeWidth="5" strokeDasharray="13 8" />
          </g>
        ))}
      </g>
    </g>
  )
}
// Follow the dry strip just inside the front bank, clear of the mature trees.
const surveyLine = 'M360 400Q382 414 410 402T461 384Q487 377 510 360'
function BankPlan({ k }) {
  return (
    <g className="wet-plan-mark wet-bank-plan" data-story-transient="" fill="none" strokeLinecap="round">
      <defs>
        <mask id={k + 'survey'} maskUnits="userSpaceOnUse" x="350" y="350" width="175" height="73">
          <path className="wet-survey" d={surveyLine} pathLength="1" stroke="white" strokeWidth="12" />
        </mask>
      </defs>
      <g mask={'url(#' + k + 'survey)'} strokeDasharray="8 9">
        <path d={surveyLine} stroke="#fff3cd" strokeWidth="8" />
        <path d={surveyLine} stroke="#275c50" strokeWidth="4" />
      </g>
      {[[377, 406], [479, 378]].map(([x, y], index) => (
        <g key={x} transform={`translate(${x} ${y})`}>
          <g className="wet-flag" style={{ '--raise': index ? '610ms' : '150ms' }} strokeLinejoin="round">
            <path d="M0 0L-1 -39Q9 -42 23 -34L-1 -26" stroke="#fff3cd" strokeWidth="7" />
            <path d="M0 0L-1 -39Q9 -42 23 -34L-1 -26" fill="#238573" stroke="#214f45" strokeWidth="3.5" />
            <path d="M4 -36l8 2" stroke="#fae5a1" strokeWidth="2.5" />
          </g>
        </g>
      ))}
    </g>
  )
}
function Inhabitants({ k }) {
  const props = [
    ...trees.map((tree, i) => [tree[1], <Mangrove k={k} tree={tree} key={'t' + i} index={i} />]),
    ...reeds.map(([x, y, s], i) => [
      y,
      <g key={'r' + i} transform={`translate(${x} ${y}) scale(${s})`}>
        <use className={x < 390 ? 'wet-marsh' : 'wet-reed'} href={'#' + k + 'reed'} />
      </g>,
    ]),
    ...[
      [358, 352, 0.8],
      [480, 295, 0.8],
      [349, 286, 1],
    ].map(([x, y, s], i) => [
      y,
      <g key={'b' + i} transform={`translate(${x} ${y}) scale(${s})`}>
        <g className={i === 1 ? 'wet-guard' : i === 2 ? 'wet-wader wet-inlet-wader' : 'wet-wader'}>
          <ellipse
            cx="-4"
            cy="0"
            rx="18"
            ry="3.8"
            stroke="#fff5c7"
            fill="#227674"
            opacity=".54"
            strokeWidth="1.6"
          />
          <use href={'#' + k + 'heron'} />
        </g>
      </g>,
    ]),
  ]
  return (
    <>
      {props.sort((a, b) => a[0] - b[0]).map(([, node]) => node)}
      {[
        [361, 337, 0.83],
        [350, 264, 1],
      ].map(([x, y, s], i) => (
        <g transform={`translate(${x} ${y}) scale(${s})`} key={x}>
          <g className="wet-flying" style={{ '--lift': i * 170 + 'ms' }}>
            <path
              fill="#f4fcf6"
              stroke="#426f61"
              strokeWidth="1.15"
              d="M-28 3Q-22 -5 -14 -2Q-8 3 3 0L23 6L14 9Q1 11 -6 5Q-13 0 -19 3L-27 6Z"
            />
            <path d="M-27 2L-44 6L-27 6" fill="#df8833" />
            <path d="M15 6L36 11M11 9L32 14" fill="none" stroke="#344437" strokeWidth="1.7" />
            <path
              className="wet-flight-wing"
              stroke="#416d63"
              strokeWidth="1"
              fill="#fffcf3"
              d="M-3 4Q-6 -11 4 -21L31 -33Q19 -22 14 -5L14 7Z"
            />
          </g>
        </g>
      ))}
    </>
  )
}

export const WetlandPlate = memo(function WetlandPlate({
  water = 'intact',
  trees = 'intact',
  site = 'intact',
  signal = 'mention',
  impact,
  plan,
  motion = true,
  enter = false,
}) {
  const k = 'w' + useId().replace(/[^a-zA-Z0-9]/g, '') + '-'
  const disturbed = water === 'damaged' || trees === 'damaged'
  const plate = useRef(null)
  const wasDisturbed = useRef(disturbed)
  const lastWater = useRef(water)
  useLayoutEffect(() => {
    // A recogniser may deliver the whole verb in one packet. Lead the
    // earth with a single river stroke even when no earlier trace arrived.
    const filling = lastWater.current === 'intact' && water === 'damaged'
    lastWater.current = water
    if (!filling || !motion) return
    const svg = plate.current
    const line = svg.querySelector('.wet-side-trace')
    if (Number(getComputedStyle(line).opacity) > .12) return
    svg.dataset.filling = 'true'
    let active = true
    Promise.allSettled(line.getAnimations().map((a) => a.finished)).then(() => {
      if (active) delete svg.dataset.filling
    })
    return () => {
      active = false
      delete svg.dataset.filling
    }
  }, [water, motion])
  useLayoutEffect(() => {
    const depart = disturbed && !wasDisturbed.current && motion
    wasDisturbed.current = disturbed
    if (!depart) return
    const svg = plate.current
    svg.dataset.departing = 'true'
    // Release the cue on completion or cancellation (including reduced motion).
    const flights = [...svg.querySelectorAll('.wet-flying')].flatMap((bird) => bird.getAnimations())
    let active = true
    Promise.allSettled(flights.map((flight) => flight.finished)).then(() => {
      if (active) delete svg.dataset.departing
    })
    return () => {
      active = false
      delete svg.dataset.departing
    }
  }, [disturbed, motion])
  return (
    <svg
      ref={plate}
      viewBox="0 0 800 530"
      preserveAspectRatio="xMidYMid meet"
      className="wet-plate"
      aria-hidden="true"
      focusable="false"
      data-motion={motion}
      data-enter={!!enter}
      data-water={water}
      data-trees={trees}
      data-site={site}
      data-signal={signal}
      data-impact={impact || 'site'}
      data-plan={plan || undefined}
      data-disturbed={disturbed}
    >
      <WetlandDefs k={k} />
      {enter && motion && (
        <path className="wet-outline" d={top} stroke="#46685b" strokeWidth="2" fill="none" pathLength="1" />
      )}
      <g className="wet-reveal" style={{ '--wet-unveil-mask': 'url(#' + k + 'unveil)' }}>
        <Soil k={k} />
        <Plain k={k} />
        <path d={top} stroke="#59673d" strokeWidth="1.6" fill="none" opacity=".65" />
        {trees === 'intact' && plan === 'plant' && <BankPlan k={k} />}
        <Inhabitants k={k} />
      </g>
      <path className="wet-contour" d={top} stroke="#46685b" strokeWidth="2" fill="none" pathLength="1" />
    </svg>
  )
})
