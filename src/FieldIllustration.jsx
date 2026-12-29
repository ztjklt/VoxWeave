import React from 'react'
import './fieldIllustration.css'

export { fieldIllustrations } from './fieldIllustrations.js'

const ink = '#204942'
const lake = '#397970'
const vermilion = '#ce5838'
const saffron = '#efac49'
const cream = '#fff5d9'

// The coordinates are those of the finished illustration. During a live
// entrance each closed shape first draws its own contour, then takes colour.
// An open stroke keeps its ink. No shared SVG IDs or JS animation timers.
export function Pen({ as: Shape = 'path', at = 0, span = 520, stroke, ...shape }) {
  return (
    <Shape
      className={stroke ? 'field-pen' : 'field-contour'}
      style={{ '--pen-at': at + 'ms', '--pen-span': span + 'ms' }}
      pathLength="1"
      fill="none"
      stroke={stroke}
      {...shape}
    />
  )
}

// Smaller accents and the cast shadows pick up pigment after the main line.
export function Wash({ at = 0, children, span = 270, ...group }) {
  return (
    <g className="field-wash" style={{ '--pen-at': at + 'ms', '--pen-span': span + 'ms' }} {...group}>
      {children}
    </g>
  )
}

function Book() {
  return (
    <>
      <Wash at={490} span={510}>
        <circle cx="77" cy="53" r="41" fill={saffron} />
        <path d="M15 99Q50 91 124 103L85 117L5 109Z" fill={ink} opacity=".18" />
      </Wash>
      <Pen at={0} span={720} d="M3 43L58 54L120 30L128 91L74 111Q69 119 57 112L9 107Z" fill={ink} />
      <Wash at={500}>
        <path d="M6 42L59 52L121 29L124 85L67 109L12 101Z" fill={lake} />
        <path d="M13 38Q38 32 60 46Q87 27 117 30L120 84Q92 85 67 108Q42 94 16 99Z" fill="#c69257" />
        <path d="M13 38Q40 32 60 46L67 105Q43 91 16 96Z" fill="#f1d6a0" />
        <path d="M60 46Q85 29 117 30L120 81Q91 84 67 105Z" fill="#edd096" />
      </Wash>
      <Pen at={260} span={660} d="M15 32Q42 29 60 47L67 103Q46 88 19 90Z" fill={cream} />
      <Pen at={480} span={580} d="M60 47Q84 26 112 26L116 78Q88 80 67 103Z" fill="#fffbef" />
      <Wash at={830}>
        <path d="M59 47L67 103Q57 94 50 92L48 40Z" fill="#e5af5e" opacity=".23" />
        <path d="M14 94Q42 88 65 106M67 107Q84 87 119 82" stroke="#fff5cc" fill="none" strokeWidth="1.8" />
        <path d="M8 86L13 101L58 109Q64 114 72 108L124 87" stroke="#71af96" fill="none" strokeWidth="2" />
        <path d="M81 47Q92 39 109 37L111 53Q94 56 84 63Z" fill="#acd0bb" />
        <path d="M85 60L98 46L105 51L111 46V54Q95 57 85 63Z" fill="#498474" />
        <circle cx="104" cy="43" r="3.3" fill="#ffdf98" />
      </Wash>
      <g strokeWidth="2.2" strokeLinecap="round">
        {[
          'M24 48Q38 46 51 55',
          'M25 55Q39 54 52 62',
          'M26 63Q39 62 53 70',
          'M27 70Q35 70 44 74',
          'M78 75Q91 65 103 64',
        ].map((d, i) => (
          <Pen key={d} at={970 + i * 105} span={145} d={d} stroke="#caa978" />
        ))}
      </g>
      <Pen at={1030} span={390} d="M38 88L39 111L45 106L51 113L50 91Z" fill={vermilion} />
      <Wash at={1240}>
        <path d="M59 47Q64 23 96 13L101 68Q79 76 67 103Z" fill="#e9be80" />
      </Wash>
      <g className="field-page-turn">
        <Pen at={860} span={670} d="M59 47Q67 23 91 10L96 65Q76 74 67 103Z" fill="#fff9e9" />
        <Wash at={1280}>
          <path d="M68 41Q76 30 84 26L85 34Q76 38 69 49Z" fill={vermilion} />
          <path
            d="M70 56Q78 46 86 43M71 63Q79 53 87 50M72 70Q80 60 87 57"
            stroke="#cca971"
            fill="none"
            strokeWidth="2.2"
          />
        </Wash>
      </g>
      <Pen
        at={1420}
        span={410}
        d="M30 12Q32 24 42 24Q32 25 30 36Q29 25 18 24Q28 23 30 12Z"
        fill={vermilion}
      />
      <Pen at={1650} span={195} d="M14 18V26M10 22H18" stroke={lake} strokeWidth="2" />
      <Pen at={1760} span={190} d="M116 12V22M111 17H121" stroke={lake} strokeWidth="2" />
    </>
  )
}

function Hall({ cool }) {
  const roof = cool ? lake : vermilion
  return (
    <>
      <Wash at={430} span={540}>
        <path d="M8 81L55 57L131 79L89 109L75 110Z" fill="#0f3334" opacity=".17" />
        <path d="M14 78L79 104L126 83L82 108Z" fill="#0e2323" opacity=".32" />
      </Wash>
      <Wash at={690}>
        <path d="M9 74L75 99L124 77V84L75 107L9 81Z" fill="#b57546" />
        <path d="M75 99L124 77V84L75 107Z" fill="#82553a" />
        <path d="M9 74L61 49L124 77L75 100Z" fill="#efc58b" />
        <path d="M10 74L75 99L124 77" strokeWidth="1.4" stroke="#ffefb6" fill="none" />
      </Wash>
      <Pen at={445} d="M75 55L115 37V77L75 95Z" fill={lake} />
      <Wash at={845}>
        <path d="M80 60L110 47V76L80 89Z" fill={ink} />
        <path d="M80 60L110 47V58L80 85ZM106 67L110 63V76L97 82Z" fill="#79b8a8" opacity=".65" />
        <path d="M75 52L115 34V52L75 70Z" fill="#142f31" opacity=".36" />
      </Wash>
      <Pen at={1070} span={290} d="M86 56V89M96 52V83M105 49V80" stroke="#a4c2a1" strokeWidth="2" />
      <Pen at={235} span={660} d="M20 36L75 55V95L20 75Z" fill={cream} />
      <Wash at={753}>
        <path d="M20 38L75 56V65L20 46Z" fill="#bc8346" opacity=".42" />
        <path d="M22 43L72 61M22 72L72 90" fill="none" stroke="#c9945b" strokeWidth="2" />
      </Wash>
      <g transform="matrix(1 .36 0 1 24 47)">
        {[0, 17, 34].map((x, i) => (
          <g key={x} transform={'translate(' + x + ' 0)'}>
            <Pen at={800 + i * 120} span={340} d="M0 27V8C0 -3 13 -3 13 8V27Z" fill={ink} />
            <Wash at={980 + i * 120}>
              <path d="M2 27V8Q2 2 8 2L8 27Z" fill={i === 1 ? '#df8239' : lake} />
              <path d="M2 23V12L10 4L11 12Z" fill={i === 1 ? '#ffdc86' : '#96dec0'} opacity=".85" />
              <path d="M0 27V8C0 -3 13 -3 13 8V27" stroke="#d69d55" strokeWidth="1.6" fill="none" />
            </Wash>
            <Pen at={1130 + i * 120} span={210} d="M0 9H13M6.5 9V27" stroke="#8db3a6" strokeWidth="1.5" />
          </g>
        ))}
      </g>
      <Wash at={570}>
        <path d="M14 31L76 53L120 33V40L76 60L14 38Z" fill={cool ? ink : '#9a432b'} />
        <path d="M14 31L76 53V60L14 38Z" fill={roof} />
      </Wash>
      <Pen at={0} span={770} d="M14 31L59 11L120 33L76 53Z" fill={cool ? '#68ada2' : '#ef9761'} />
      <Wash at={590}>
        <path d="M29 31L59 18L106 34L76 46Z" fill={cool ? '#b1dcbd' : '#ffc986'} />
      </Wash>
      <Pen at={785} span={365} d="M29 31L59 18L106 34M59 18V23L35 34" stroke={roof} strokeWidth="2" />
      <Wash at={810}>
        <path d="M14 32L76 54L120 34" fill="none" stroke="#fff2d5" strokeWidth="1.7" />
        <path d="M41 31L63 22L105 34L77 45Z" fill="#1b453f" opacity=".22" />
      </Wash>
      {/* Two distinct roof silhouettes help follow a comparison at thumbnail scale. */}
      {cool ? (
        <g>
          <Pen at={660} d="M35 29L57 18L95 31L74 41Z" fill="#265654" />
          <Pen at={795} d="M35 29C35 13 43 1 56 5L95 18C82 14 74 25 74 41Z" fill="#acdace" />
          <Wash at={1110}>
            <path d="M74 41C74 25 82 14 95 18V31Z" fill="#48897f" />
            <path d="M79 37Q80 21 91 22V32Z" fill="#244c47" />
            <path
              d="M44 32C44 16 52 4 65 8M54 35C54 19 62 7 75 11M64 38C64 22 72 10 85 14"
              stroke="#46877c"
              strokeWidth="2.1"
              fill="none"
            />
            <path d="M39 15L77 27" strokeWidth="2.4" stroke="#f6ffe9" />
          </Wash>
        </g>
      ) : (
        <g>
          <Pen at={645} d="M32 29L53 20L91 33L70 43Z" fill="#ab422a" />
          <Pen at={740} d="M32 29L42 15L79 28L70 43Z" fill="#e36d35" />
          <Pen at={790} d="M42 15L53 20L91 33L79 28Z" fill="#ffe1a2" />
          <Wash at={1080}>
            <path d="M70 43L79 28L91 33Z" fill="#a34023" />
            <path d="M39 31L47 19L73 28L65 40Z" fill="#ffe6a7" />
            <path d="M49 35L57 22M58 38L66 25" fill="none" strokeWidth="2.4" stroke="#ca5d2d" />
          </Wash>
        </g>
      )}
      <Wash at={1090}>
        <path d="M34 79L57 87L57 92L48 99L22 90V85Z" fill="#975139" />
        <path d="M34 79L57 87L48 96L22 86Z" fill="#ffedc7" />
      </Wash>
      <Pen at={1290} span={220} d="M28 82L53 91M22 86L48 96" stroke="#a5704d" strokeWidth="2" />
      <Pen at={1210} span={245} d="M80 27V5" stroke="#b27533" strokeWidth="2.8" />
      <g className="field-pennant">
        <Pen at={1430} span={330} d="M81 5Q91 1 105 9Q91 9 81 17Z" fill={roof} />
      </g>
      <Pen at={1260} span={210} d="M15 80V66M118 83V68" stroke="#825035" strokeWidth="3" />
      <Pen
        at={1380}
        span={420}
        d="M15 42Q32 69 15 73Q-2 69 15 42ZM118 51Q134 73 118 76Q104 73 118 51Z"
        fill={ink}
      />
      <Wash at={1640}>
        <path d="M15 42V73Q0 69 15 42ZM118 51V76Q104 73 118 51Z" fill="#79a275" />
        <path d="M9 62L15 42L15 58ZM112 67L118 51L118 64Z" fill="#bed897" />
        <path d="M11 65L15 69L20 61M114 70L118 72L122 66" fill="none" stroke="#9fc48b" strokeWidth="1.8" />
      </Wash>
    </>
  )
}

function Seat() {
  return (
    <>
      <Wash at={675} span={410}>
        <path d="M6 92L62 70L128 91L72 118Z" fill="#142e31" opacity=".18" />
        <path d="M17 93L56 75L117 94L74 114Z" fill="#142e31" opacity=".26" />
        <path d="M17 76H26L24 98L17 96ZM69 98H80L78 115L71 113ZM104 78H114L112 96L105 98Z" fill="#764031" />
        <path d="M17 93L24 95V99L17 97ZM71 109L78 111V115L71 113ZM105 94L112 92V96L105 98Z" fill={saffron} />
      </Wash>
      <Pen at={0} span={730} d="M47 63L34 24C30 12 42 4 54 7L96 20Q109 24 110 37L114 75Z" fill="#7d312b" />
      <Wash at={465}>
        <path d="M34 24C30 12 42 4 54 7L96 20Q107 23 109 32L100 36L39 24Z" fill="#ffa768" />
      </Wash>
      <Pen at={220} span={660} d="M43 66L32 26Q28 8 47 11L87 23Q98 26 99 40L104 81Z" fill={vermilion} />
      <Wash at={725}>
        <path d="M36 27Q32 12 47 15L85 26Q94 29 95 40L99 73L45 57Z" fill="#e9704c" />
        <path d="M42 48Q68 51 95 37L99 73L44 60Z" fill="#ad3a28" opacity=".4" />
        <path d="M43 48L52 50L56 57L91 67L96 62L99 77L44 61Z" fill="#883329" />
        {[0, 1, 2].map((i) => (
          <g key={i} transform={`translate(${49 + i * 17} ${32 + i * 5})`}>
            <path d="M-6 -6L2 -2L8 -4L3 1L7 8L0 4L-6 6L-2 0Z" fill="#b2422a" opacity=".6" />
            <circle r="2.7" fill="#8c3325" />
            <circle cy="-.9" r="1.65" fill="#ffc578" />
          </g>
        ))}
      </Wash>
      <Pen at={780} span={330} d="M39 28Q36 14 48 17L85 28Q92 30 92 40" stroke="#ffba72" strokeWidth="2" />
      <Pen at={545} d="M20 70L80 88L112 75V88L75 106L19 88Z" fill={ink} />
      <g className="field-cushion">
        <Pen at={670} d="M17 69L51 56L105 70L70 94L23 83Z" fill="#983328" />
        <Pen
          at={750}
          d="M18 65L46 54Q51 51 59 54L101 67Q107 69 99 73L72 88Q66 92 57 88L21 76Q14 73 18 65Z"
          fill="#e16a41"
        />
        <Wash at={1080}>
          <path d="M18 65L46 54Q51 51 59 54L101 67L67 83Q62 85 56 82L21 71Q16 69 18 65Z" fill="#ffab67" />
          <path d="M34 65L51 56L95 69Q51 72 34 65Z" fill="#ed7043" />
        </Wash>
        <Pen at={1110} span={380} d="M23 77L56 89Q62 91 67 90" stroke="#f2a052" strokeWidth="2.5" />
      </g>
      {[0, 59].map((x, i) => (
        <g key={x} transform={`translate(${x} ${i * 19})`}>
          <Pen at={855 + i * 150} d="M10 56L46 39L59 42L61 69L24 87L11 82Z" fill="#153b35" />
          <Wash at={1190 + i * 145}>
            <path d="M11 55L25 60V87L11 82Z" fill={lake} />
            <path d="M29 64L55 51L56 66L29 79Z" fill="#27655e" />
            <path d="M11 54L25 58L59 41V48L25 65L11 61Z" fill="#9d582d" />
            <path d="M11 54L45 37L59 41L25 59Z" fill="#fac77b" />
            <path d="M12 55L25 59V63L12 59Z" fill="#ffe5a6" />
            <circle cx="18" cy="69" r="2.3" fill="#ffda88" />
          </Wash>
          <Pen at={1410 + i * 180} span={260} d="M31 72L53 61" stroke={saffron} strokeWidth="2.5" />
        </g>
      ))}
    </>
  )
}

function Calendar({ cancelled }) {
  return (
    <>
      <Wash at={605}>
        <path d="M4 112L28 94L124 102L131 108L90 118Z" fill="#112c30" opacity=".2" />
        <path d="M8 109L116 106L103 113H8Z" fill="#112c30" opacity=".25" />
      </Wash>
      <Pen at={0} span={780} d="M22 25H111L125 103Q125 107 121 107H42Z" fill={ink} />
      <Wash at={520}>
        <path d="M23 32H111L98 111H10Z" fill={lake} />
        <path d="M21 39L115 39L102 110H10Z" fill="#ba8e56" />
        <path d="M21 39H110L99 107H9Z" fill="#e4c18b" />
      </Wash>
      <Pen
        at={240}
        span={630}
        d="M21 22Q22 17 30 17H105Q114 17 111 26L107 45H17Z"
        fill={cancelled ? '#956d5c' : vermilion}
      />
      <Wash at={675}>
        <path d="M21 24Q23 18 28 18H106Q111 18 111 22H30Q25 22 21 24Z" fill="#ffb46b" />
        <path d="M17 40H108L107 45H16Z" fill="#7e3221" opacity=".65" />
      </Wash>
      <g className="field-calendar-sheet">
        <Pen
          at={440}
          span={685}
          d="M17 44H108L98 93L79 104H6Z"
          fill={cream}
          stroke="#d8b989"
          strokeWidth="1.8"
        />
        <Wash at={925}>
          <path d="M17 45H107L106 50H16Z" fill="#f7cd92" />
          <path d="M70 103L80 87L98 93L79 104Z" fill="#cca473" />
        </Wash>
        <Pen at={990} span={280} d="M79 104L81 87L98 93Z" fill="#ffcc71" />
        {[55, 70, 85].map((y, row) => (
          <g key={y} transform={'translate(' + (10 - y / 6) + ' ' + y + ')'}>
            {[26, 41, 56, 71, 86].map((x, col) => (
              <Wash key={x} at={1010 + row * 155 + col * 32} span={170}>
                {!(row === 2 && col === 4) && (
                  <rect x={x} width="9" height="8" rx="2" fill={cancelled ? '#c8b59d' : lake} />
                )}
              </Wash>
            ))}
          </g>
        ))}
      </g>
      {[39, 68, 96].map((x, i) => (
        <g key={x}>
          <Wash at={695 + i * 90}>
            <circle cx={x} cy="31" r="5" fill="#833923" />
          </Wash>
          <Pen
            at={770 + i * 90}
            span={240}
            d={'M' + x + ' 31V13Q' + x + ' 5 ' + (x - 8) + ' 10'}
            stroke={ink}
            strokeWidth="5"
            strokeLinecap="round"
          />
          <Pen
            at={945 + i * 90}
            span={200}
            d={`M${x - 1} 27V13Q${x - 1} 8 ${x - 7} 10`}
            stroke="#94beb0"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </g>
      ))}
      {!!cancelled && (
        <g transform="translate(90 86)">
          <g className="field-cancel-seal">
            <Wash at={1330}>
              <ellipse cy="5.5" rx="30" ry="28" fill="#74291b" opacity=".43" />
            </Wash>
            <Pen as="circle" at={1270} span={390} r="28" fill="#b73521" stroke="#fff7e2" strokeWidth="4" />
            <Wash at={1480}>
              <path d="M-25 -5A25 25 0 0 1 25 0Q6 -15 -25 11Z" fill="#ed6138" />
              <circle r="22" fill="none" stroke="#ffb78b" strokeWidth="1.5" />
            </Wash>
            <g strokeWidth="6" strokeLinecap="round">
              <Pen at={1580} span={190} d="M-10 -10L10 10" stroke="white" />
              <Pen at={1770} span={195} d="M10 -10L-10 10" stroke="white" />
            </g>
          </g>
        </g>
      )}
    </>
  )
}

function Gate() {
  return (
    <>
      <Wash at={485} span={510}>
        <circle cx="41" cy="43" r="31" fill="#ffca68" />
        <path d="M5 99L50 83H116L126 98Z" fill={ink} opacity=".22" />
      </Wash>
      <Pen
        at={0}
        span={870}
        d="M28 101V26H103L114 19V90L103 101H85V66C85 38 55 36 55 60V91L45 101Z"
        fill="#994331"
      />
      <Pen at={215} span={830} d="M25 101V26H103V101H84V66C84 37 44 37 44 66V101Z" fill="#e58351" />
      <Pen at={900} span={450} d="M34 101V64C34 24 94 24 94 64V101" strokeWidth="5" stroke={cream} />
      <Pen at={495} d="M20 26L33 15H118L107 26Z" fill="#72a694" />
      <Wash at={875}>
        <path d="M20 26H107L118 15V23L107 34H20Z" fill={ink} />
        <path d="M20 26H107V34H20Z" fill={lake} />
        <path d="M25 34H103V40L25 37Z" fill="#803324" opacity=".6" />
        <path d="M20 26H107L118 15M28 29H99" stroke="#ffdfa1" strokeWidth="1.8" fill="none" />
        <path d="M25 63H40V71H25ZM88 63H103V71H88Z" fill="#f6b46c" />
        <path d="M25 95H44V101H25ZM84 95H103V101H84Z" fill="#994331" />
        <path d="M103 63L114 52V59L103 71Z" fill="#7d3426" />
      </Wash>
      <Pen at={1110} span={290} d="M56 39H72L69 51H59Z" fill="#f2bf72" />
      <Wash at={1310}>
        <path d="M19 101L53 90H87L122 100L79 115Z" fill={ink} opacity=".12" />
        <path d="M38 120L60 90H76L97 120Z" fill="#efdcb2" />
        <path d="M47 109H89M55 98H81" strokeWidth="2" stroke="#d6ad71" />
      </Wash>
      <g className="field-entry">
        <Pen at={1350} span={630} d="M62 113V86H52L68 66L84 86H74V113Z" fill={lake} />
      </g>
      <Pen
        at={1000}
        span={585}
        d="M18 42Q39 89 18 91Q-2 89 18 42ZM115 49Q136 89 115 92Q96 89 115 49Z"
        fill={lake}
      />
      <Pen at={1440} span={295} d="M18 63V101M115 66V102" strokeWidth="3" stroke={ink} />
      <Wash at={1460}>
        <path d="M18 42V91C2 90 6 67 18 42ZM115 49V92Q96 89 115 49Z" fill="#76a476" />
        <path d="M13 75L18 80L23 71M111 78L115 82L120 73" fill="none" stroke="#b6ce82" strokeWidth="1.6" />
      </Wash>
    </>
  )
}

function Route() {
  return (
    <>
      <Wash at={440}>
        <path d="M4 107L32 61L118 65L131 111L92 108L50 126Z" fill="#102f34" opacity=".18" />
        <path d="M4 105L47 119L90 98L129 106V111L90 103L47 124L4 110Z" fill="#94603f" />
        <path d="M47 119L90 98V103L47 124Z" fill="#244e46" />
      </Wash>
      <Pen at={0} span={885} d="M4 105L17 49L52 60L84 41L113 49L129 106L90 98L47 119Z" fill="#b0cca5" />
      <Pen at={280} d="M17 49L52 60L47 119L4 105Z" fill="#f1d39f" />
      <Pen at={415} d="M84 41L113 49L129 106L90 98Z" fill={cream} />
      <Wash at={710}>
        <path d="M52 60L84 41L90 98L47 119Z" fill="#589680" opacity=".48" />
        <path d="M15 61L39 70L33 84L10 75ZM35 90L47 94L45 114L30 108Z" fill="#e7a95b" />
        <path d="M94 60L113 67L119 84L98 77Z" fill="#b8ca81" />
        <path d="M7 91L48 101L86 84L125 94L127 103L89 92L47 110L5 99Z" fill="#64b1b4" />
      </Wash>
      {[
        'M14 67L50 81L86 58L117 67',
        'M11 82L50 95L87 73L123 84',
        'M32 56L20 108',
        'M69 54L66 106',
        'M95 44L107 100',
      ].map((d, i) => (
        <Pen key={d} at={790 + i * 55} span={260} d={d} stroke="#fffaf2" strokeWidth="4" />
      ))}
      <Pen
        at={880}
        span={350}
        d="M52 60L47 119M84 41L90 98"
        stroke="#325c49"
        strokeWidth="1.6"
        opacity=".55"
      />
      <g fill="none" stroke={ink} strokeWidth="4.5">
        {/* Isolate each dash by its distance along the curved route. */}
        {Array.from({ length: 10 }, (_, i) => (
          <path
            key={i}
            className="field-route-dash"
            pathLength="100"
            style={{ '--pen-at': 1180 + i * 48 + 'ms' }}
            d="M24 93Q18 71 40 77T61 95Q73 102 84 75"
            strokeDasharray={'0 ' + i * 10 + ' 6 100'}
          />
        ))}
      </g>
      <Wash at={1060} span={200}>
        <circle cx="24" cy="93" r="5.5" fill={ink} stroke={cream} strokeWidth="2" />
      </Wash>
      <Wash at={1450}>
        <ellipse cx="88" cy="76" rx="15" ry="5" fill="#143934" opacity=".34" />
      </Wash>
      <g className="field-pin">
        <Pen at={1360} span={535} d="M84 75Q62 45 62 32C62 -1 112 -3 113 32Q113 48 90 74Z" fill="#913327" />
        <Pen at={1440} span={510} d="M84 74Q59 45 59 32A24 25 0 0 1 107 32Q107 46 84 74Z" fill={vermilion} />
        <Wash at={1760} span={270}>
          <path d="M60 37A24 25 0 0 1 105 22Q81 18 60 37Z" fill="#f58356" />
          <path d="M65 23Q71 11 84 11" stroke="#ffbd70" strokeWidth="2.2" strokeLinecap="round" fill="none" />
          <circle cx="83" cy="32" r="12.5" fill="#8c3121" />
          <circle cx="84" cy="33" r="10.5" fill={cream} />
        </Wash>
      </g>
    </>
  )
}

function Receipt() {
  return (
    <>
      <Wash at={160}>
        <ellipse cx="66" cy="113" rx="58" ry="10" opacity=".14" fill={ink} />
        <circle cx="58" cy="59" r="49" fill="#e9b558" opacity=".29" />
      </Wash>
      <g transform="rotate(-15 59 76)">
        <Pen as="rect" x="8" y="41" width="90" height="60" rx="9" fill={ink} />
        <Wash at={280}>
          <rect x="9" y="38" width="89" height="58" rx="9" fill={lake} />
          <path d="M9 59H98V72H9Z" fill="#1f504b" />
          <rect x="17" y="45" width="14" height="10" rx="2" fill={saffron} />
        </Wash>
        <Pen at={360} d="M19 84H36M41 84H51" stroke={cream} strokeWidth="3" />
      </g>
      <g transform="rotate(9 84 60)">
        <Pen
          at={180}
          d="M47 12H109Q119 12 119 24V34H110V111L101 105L94 112L86 106L78 112L69 106L61 112L53 106L46 111Z"
          fill="#bd8959"
        />
        <Pen
          at={265}
          d="M42 10H109Q103 12 104 26V106L96 101L88 107L80 101L72 107L64 101L56 107L48 101L40 106V18Z"
          fill="#fffae8"
        />
        <Pen at={460} d="M52 27H82" stroke={vermilion} strokeWidth="5" />
        {[43, 55, 67].map((y, i) => (
          <Pen key={y} at={610 + i * 100} d={`M52 ${y}h19m9 0h13`} stroke={lake} strokeWidth="3" />
        ))}
        <Pen at={910} d="M52 82H93" stroke={ink} strokeWidth="2" strokeDasharray="3 3" />
      </g>
      <Wash at={950}>
        <g className="field-receipt-coin">
          <ellipse cx="96" cy="95" rx="19" ry="20" fill="#a45b32" />
          <circle cx="97" cy="91" r="19" fill={saffron} />
          <circle cx="97" cy="91" r="14" stroke={cream} strokeWidth="2" fill="none" />
          <path d="M88 93L99 81M92 101L107 84" stroke={cream} opacity=".62" strokeWidth="3" />
        </g>
      </Wash>
    </>
  )
}

function Workspace() {
  return (
    <>
      <Wash at={210}>
        <ellipse cx="64" cy="111" rx="58" ry="11" fill={ink} opacity=".14" />
        <circle cx="85" cy="61" r="47" fill={saffron} opacity=".35" />
      </Wash>
      <Pen d="M22 26L99 10L111 16V83L31 104L21 96Z" fill={ink} />
      <Pen at={135} d="M31 31L109 15V80L31 100Z" fill={lake} />
      <Pen at={300} d="M38 41L103 27V75L38 91Z" fill="#fffcf2" />
      <Wash at={500} fill={cream}>
        {[38, 45, 52].map((x) => (
          <circle key={x} cx={x} cy={36 - (x - 28) / 5} r="1.8" />
        ))}
      </Wash>
      <g fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="4">
        <Pen at={510} d="M74 46L65 57L74 63" stroke={ink} />
        <Pen at={650} d="M86 43L94 50L86 61" stroke={ink} />
        <Pen at={610} d="M82 42L77 66" stroke={vermilion} />
      </g>
      <Pen at={620} d="M7 68L34 63L43 71L69 66V109L13 120Z" fill="#b26c31" />
      <g className="field-workspace-file">
        <Pen at={770} d="M18 74L54 67L61 73V102L18 111Z" fill={cream} />
        <Wash at={1010}>
          <path d="M54 67V75L61 73Z" fill={saffron} />
          <path d="M24 79L48 74M24 85L52 79" strokeWidth="2.4" stroke={lake} />
        </Wash>
      </g>
      <Pen at={900} d="M7 86L77 71L68 107L13 118Z" fill={saffron} />
      <Pen at={1090} d="M19 94L42 89" stroke={cream} strokeWidth="4" />
    </>
  )
}

// Small cuts of colour stand in for bevels. Internal motion is confined to
// the printed surface; a paused card and an export both show the finished art.
const mint = '#87c8b0'
const bronze = '#985430'
const deep = '#143831'
function Footing({ x = 72, y = 61, color = saffron }) {
  return (
    <Wash at={240} span={390}>
      <circle cx={x} cy={y} r="44" fill={color} opacity=".21" />
      <ellipse cx="67" cy="113" rx="51" ry="9" fill={ink} opacity=".12" />
      <ellipse cx="63" cy="112" rx="35" ry="5" fill={deep} opacity=".19" />
    </Wash>
  )
}

function Mobile() {
  return (
    <>
      <Footing x={78} />
      <g transform="rotate(-10 63 65)">
        <Pen as="rect" x="28" y="8" width="70" height="112" rx="14" fill={deep} />
        <Wash at={300}>
          <rect x="23" y="5" width="70" height="111" rx="14" fill={lake} />
          <rect x="27" y="8" width="63" height="105" rx="11" fill={ink} />
          <path d="M95 30V50M95 55V66M45 117H80" stroke={mint} strokeWidth="2" strokeLinecap="round" />
        </Wash>
        <Pen as="rect" at={230} x="30" y="11" width="57" height="98" rx="9" fill={cream} />
        <Wash at={490}>
          <rect x="46" y="11" width="26" height="7" rx="4" fill={ink} />
          <circle cx="67" cy="14" r="1.5" fill={mint} />
          <rect x="46" y="104" width="25" height="2" rx="1" fill={lake} />
        </Wash>
        <g className="field-mobile-cards">
          <Pen as="rect" at={440} x="36" y="25" width="45" height="30" rx="5" fill={lake} />
          <Wash at={750}>
            <circle cx="47" cy="34" r="5" fill={saffron} />
            <path d="M36 47L46 40L54 46L69 33L81 45V50Q81 55 76 55H41Q36 55 36 50Z" fill={mint} />
            <path d="M40 54L61 43L68 47L81 41V50Q81 55 76 55Z" fill={ink} />
            {[0, 1].map((i) => (
              <g key={i} transform={'translate(36 ' + (62 + i * 19) + ')'}>
                <rect width="13" height="13" rx="4" fill={i ? saffron : vermilion} />
                <path d="M18 3H43M18 9H34" strokeWidth="3" strokeLinecap="round" stroke={i ? mint : lake} />
              </g>
            ))}
          </Wash>
        </g>
      </g>
      <g className="field-mobile-note">
        <Pen
          at={840}
          d="M82 44Q82 37 90 37H116Q124 37 124 45V60Q124 68 116 68H99L88 76V68Q82 67 82 60Z"
          fill="#953d2d"
        />
        <Pen
          at={920}
          d="M79 41Q79 34 87 34H113Q121 34 121 42V57Q121 65 113 65H96L85 73V65Q79 64 79 57Z"
          fill={vermilion}
        />
        <Wash at={1250}>
          {[90, 100, 110].map((x) => (
            <circle key={x} cx={x} cy="50" r="3" fill={cream} />
          ))}
        </Wash>
      </g>
    </>
  )
}

function Pulse() {
  const wave = 'M36 76H51L56 68L62 85L69 59L75 76H91'
  return (
    <>
      <Footing x={54} color={mint} />
      <g transform="rotate(12 65 65)">
        <Pen d="M40 6Q61 1 86 6L91 32V98L86 124Q65 129 40 124L35 98V31Z" fill={bronze} />
        <Wash at={300}>
          <path d="M40 6Q60 2 82 6L86 29H35ZM36 97H87L82 122Q60 126 40 122Z" fill={saffron} />
          <path d="M42 8L40 24M41 104L44 120" stroke="#ffdf97" strokeWidth="3" />
          {[13, 21, 110, 118].map((y) => (
            <rect key={y} x="56" y={y} width="13" height="4" rx="2" fill={bronze} />
          ))}
          <rect x="99" y="42" width="14" height="20" rx="5" fill={ink} />
          <path d="M109 46V57" stroke={mint} strokeWidth="3" />
        </Wash>
        <Pen as="rect" at={115} x="24" y="26" width="82" height="79" rx="23" fill={deep} />
        <Pen as="rect" at={235} x="20" y="24" width="81" height="78" rx="22" fill={lake} />
        <Pen as="rect" at={385} x="25" y="28" width="72" height="69" rx="18" fill={ink} />
        <Wash at={790}>
          <path d="M28 53Q27 31 46 31H76Q58 33 28 73Z" fill={mint} opacity=".28" />
          <g className="field-watch-heart">
            <path d="M60 61C55 57 41 49 46 40Q52 32 60 41Q68 32 74 40C79 49 65 58 60 61Z" fill="#f57354" />
            <path d="M49 45Q49 39 55 41" fill="none" stroke="#ffd197" strokeWidth="3" strokeLinecap="round" />
          </g>
        </Wash>
        <Pen
          at={860}
          span={870}
          d={wave}
          stroke={mint}
          strokeWidth="3.4"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <Wash at={1550}>
          <path
            d={wave}
            pathLength="100"
            fill="none"
            stroke={cream}
            strokeWidth="3.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="field-watch-wave"
          />
        </Wash>
      </g>
    </>
  )
}

function Plate({ x, r, shade, rim, edge }) {
  return (
    <g transform={'translate(' + x + ' 65)'}>
      <path d={`M-10 ${-r}H0V${r}H-10A12 ${r} 0 1 1 -10 ${-r}Z`} fill={shade} />
      <path d={`M-10 ${-r}H0V${-r + 6}H-10Q-15 ${-r + 6} -20 ${-r + 13}Q-16 ${-r} -10 ${-r}`} fill={edge} />
      <ellipse rx="12" ry={r} fill={rim} />
      <ellipse rx="9" ry={r - 5} fill={shade} />
      <ellipse rx="5" ry="10" fill={edge} />
    </g>
  )
}

function Training() {
  return (
    <>
      <Footing y={58} />
      <g className="field-weight-lift">
        <g transform="rotate(-23 66 64)">
          <Pen d="M12 65Q12 40 26 40H42V90H26Q12 90 12 65Z" fill={ink} />
          <Wash at={340}>
            <Plate x={31} r={26} shade={ink} rim={lake} edge={mint} />
            <Plate x={43} r={34} shade={deep} rim={lake} edge={mint} />
            <path d="M44 57H110V73H44A5 8 0 1 1 44 57Z" fill={bronze} />
            <path d="M44 57H110V68H44A4 6 0 1 1 44 57Z" fill={saffron} />
            <path d="M46 59H83" stroke={cream} strokeWidth="3" />
            {[55, 61, 67, 73, 79].map((x) => (
              <path key={x} d={`M${x} 62l-3 7`} stroke={bronze} strokeWidth="2" />
            ))}
          </Wash>
          <Pen at={570} as="ellipse" cx="91" cy="65" rx="12" ry="34" fill={ink} />
          <Wash at={910}>
            <Plate x={102} r={34} shade={deep} rim={lake} edge={mint} />
            <Plate x={114} r={26} shade="#952f20" rim={vermilion} edge={saffron} />
            <ellipse cx="116" cy="65" rx="4" ry="9" fill={cream} />
          </Wash>
        </g>
      </g>
      <Pen
        at={1030}
        d="M19 37L13 29M29 32L27 18M40 30L43 21"
        stroke={vermilion}
        strokeWidth="3"
        strokeLinecap="round"
      />
    </>
  )
}

function Timer() {
  return (
    <>
      <Footing x={61} />
      <g transform="rotate(12 68 69)">
        <Pen as="rect" x="55" y="5" width="23" height="16" rx="4" fill={ink} />
        <Wash at={350}>
          <path d="M60 7V16M66 7V16M72 7V16" stroke={mint} strokeWidth="2" />
          <path d="M26 40L16 30L28 19L39 30ZM95 30L106 19L118 31L107 41Z" fill={lake} />
        </Wash>
        <Pen at={110} as="circle" cx="69" cy="72" r="51" fill={deep} />
        <Pen at={250} as="circle" cx="64" cy="68" r="51" fill={lake} />
        <Pen at={395} as="circle" cx="64" cy="68" r="44" fill={cream} />
        <Wash at={735}>
          <path d="M64 32A36 36 0 0 1 95 86L64 68Z" fill={saffron} opacity=".72" />
          <path d="M31 41Q46 20 74 24" fill="none" stroke="#9fcbb3" strokeWidth="2.5" />
          {Array.from({ length: 12 }, (_, i) => (
            <path
              key={i}
              d={i % 3 ? 'M64 30v4' : 'M64 29v9'}
              stroke={ink}
              strokeWidth={i % 3 ? 2.5 : 4}
              transform={`rotate(${i * 30} 64 68)`}
            />
          ))}
        </Wash>
        <Pen at={840} d="M64 68L45 58" stroke={ink} strokeWidth="6" strokeLinecap="round" />
        <g className="field-timer-hand">
          <Pen at={960} d="M56 78L83 44" stroke={vermilion} strokeWidth="4" strokeLinecap="round" />
        </g>
        <Wash at={1220}>
          <circle cx="64" cy="68" r="7" fill={ink} />
          <circle cx="64" cy="68" r="4" fill={saffron} />
        </Wash>
      </g>
    </>
  )
}

function Film() {
  return (
    <>
      <Footing x={69} color={mint} />
      <g transform="rotate(-5 61 62)">
        <Pen as="rect" x="10" y="46" width="101" height="66" rx="6" fill={deep} />
        <Pen at={150} as="rect" x="8" y="41" width="100" height="65" rx="6" fill={lake} />
        <Wash at={520}>
          <path d="M8 43H108V58H8Z" fill={ink} />
          {[14, 38, 62, 86].map((x) => (
            <path key={x} d={`M${x} 43h13l-9 15H${x - 9}Z`} fill={cream} />
          ))}
          <path d="M16 67H83M16 97H82" stroke={mint} strokeWidth="2" />
          <path d="M39 72L39 92L56 82Z" fill={cream} />
        </Wash>
        <g className="field-clapper">
          <Pen at={310} d="M9 42L105 24L102 9L6 27Z" fill={ink} />
          <Wash at={670}>
            {[21, 45, 69, 93].map((x) => (
              <path key={x} transform="rotate(-10.6 9 42)" d={`M${x - 10} 27h13l9 15h-13Z`} fill={cream} />
            ))}
          </Wash>
        </g>
        <Wash at={860}>
          <circle cx="13" cy="42" r="6" fill={saffron} />
          <circle cx="13" cy="42" r="2.5" fill={deep} />
        </Wash>
      </g>
      <g transform="translate(96 87)">
        <Pen at={610} as="circle" cx="3" cy="4" r="30" fill={bronze} />
        <Pen at={750} as="circle" r="30" fill={saffron} />
        <Wash at={1080}>
          <circle r="26" stroke={cream} strokeWidth="2" fill="none" />
          <g className="field-reel">
            {[0, 72, 144, 216, 288].map((a) => (
              <g key={a} transform={`rotate(${a})`}>
                <circle cy="-16" r="7" fill={bronze} />
                <circle cy="-15" r="5.5" fill={deep} />
              </g>
            ))}
          </g>
          <circle r="5" fill={vermilion} />
        </Wash>
      </g>
    </>
  )
}

function Wallet() {
  return (
    <>
      <Footing x={64} />
      <Pen d="M10 57Q10 45 24 42L101 26Q113 24 113 37V101L26 113Z" fill={deep} />
      <Wash at={320}>
        <path d="M17 52L107 34V47L17 67Z" fill={lake} />
        <path d="M13 49L104 31" stroke={mint} strokeWidth="2" />
      </Wash>
      <g className="field-wallet-card">
        <g transform="rotate(-12 62 48)">
          <Pen at={190} as="rect" x="22" y="17" width="82" height="55" rx="7" fill={bronze} />
          <Pen at={325} as="rect" x="21" y="13" width="82" height="55" rx="7" fill={saffron} />
          <Wash at={650}>
            <path d="M21 25H103V35H21Z" fill={vermilion} />
            <path d="M27 16H96" stroke="#ffdf9a" strokeWidth="2" />
            <circle cx="82" cy="45" r="7" fill={cream} />
            <circle cx="90" cy="45" r="7" opacity=".8" fill={vermilion} />
            <rect x="29" y="41" width="16" height="12" rx="3" fill={cream} />
            <path d="M34 42V52M40 42V52M30 47H44" stroke="#d4924b" strokeWidth="1.5" />
          </Wash>
        </g>
      </g>
      <Pen
        at={460}
        d="M11 52Q13 59 28 59L106 54Q116 54 116 65V104Q116 113 105 114L25 116Q10 116 10 104Z"
        fill={deep}
      />
      <Pen
        at={560}
        d="M10 51Q12 57 25 57L102 53Q111 53 111 63V100Q111 108 102 108L22 111Q10 111 10 99Z"
        fill={lake}
      />
      <Wash at={840}>
        <path
          d="M17 62L104 58V101L17 105Z"
          fill="none"
          stroke={mint}
          strokeWidth="1.5"
          strokeDasharray="4 4"
        />
        <path d="M21 69L86 66L21 96Z" fill={mint} opacity=".15" />
        <path d="M119 72V93H93Q78 93 78 81Q78 70 92 70Z" fill={ink} />
        <path d="M119 68V89H92Q79 89 79 78Q79 68 92 68Z" fill={vermilion} />
        <circle cx="93" cy="78" r="6" fill={bronze} />
        <circle cx="93" cy="76" r="5" fill={saffron} />
      </Wash>
      <g fill="none" stroke={cream} strokeWidth="3.4" strokeLinecap="round">
        {[0, 1, 2].map((i) => (
          <g className="field-contactless" style={{ '--contact-index': i }} key={i}>
            <Pen
              at={980 + i * 150}
              span={315}
              d={`M${33 + i * 9} ${79 - i * 5}q${5 + i * 5} ${5 + i * 5} 0 ${10 + i * 10}`}
              stroke={cream}
            />
          </g>
        ))}
      </g>
    </>
  )
}

// The two pitch radii share one module, and the six-tooth wheel runs
// backwards at 10/6 the angular speed. Each hub stays fixed on its axle.
function Gear({ teeth, tint, bevel, at }) {
  const pitch = teeth * 3
  const tooth = Array.from({ length: teeth }, (_, i) => {
    const polar = (p, r) => {
      const a = ((i + p) * 2 * Math.PI) / teeth
      return (r * Math.cos(a)).toFixed(2) + ' ' + (r * Math.sin(a)).toFixed(2)
    }
    return [
      polar(-0.36, pitch - 3),
      polar(-0.17, pitch + 3),
      polar(0.17, pitch + 3),
      polar(0.36, pitch - 3),
    ].join('L')
  }).join('L')
  return (
    <>
      <g className={teeth === 10 ? 'field-gear-drive' : 'field-gear-idler'}>
        <Pen at={at} d={'M' + tooth + 'Z'} fill={tint} />
        <Wash at={at + 390}>
          <circle r={pitch - 6} fill={bevel} />
          <circle r={pitch - 9} fill={cream} />
          {Array.from({ length: teeth / 2 }, (_, i) => (
            <path
              key={i}
              transform={`rotate(${(i * 720) / teeth})`}
              d={`M0 0H${pitch - 6}`}
              stroke={tint}
              strokeWidth={teeth - 1}
            />
          ))}
        </Wash>
      </g>
      <Wash at={at + 590}>
        <circle r={teeth} fill={bevel} />
        <circle r={teeth - 2} fill={ink} />
        <circle r={teeth - 4} fill={saffron} />
      </Wash>
    </>
  )
}

function Mechanism() {
  return (
    <>
      <Footing x={75} y={58} color={mint} />
      <g transform="rotate(-23 66 65)">
        <Pen d="M39 30H95C132 30 134 94 95 94H73L59 105Q51 110 39 110C-8 109 -7 30 39 30Z" fill={deep} />
        <Pen
          at={110}
          d="M39 25H95C132 25 134 89 95 89H72L57 101Q49 105 39 105C-8 104 -7 25 39 25Z"
          fill={lake}
        />
        <Wash at={440}>
          <circle cx="43" cy="65" r="36" fill={ink} />
          <circle cx="91" cy="65" r="23" fill={ink} />
          <path d="M23 34Q32 27 45 27H94Q110 27 117 40" fill="none" stroke={mint} strokeWidth="2.4" />
          <circle cx="104" cy="37" r="4" fill={saffron} />
          <circle cx="93" cy="35" r="3" fill={mint} />
        </Wash>
        <g transform="translate(43 65)">
          <Gear teeth={10} at={465} tint={saffron} bevel={bronze} />
        </g>
        <g transform="translate(91 65) rotate(30)">
          <Gear teeth={6} at={650} tint={vermilion} bevel="#963b2d" />
        </g>
      </g>
    </>
  )
}

function SearchGlass() {
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      <g transform="rotate(-9 61 65)">
        <Pen d="M14 28H84V109H14Z" fill={lake} />
        <Pen at={95} d="M22 15H78L95 32V104H22Z" fill={cream} />
        <Wash at={410}>
          <path d="M78 15V32H95L78 37Z" fill="#dfb271" />
          <path d="M78 15L95 32H78Z" fill="#ffdc93" />
          <rect x="33" y="27" width="33" height="7" rx="2" fill={vermilion} />
          {[42, 52, 62, 72, 82, 92].map((y, i) => (
            <path
              key={y}
              d={'M34 ' + y + 'h' + (i % 3 === 2 ? 25 : 47)}
              stroke={i === 1 ? saffron : mint}
              strokeWidth="3"
            />
          ))}
        </Wash>
      </g>
      <g className="field-search-glass">
        <Wash at={550}>
          <circle cx="67" cy="70" r="31" fill={deep} opacity=".28" />
          <path d="M84 82L112 110" stroke={deep} strokeWidth="15" />
          <path d="M88 83L116 111" stroke={bronze} strokeWidth="14" />
          <path d="M91 87L116 111" stroke={saffron} strokeWidth="11" />
          <path d="M99 91L115 107" stroke={cream} strokeWidth="2.4" />
          <path d="M96 83L85 94" stroke={ink} strokeWidth="5" />
        </Wash>
        <Pen at={355} as="circle" cx="66" cy="63" r="32" fill={ink} />
        <Pen at={520} as="circle" cx="66" cy="61" r="31" fill={saffron} />
        <Pen at={615} as="circle" cx="66" cy="61" r="26.5" fill={deep} />
        <Wash at={960}>
          <circle cx="66" cy="61" r="23.5" fill="#b6efdb" />
          <path d="M47 49Q65 30 84 48L51 77Q41 67 47 49" fill={cream} opacity=".6" />
          <path d="M52 62H80M55 71H70" stroke={lake} strokeWidth="4" />
          <path d="M53 53H73" stroke={vermilion} strokeWidth="5" />
          <path
            className="field-glass-light"
            d="M48 54Q52 43 66 42"
            stroke="white"
            fill="none"
            strokeWidth="4"
          />
        </Wash>
      </g>
    </g>
  )
}

function LogicChip() {
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      <Pen d="M9 75L65 47L123 75V85L66 117L9 85Z" fill={deep} />
      <Wash at={345} stroke={saffron} strokeWidth="3" fill="none">
        {Array.from({ length: 7 }, (_, i) => (
          <path key={i} d={`M${17 + i * 7} ${85 + i * 4}l-8 5v5M${115 - i * 7} ${85 + i * 4}l8 5v5`} />
        ))}
      </Wash>
      <Pen at={210} d="M9 75L66 44L123 75L66 106Z" fill={mint} />
      <g className="field-chip-board">
        <Pen at={385} d="M13 58L66 30L119 58V66L66 95L13 66Z" fill={bronze} />
        <Pen at={480} d="M13 58L66 29L119 58L66 86Z" fill={saffron} />
        <Wash at={715} fill="none" stroke={cream} strokeWidth="2">
          <path d="M26 58L66 36L106 58L66 79ZM38 65L62 52M95 65L72 52M51 71L66 63L82 71" />
        </Wash>
      </g>
      <g className="field-chip-die">
        <Pen at={545} d="M19 41L66 16L113 41V50L66 76L19 50Z" fill={ink} />
        <Pen at={675} d="M19 41L66 15L113 41L66 66Z" fill="#a7e6ce" />
        <Pen at={810} d="M34 41L66 23L98 41L66 58Z" fill={deep} />
        <Wash at={1030}>
          <path d="M33 37L65 20L81 28M71 59L103 42" stroke={cream} fill="none" strokeWidth="2" />
          <path d="M45 41L66 30L87 41L66 52Z" fill={lake} />
          <path className="field-chip-spark" d="M50 41L66 33L82 41L66 49Z" fill="#ffd479" />
          <path d="M64 37L74 42L66 46L57 41Z" fill={cream} />
        </Wash>
      </g>
      <Wash at={1100} fill={cream}>
        {[0, 1, 2].map((i) => (
          <circle
            key={i}
            className="field-chip-spark"
            cx={77 + 10 * i}
            cy={98 - 5.4 * i}
            r="2.4"
            style={{ '--pin': i + 1 }}
          />
        ))}
      </Wash>
    </g>
  )
}

function Dialogue() {
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      <Footing x={66} />
      <g transform="rotate(-6 57 48)">
        <Pen
          at={45}
          d="M23 21H86Q104 21 104 39V63Q104 81 88 81H46L23 96L26 81Q9 81 9 65V38Q9 21 23 21Z"
          fill={deep}
        />
        <Pen
          at={210}
          d="M19 16H85Q101 16 101 33V58Q101 74 84 74H43L22 90L24 74Q6 74 6 57V33Q6 16 19 16Z"
          fill={cream}
        />
        <Wash at={500} fill={lake}>
          {[0, 1, 2].map((i) => (
            <circle
              className="field-speaking-dot"
              key={i}
              cx={35 + 17 * i}
              cy="44"
              r="6"
              style={{ '--dot': i }}
            />
          ))}
          <path d="M16 30Q16 24 24 24" fill="none" stroke={saffron} strokeWidth="3" />
        </Wash>
      </g>
      <g className="field-answer">
        <Pen
          at={565}
          d="M67 62H111Q126 62 126 77V94Q126 107 113 108L117 121L96 109H67Q53 109 53 94V76Q53 62 67 62Z"
          fill={bronze}
        />
        <Pen
          at={790}
          d="M65 57H109Q123 57 123 72V88Q123 102 110 102L113 115L93 103H65Q50 103 50 88V72Q50 57 65 57Z"
          fill={saffron}
        />
        <Wash at={990} stroke={cream} strokeWidth="4.5">
          <path d="M64 74H109M64 86H94" />
        </Wash>
      </g>
    </g>
  )
}
function CaptionTrack() {
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      <g transform="rotate(-6 64 66)">
        <Pen at={15} as="rect" x="13" y="21" width="112" height="89" rx="9" fill={deep} />
        <Pen at={154} as="rect" x="8" y="16" width="112" height="88" rx="9" fill={cream} />
        <Pen at={282} as="rect" x="14" y="22" width="100" height="67" rx="5" fill={ink} />
        <Wash at={510}>
          <circle cx="64" cy="47" r="15" fill={saffron} />
          <path d="M60 38L72 47L60 55Z" fill={cream} />
        </Wash>
        <Wash at={688} stroke={mint} strokeWidth="3.2" fill="none">
          <path className="field-caption-spool" d="M27 70H45M51 70H75M81 70H102M42 79H86" />
        </Wash>
        <Wash at={790}>
          <path d="M18 96H109" stroke={lake} strokeWidth="3.5" />
          <g className="field-caption-head">
            <path d="M59 91V113" stroke={vermilion} strokeWidth="3" />
            <circle cx="59" cy="96" r="5" fill={vermilion} />
          </g>
        </Wash>
      </g>
      <Pen at={970} as="rect" x="81" y="82" width="43" height="34" rx="7" fill={saffron} />
      <Pen
        at={1240}
        d="M93 105Q89 106 89 99Q89 92 95 92M93 105H97M111 105Q105 106 105 99Q105 92 112 92M111 105H115"
        fill="none"
        stroke={cream}
        strokeWidth="4"
      />
    </g>
  )
}

function ProgramWindow() {
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      <g transform="rotate(8 68 64)">
        <Pen as="rect" x="24" y="20" width="91" height="77" rx="8" fill={lake} />
        <Wash at={330}>
          <path d="M25 37H113M49 27H104" stroke={mint} strokeWidth="3" />
          <circle cx="35" cy="28" r="3" fill={saffron} />
        </Wash>
      </g>
      <g className="field-program-pane">
        <Pen at={190} as="rect" x="10" y="33" width="105" height="77" rx="9" fill={deep} />
        <Pen at={325} as="rect" x="8" y="28" width="105" height="77" rx="9" fill={cream} />
        <Wash at={620}>
          <path d="M8 45V37Q8 28 17 28H104Q113 28 113 37V45Z" fill="#83d3b4" />
          {[vermilion, saffron, lake].map((fill, i) => (
            <circle key={fill} cx={18 + 9 * i} cy="37" r="3" fill={fill} />
          ))}
          <rect x="15" y="51" width="90" height="47" rx="4" fill={ink} />
          <path
            d="M31 65L21 74L31 83M49 65L59 74L49 83M44 60L36 87"
            stroke="#ffce76"
            fill="none"
            strokeWidth="4"
          />
          <g className="field-program-lines" strokeWidth="3.6" fill="none">
            <path d="M69 64H96M75 80H93" stroke={mint} />
            <path d="M75 72H87M69 88H81" stroke={cream} />
          </g>
        </Wash>
      </g>
      <g className="field-program-pointer">
        <Pen at={920} d="M87 80L119 96L106 100L114 115L105 120L97 105L88 114Z" fill={saffron} />
        <Wash at={1290}>
          <path
            d="M87 80L119 96L106 100L114 115L105 120L97 105L88 114Z"
            fill="none"
            stroke={deep}
            strokeWidth="2"
          />
          <path d="M91 87L108 95M92 90V101" stroke={cream} strokeWidth="2.6" />
        </Wash>
      </g>
    </g>
  )
}

// Local 132-unit cutouts. Closed paths receive pigment after the outline,
// open paths keep the pen stroke. No motion or timing outside the stage's
// shared reveal (including the reduced-motion and static export paths).
const sketches = {
  transcript: [
    [ink, 'M20 20L88 12L115 34L117 102L32 114Z'],
    [cream, 'M16 14L86 8L109 30L112 98L28 108Z'],
    [saffron, 'M85 8L109 30L86 33Z'],
    [lake, 'M32 36L64 33M34 48L83 44M36 60L64 57', 5],
    [deep, 'M8 74Q7 67 16 66L80 59Q89 58 90 66L93 89L80 90L72 101L68 91L21 96Q11 97 10 88Z'],
    [mint, 'M20 80V84M29 76V87M38 72V87M47 75V82M56 69V87M65 71V81M74 74V78', 4],
    [vermilion, 'M96 55L102 54L105 83L99 84Z'],
  ],
  mic: [
    [deep, 'M33 49Q31 87 64 92Q98 94 98 50M65 92V109', 7],
    [ink, 'M42 116Q43 105 65 105Q86 105 90 116Z'],
    [lake, 'M47 111Q48 106 65 106Q79 106 84 111Z'],
    [deep, 'M44 34Q42 11 64 9Q86 9 87 31L88 58Q87 81 65 81Q43 81 44 57Z'],
    [vermilion, 'M45 31Q45 12 64 12Q81 12 82 31V53Q82 70 65 72Q45 72 45 52Z'],
    [saffron, 'M49 27Q57 13 73 20L75 27L66 61Q51 60 50 51Z'],
    [deep, 'M45 31H60M45 40H55M45 49H60M82 31H72M82 40H76M82 49H72', 4],
    [mint, 'M21 42V64M12 49V57M110 41V65M119 48V58', 5],
    [cream, 'M56 22Q61 16 69 20', 3],
  ],
  proof: [
    [lake, 'M16 23L89 12L103 99L30 115Z'],
    [ink, 'M10 25L82 16L95 99L24 109Z'],
    [cream, 'M12 21L80 12L93 95L25 105Z'],
    [ink, 'M27 39L60 34M29 51L70 45M31 64L57 60', 4],
    [vermilion, 'M30 70L53 67M37 82L45 74L54 79', 3],
    [deep, 'M56 90L61 69L103 20Q111 15 121 34L78 84Z'],
    [saffron, 'M64 69L101 25L114 35L76 80Z'],
    [cream, 'M59 84L64 69L76 80L65 84Z'],
    [vermilion, 'M100 27L107 19Q116 16 121 30L115 38Z'],
    [bronze, 'M72 72L106 32', 3],
  ],
  versions: [
    [deep, 'M8 66L57 47L123 75L124 88L67 118L8 82Z'],
    [mint, 'M9 66L60 45L121 73L66 103Z'],
    [lake, 'M10 46L57 31L122 54L123 66L66 96L10 65Z'],
    [cream, 'M10 46L60 26L120 54L66 83Z'],
    [bronze, 'M9 37L65 69L122 45V33L58 13Z'],
    [saffron, 'M9 31L63 8L122 33L64 59Z'],
    [cream, 'M23 31L63 14L104 33L65 50Z'],
    [ink, 'M48 27L76 39M59 23L85 34', 4],
    [vermilion, 'M92 41L107 35V59L100 55L92 64Z'],
  ],
  report: [
    [deep, 'M21 16L103 11L109 110L30 119Z'],
    [lake, 'M17 14L100 8L107 104L25 115Z'],
    [cream, 'M29 19L95 14L102 99L36 107Z'],
    [saffron, 'M40 30L77 27V35L41 39Z'],
    [ink, 'M42 53L82 49M43 64L86 60M44 75L69 72M45 86L79 83', 4],
    [deep, 'M14 33L31 31M16 52L32 50M18 72L34 70M19 92L36 90', 6],
    [vermilion, 'M78 12L90 11L93 46L86 40L81 46Z'],
    [mint, 'M105 49L116 48L117 63L106 64Z'],
  ],
  slides: [
    [deep, 'M32 114L64 62L99 114M64 65V109', 6],
    [ink, 'M13 22L119 18L121 84L15 90Z'],
    [cream, 'M16 24L115 21L116 80L19 85Z'],
    [lake, 'M8 14L122 10L124 23L8 26Z'],
    [saffron, 'M28 36H63V44H28Z'],
    [ink, 'M30 56H78M30 67H61', 4],
    [vermilion, 'M116 104L78 45', 5],
    [bronze, 'M75 47A6 6 0 1 1 87 47A6 6 0 1 1 75 47Z'],
    [mint, 'M15 17L72 15', 3],
  ],
  board: [
    [ink, 'M10 16L119 12L123 104L13 111Z'],
    [saffron, 'M7 12L118 9L120 101L11 106Z'],
    [lake, 'M14 19L112 16L114 94L18 99Z'],
    [cream, 'M39 47Q48 28 73 41Q84 61 60 64Q39 64 39 47ZM72 44L91 31M76 57L95 72M48 62L34 80', 3],
    [mint, 'M82 27L103 24L104 36L84 38ZM24 76L46 74V88L25 89Z'],
    [saffron, 'M50 46L68 45L69 55L50 56Z'],
    [vermilion, 'M82 68L104 66L106 79L84 81Z'],
    [cream, 'M63 99L78 98', 5],
    [deep, 'M88 90L109 89L111 100L89 101Z'],
  ],
  photo: [
    [deep, 'M35 12L125 29L105 112L19 94Z'],
    [mint, 'M33 9L122 26L102 107L17 91Z'],
    [ink, 'M8 33L91 17L109 104L26 121Z'],
    [cream, 'M6 29L89 14L106 99L22 117Z'],
    [saffron, 'M15 36L82 23L93 81L26 95Z'],
    [cream, 'M60 42A8 8 0 1 1 76 42A8 8 0 1 1 60 42Z'],
    [lake, 'M23 77L39 51L64 73L76 56L91 70L93 81L26 95Z'],
    [ink, 'M24 84L40 71L56 78L77 65L92 75L93 81L26 95Z'],
    [vermilion, 'M48 104L70 99', 3],
  ],
  feedback: [
    [deep, 'M7 31Q7 22 16 22L86 17Q94 17 95 26L98 61Q98 68 90 69L44 72L24 89L25 74Q10 75 10 64Z'],
    [mint, 'M12 30L89 24L92 63L41 66L30 76V67L16 68Z'],
    [ink, 'M26 42L70 39M27 53L49 51', 5],
    [bronze, 'M53 68Q53 58 63 58L114 62Q124 63 123 72L120 99L108 100L107 114L90 101L60 99Q51 99 52 91Z'],
    [vermilion, 'M50 64Q50 54 60 54L111 58Q121 59 120 68L117 96L104 95L103 107L89 96L58 94Q48 94 49 87Z'],
    [cream, 'M68 75H69M84 76H85M100 77H101', 7],
    [saffron, 'M101 37L107 26M110 45L121 42', 4],
  ],
  circle: [
    [deep, 'M29 112V67M98 110V66M65 114V87', 8],
    [lake, 'M41 55Q36 27 61 27Q85 26 88 54Z'],
    [deep, 'M48 23A14 14 0 1 1 76 23A14 14 0 1 1 48 23Z'],
    [ink, 'M7 62C8 28 122 29 124 60L124 71C121 105 8 108 7 71Z'],
    [saffron, 'M7 61C8 25 125 29 124 60C125 95 8 98 7 61Z'],
    [cream, 'M41 56L64 45L84 58L62 73Z'],
    [bronze, 'M53 56L63 52M60 61L70 57', 3],
    [vermilion, 'M5 101Q6 69 22 69Q42 67 46 108L7 106ZM86 107Q84 74 106 73Q124 73 126 102Z'],
    [deep, 'M10 66A13 13 0 1 1 36 66A13 13 0 1 1 10 66ZM92 69A13 13 0 1 1 118 69A13 13 0 1 1 92 69Z'],
  ],
  team: [
    [deep, 'M14 35L66 29L71 79L56 79C67 105 28 107 37 84L19 86Z'],
    [lake, 'M11 29L63 23L66 41C91 24 94 68 68 60L70 74L52 76C65 101 25 102 34 79L16 81Z'],
    [mint, 'M16 34L52 30M21 41L24 64', 4],
    [bronze, 'M68 31L112 26L119 75L76 80L74 69C96 75 98 34 73 40Z'],
    [saffron, 'M67 24L112 19L118 68L75 74L73 63C96 71 96 28 69 34Z'],
    [cream, 'M86 28L104 26L105 39', 4],
    [vermilion, 'M78 79L91 77C81 58 111 54 104 75L119 73L124 111L82 116Z'],
    [cream, 'M86 86L105 84', 3],
  ],
  idea: [
    [bronze, 'M38 78C-2 20 98 -5 104 49Q106 65 88 80L85 98L51 99L49 87Z'],
    [saffron, 'M35 74C-6 18 94 -9 100 45Q102 61 84 76L81 93L48 95L45 83Z'],
    [cream, 'M35 49Q36 30 57 28', 6],
    [ink, 'M59 89L48 55L58 63L65 50L72 62L83 53L72 88', 4],
    [deep, 'M46 85L88 82L85 107L76 109Q70 122 60 111L51 110Z'],
    [mint, 'M48 91L86 88M50 101L85 97', 4],
    [vermilion, 'M16 24L25 32M50 6L51 13M89 7L85 14M111 33L122 27M112 61L123 64M12 68L22 64', 4],
  ],
  checklist: [
    [deep, 'M20 17L100 12L109 111L27 118Z'],
    [lake, 'M17 14L98 9L105 107L24 114Z'],
    [cream, 'M25 21L91 16L98 100L31 106Z'],
    [bronze, 'M40 18L50 17Q57 -6 68 15H77V31L40 33Z'],
    [saffron, 'M39 14L50 13Q57 -8 68 11H77V26L39 29Z'],
    [ink, 'M36 42H47V53H36ZM38 61H49V72H38ZM40 80H51V91H40Z', 3],
    [lake, 'M58 45H80M60 65H85M62 84H79', 4],
    [vermilion, 'M94 83L115 24L125 28L105 87L94 102Z'],
    [deep, 'M94 102V83L105 87Z'],
  ],
  bookmark: [
    [deep, 'M10 81L83 55L124 85L52 118Q15 115 10 81Z'],
    [cream, 'M13 69L92 55L121 84L51 111Q18 108 13 69Z'],
    [ink, 'M10 70L79 42L123 73L50 104Z'],
    [lake, 'M10 65L79 36L123 68L50 98Z'],
    [saffron, 'M52 68L99 11L123 33L76 88L73 68Z'],
    [vermilion, 'M45 63L92 6L116 28L69 83L66 62Z'],
    [cream, 'M86 26L95 34M80 33L89 41', 4],
  ],
  lock: [
    [deep, 'M29 65V39C29 4 85 4 85 39V58', 16],
    [mint, 'M28 62V38C28 4 82 4 82 38V51', 6],
    [bronze, 'M16 53L96 48L100 107L21 114Z'],
    [saffron, 'M12 50L92 44L96 101L17 109Z'],
    [cream, 'M22 60L75 55', 4],
    [ink, 'M43 70A9 9 0 1 1 56 77L60 93L46 94L48 79Z'],
    [deep, 'M84 99L103 64M92 88L103 94M86 97L96 103', 8],
    [vermilion, 'M89 53A17 17 0 1 1 123 53A17 17 0 1 1 89 53Z'],
    [cream, 'M100 52A6 6 0 1 1 112 52A6 6 0 1 1 100 52Z'],
  ],
  mailbox: [
    [deep, 'M8 51L55 13L119 40L122 101L16 113Z'],
    [lake, 'M8 47L55 9L117 38L120 97L15 109Z'],
    [cream, 'M22 28L94 16L106 81L30 91Z'],
    [ink, 'M35 43L82 36M36 55L73 50', 4],
    [saffron, 'M8 47L73 79L15 109ZM117 38L64 82L120 97Z'],
    [bronze, 'M15 109L61 62L120 97Z'],
    [vermilion, 'M18 109L61 67L117 98Z'],
    [cream, 'M52 78A9 9 0 1 1 70 78A9 9 0 1 1 52 78Z'],
  ],
  lab: [
    [deep, 'M43 12H87L86 52L119 100Q126 116 102 117L24 116Q6 116 12 102L44 53Z'],
    [cream, 'M51 19H79L78 54L111 102Q115 110 101 110L28 109Q14 109 21 100L51 55Z'],
    [lake, 'M42 75Q57 63 72 72Q85 78 91 74L112 104L108 110L24 109L19 104Z'],
    [mint, 'M39 91Q65 79 99 94L109 105L27 104Z'],
    [saffron, 'M37 9H93V22H37Z'],
    [ink, 'M68 34H82M72 44H82', 4],
    [cream, 'M47 86H48M62 95H63M76 83H77', 7],
    [vermilion, 'M95 34H96M108 17H109', 8],
  ],
  sprout: [
    [ink, 'M65 75Q76 33 39 28M67 55Q83 30 105 26', 6],
    [lake, 'M61 49Q16 51 12 13Q56 8 61 49Z'],
    [mint, 'M72 50Q76 7 121 11Q109 48 72 50Z'],
    [ink, 'M23 20L57 44M76 45L109 20', 3],
    [bronze, 'M21 68L110 69L96 113Q63 122 35 112Z'],
    [vermilion, 'M27 72H101L90 110Q63 115 37 109Z'],
    [saffron, 'M16 58Q65 65 114 58L112 74Q68 82 19 74Z'],
    [cream, 'M42 86L47 101M28 67L64 70', 4],
  ],
  package: [
    [deep, 'M12 40L72 10L120 33L119 94L66 120L12 96Z'],
    [bronze, 'M14 39L67 62L117 36V91L66 114L14 92Z'],
    [saffron, 'M14 39L66 61L66 114L14 92Z'],
    [cream, 'M14 37L71 13L117 34L66 58Z'],
    [vermilion, 'M34 28L46 23L94 45V68L83 73V49Z'],
    [cream, 'M23 58L52 70V88L23 76Z'],
    [ink, 'M29 65L45 72M29 71L38 75', 3],
    [mint, 'M78 93L109 79', 3],
  ],
  bicycle: [
    [ink, 'M9 88A22 22 0 1 1 53 88A22 22 0 1 1 9 88ZM79 88A22 22 0 1 1 123 88A22 22 0 1 1 79 88Z', 8],
    [mint, 'M12 88A19 19 0 0 1 37 70M82 88A19 19 0 0 1 107 70', 3],
    [vermilion, 'M31 88L55 52L91 50L66 88ZM66 88L49 36M101 88L86 31', 6],
    [deep, 'M39 34H57M87 32H105L108 41', 7],
    [saffron, 'M58 88A8 8 0 1 1 74 88A8 8 0 1 1 58 88Z'],
    [ink, 'M66 88L72 100H79M15 46H31M8 56H20', 4],
  ],
}

function SmallSketch({ steps }) {
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      <Footing color={mint} />
      {steps.map(([pigment, d, width], i) => (
        <Pen
          key={i}
          at={Math.round((1350 * i) / (steps.length - 1))}
          span={620}
          d={d}
          {...(width ? { stroke: pigment, strokeWidth: width } : { fill: pigment })}
        />
      ))}
    </g>
  )
}

export function FieldIllustration({ illustration }) {
  const { kind, cancelled, ratio } = illustration
  return (
    <span
      className="field-print field-miniature"
      data-motif={kind}
      data-motif-variant={cancelled ? 'cancelled' : illustration.cool ? 'cool' : undefined}
      aria-hidden="true"
    >
      <svg viewBox="0 0 132 132">
        {Object.hasOwn(sketches, kind) && <SmallSketch steps={sketches[kind]} />}
        {kind === 'search' && <SearchGlass />}
        {kind === 'chip' && <LogicChip />}
        {kind === 'program' && <ProgramWindow />}
        {kind === 'dialogue' && <Dialogue />}
        {kind === 'captions' && <CaptionTrack />}
        {kind === 'receipt' && <Receipt />}
        {kind === 'workspace' && <Workspace />}
        {kind === 'mobile' && <Mobile />}
        {kind === 'pulse' && <Pulse />}
        {kind === 'training' && <Training />}
        {kind === 'film' && <Film />}
        {kind === 'timer' && <Timer />}
        {kind === 'wallet' && <Wallet />}
        {kind === 'mechanism' && <Mechanism />}
        {kind === 'book' && <Book />}
        {kind === 'seat' && <Seat />}
        {kind === 'calendar' && <Calendar cancelled={cancelled} />}
        {kind === 'route' && <Route />}
        {kind === 'gate' && <Gate />}
        {kind === 'hall' && (
          <g transform={ratio == null ? 'translate(0 11)' : undefined}>
            <Hall cool={illustration.cool} />
          </g>
        )}
        {ratio != null && (
          <Wash at={1310} span={385} fill="currentColor">
            <rect x="10" y="120" width="112" height="8" rx="2" opacity=".16" />
            <rect className="field-capacity-bar" x="10" y="120" width={112 * ratio} height="8" rx="2" />
          </Wash>
        )}
      </svg>
    </span>
  )
}

export function IllustratedLabel({ label, illustration }) {
  const { amount, cancelled } = illustration || {}
  if (illustration?.money) {
    const parts = []
    let pos = 0
    for (const { start, text } of illustration.money) {
      if (label.slice(start, start + text.length) !== text) return label
      parts.push(
        label.slice(pos, start),
        <span className="field-money" key={start}>
          {text}
        </span>,
      )
      pos = start + text.length
    }
    return (
      <>
        {parts}
        {label.slice(pos)}
      </>
    )
  }
  if (cancelled)
    return (
      <>
        {label.slice(0, -cancelled.length)}
        <span className="field-cancelled">{cancelled}</span>
      </>
    )
  if (!amount) return label
  const start = label.indexOf(amount.number)
  if (start > 8 || label.length - start > 9) return label
  const wide = /[０-９]/u.test(amount.number) && amount.number.length > 4
  return (
    <>
      {label.slice(0, start)}
      <span className="field-quantity" data-wide={wide || undefined}>
        <span>{amount.number}</span>
        {label.slice(start + amount.number.length)}
      </span>
    </>
  )
}
