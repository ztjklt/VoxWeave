// Comparison backdrops shared by the backend director and the browser overlay.
// Only whitelisted local URLs are ever sent to the client; positions are
// percentages of the 16:9 backdrop so names and literal notes stay anchored
// to the right figure and blank area at any card size.
//
// Standoff: the lower-left figure is the primary side (一方), the upper-right
// figure/building is the other side (另一方). Every other backdrop carries the
// name of the side currently being described above its figure's head.
export const DUEL_CATALOGUE = Object.freeze([
  {
    id: 'standoff',
    kind: 'standoff',
    side: 'both',
    src: '/art/duel/standoff.png',
    caption: '两方对峙',
    heads: { primary: { x: 26, y: 13 }, other: { x: 78, y: 4 } },
    // Bottom center, clear of both head name boxes.
    note: { left: 28, top: 82, width: 44 },
  },
  {
    id: 'primary-advantage-1',
    kind: 'advantage',
    side: 'primary',
    src: '/art/duel/primary-advantage-1.png',
    caption: '一方优点',
    head: { x: 66, y: 4 },
    // Below the foreground hands.
    note: { left: 34, top: 62, width: 40 },
  },
  {
    id: 'primary-advantage-2',
    kind: 'advantage',
    side: 'primary',
    src: '/art/duel/primary-advantage-2.png',
    caption: '一方优点2',
    head: { x: 68, y: 3 },
    // Above the raised left fist.
    note: { left: 4, top: 14, width: 30 },
  },
  {
    id: 'primary-advantage-3',
    kind: 'advantage',
    side: 'primary',
    src: '/art/duel/primary-advantage-3.png',
    caption: '一方优点3',
    head: { x: 72, y: 3 },
    // Blank upper-left corner.
    note: { left: 4, top: 8, width: 38 },
  },
  {
    id: 'primary-flaw',
    kind: 'flaw',
    side: 'primary',
    src: '/art/duel/primary-flaw.png',
    caption: '一方缺点',
    head: { x: 64, y: 6 },
    // Blank right area.
    note: { left: 70, top: 48, width: 27 },
  },
  {
    id: 'primary-victory',
    kind: 'victory',
    side: 'primary',
    src: '/art/duel/primary-victory.png',
    caption: '一方胜利',
    head: { x: 50, y: 2 },
    note: { left: 4, top: 64, width: 40 },
  },
  {
    id: 'other-advantage-1',
    kind: 'advantage',
    side: 'other',
    src: '/art/duel/other-advantage-1.png',
    caption: '另一方优点',
    head: { x: 70, y: 6 },
    // Between the two outstretched hands.
    note: { left: 34, top: 56, width: 32 },
  },
  {
    id: 'other-advantage-2',
    kind: 'advantage',
    side: 'other',
    src: '/art/duel/other-advantage-2.png',
    caption: '另一方优点2',
    head: { x: 70, y: 4 },
    // Upper-left corner.
    note: { left: 4, top: 8, width: 36 },
  },
  {
    id: 'other-advantage-3',
    kind: 'advantage',
    side: 'other',
    src: '/art/duel/other-advantage-3.png',
    caption: '另一方优点3',
    head: { x: 16, y: 2 },
    // Right side, allowed to overlap the pressed hands.
    note: { left: 62, top: 40, width: 34 },
  },
  {
    id: 'other-flaw',
    kind: 'flaw',
    side: 'other',
    src: '/art/duel/other-flaw.png',
    caption: '另一方缺点',
    head: { x: 68, y: 2 },
    // Blank left area.
    note: { left: 4, top: 48, width: 32 },
  },
  {
    id: 'other-victory',
    kind: 'victory',
    side: 'other',
    src: '/art/duel/other-victory.png',
    caption: '另一方胜利',
    head: { x: 52, y: 1 },
    note: { left: 4, top: 64, width: 36 },
  },
])

export const DUEL_ADVANTAGES = Object.freeze({
  primary: Object.freeze([
    'primary-advantage-1',
    'primary-advantage-2',
    'primary-advantage-3',
  ]),
  other: Object.freeze([
    'other-advantage-1',
    'other-advantage-2',
    'other-advantage-3',
  ]),
})

// Literal cues only; the director still verifies them against allowEmphasis().
export const DUEL_KIND_TAGS = Object.freeze({
  advantage: ['优点', '优势', '长处', '好处', '强项', '亮点', '领先', '擅长'],
  flaw: ['缺点', '劣势', '短板', '不足', '弱点', '弱项', '缺陷', '问题'],
  victory: ['更好', '更优', '胜出', '赢了', '占优', '优于', '更划算', '更值得', '胜在', '胜者', '结论', '总的来说', '综合来看'],
})
export const COMPARE_TAGS = Object.freeze([
  '对比', '相比', ' versus ', ' vs ', '一方', '另一方', '两边', '双方', '各自', '分别', 'pk',
])

const byId = new Map(DUEL_CATALOGUE.map((item) => [item.id, item]))

export function duelById(id) {
  return byId.get(id) || null
}

// Pick the backdrop for a beat. Advantage beats rotate randomly across that
// side's three shots; flaw and victory pick their single matching shot.
export function duelBackdrop({ kind = 'standoff', side = 'primary', advantageIndex = 0 } = {}) {
  if (kind === 'advantage') {
    const shots = DUEL_ADVANTAGES[side === 'other' ? 'other' : 'primary']
    return byId.get(shots[Math.abs(advantageIndex) % shots.length]) || byId.get('standoff')
  }
  if (kind === 'flaw') return byId.get(side === 'other' ? 'other-flaw' : 'primary-flaw')
  if (kind === 'victory') return byId.get(side === 'other' ? 'other-victory' : 'primary-victory')
  return byId.get('standoff')
}
