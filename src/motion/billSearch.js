import { drawPen } from '../pen/drawing.js'

// A gesture, not a facsimile. No check mark, signature, sum, price or
// transaction rows are invented. The original words remain on the right.
// Coordinates live on the inside of a narrow, unitemised piece of paper.
const reader = ['bill-reader', '', '', [
  '_s O114 208 85 8',
  'h M17 209 Q62 205 112 208 M178 206 L211 206',
  'pj M38 197 Q39 161 68 143 Q89 131 112 132 Q174 124 192 162 Q201 175 202 203 Q122 209 41 204 Z',
  '_a M51 181 Q65 147 95 148 L84 191 Z M155 142 Q174 149 185 173 L181 178 Z',
  'pw M97 136 L110 171 L148 136 Q121 119 97 136 Z',
  'sa M88 130 L98 124 L111 174 L83 155 L92 149 Z M111 173 L149 125 L163 140 L151 144 L155 154 Z',
  's M177 158 Q166 164 164 176 M123 171 L130 189',
  'pk M51 80 C38 46 58 30 90 28 Q147 8 159 45 Q179 51 166 82 L158 109 L132 119 L64 103 Z',
  'sp M147 95 C159 77 174 84 170 101 Q168 114 152 114',
  's M157 103 Q161 91 165 96',
  'bp M52 70 C59 37 125 35 145 64 Q141 80 155 87 C155 119 137 143 104 145 Q63 147 52 118 Q45 97 52 70 Z',
  '_k M52 76 Q46 53 90 47 L144 50 L145 77 Q124 74 116 60 Q98 80 83 79 L86 70 Q70 83 52 76',
  's M116 129 Q121 124 129 126',
  'b M126 80 L140 76',
  'pk O134 94 4 8',
  '_c O136 110 7 4',
  'r M131 112 L135 107 M138 112 L142 108',
  'pj M49 51 C54 18 82 9 115 15 Q153 18 164 58 L148 65 Q101 45 49 51 Z',
  'pc O105 14 7 5',
  'w M68 35 Q81 17 103 19 M117 20 Q137 29 138 49',
  'py M45 42 Q79 33 143 51 L149 65 Q82 52 44 56 Z',
  'bj M142 65 C120 65 75 80 33 69 Q12 61 39 52 Q69 42 142 61 Z',
  'w M37 62 Q62 51 93 56 M151 46 L154 52',
  'h M172 61 Q177 71 172 81 M178 66 L178 73',
  'r M23 91 L9 85 M18 105 L6 106 M180 41 L196 27 M184 52 L202 46',
]]

const slip = ['bill-curl', '', '', [
  'ba M48 194 Q41 165 20 148 Q15 142 21 139 L72 132 Q90 135 107 173 L128 206 L51 205 Z',
  'pw M56 189 Q51 171 29 143 L73 136 Q91 149 98 176 L108 194 Z',
  'sp M41 203 Q26 201 21 192 C16 187 18 181 23 182 Q15 171 23 169 Q26 158 40 163 L52 169 Q60 175 54 181 Q62 187 56 191 Q56 204 41 203 Z',
  's M23 169 Q32 169 43 177 M23 182 Q33 182 42 189 M31 195 L37 197',
  'pw M52 190 Q77 194 103 183 Q109 203 125 204 Q90 219 68 211 Q56 209 52 190 Z',
  'h M58 195 L65 204 M66 196 L71 201',
]]

const glass = ['bill-loupe', '', '', [
  'py M98 125 L118 112 L135 138 L122 148 Z',
  'bj M118 147 Q120 135 131 128 Q157 141 183 181 Q184 198 165 199 Q143 185 118 147 Z',
  'w M138 143 L167 177',
  'bk O79 101 44 44',
  'sy O79 101 40 40',
  'pa O79 101 35 35',
  'pw M51 110 C56 86 83 77 105 101 Q89 126 60 118 Z',
  'bk O71 108 11 13',
  '_w O75 103 4 4',
  'b M59 87 Q71 76 90 82',
  'w M50 96 Q58 73 78 73 M94 125 L103 117 M89 129 L91 128',
  'bp M135 165 C127 156 136 150 141 154 Q141 145 150 148 Q154 140 163 148 L175 161 Q181 168 173 180 Q165 191 151 189 Q133 187 129 173 Q126 164 135 165 Z',
  's M141 154 L150 163 M150 148 L158 157 M135 165 L142 171',
  'pa M147 190 Q172 185 177 163 L191 174 Q188 191 158 202 Z',
  't M174 191 L182 185',
]]

// The director has already checked negation, speculation and withdrawals.
// Use the current public emphasis only. A noun like 对账单 is not an action.
export function searchesBill(shot) {
  return shot.kind === 'receipt' && !shot.picture && !shot.items?.length &&
    (shot.main == null || shot.main === '') &&
    (shot.action === 'introduce' || shot.action === 'inspect') &&
    /^(?:核对|对账|核查|检查|查账|逐笔|查找|查看|查询|翻找|翻出来|搜索|[查搜找]了?一?下|拿来核|放大|仔细看|看清|[搜查找]不到)$/u.test(shot.accent)
}

export function drawBillSearch(g, open) {
  g.save()
  g.translate(-109, -96)
  const progress = (a, b) => Math.min(1, Math.max(0, (open - a) / (b - a)))
  drawPen(g, reader, progress(.06, .67))
  drawPen(g, slip, progress(.65, .83))
  drawPen(g, glass, progress(.72, 1))
  g.restore()
}
