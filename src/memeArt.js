// Original ink-wash redrawings of 20 internet meme templates.
// Silhouettes, poses and compositions follow the well-known meme formats;
// brushwork stays in the 500x300 paper-and-pigment language of src/art.js.
// No downloaded images, no real-person portraits, no third-party artwork.
const ink = '#112f51'
const deep = '#081b30'
const cobalt = '#1355bc'
const scarlet = '#f65432'
const gold = '#ffb831'
const paper = '#fff9e8'
const pine = '#095257'
const jade = '#19907e'
const skin = '#f2d9a8'

const shape = (fill, d) => `<path fill="${fill}" d="${d}"/>`
const line = (stroke, width, d) =>
  `<path stroke="${stroke}" stroke-width="${width}" fill="none" d="${d}"/>`
const circle = (fill, x, y, r) => `<circle fill="${fill}" cx="${x}" cy="${y}" r="${r}"/>`
const ellipse = (fill, x, y, rx, ry) =>
  `<ellipse fill="${fill}" cx="${x}" cy="${y}" rx="${rx}" ry="${ry}"/>`
const at = (x, y, scale, body) => `<g transform="translate(${x} ${y}) scale(${scale})">${body}</g>`
const text = (x, y, size, value, fill = ink) =>
  `<text x="${x}" y="${y}" font-size="${size}" font-family="SimSun,serif" fill="${fill}">${value}</text>`
const wash = (x, y, rx, ry, color = cobalt, opacity = 0.14) =>
  `<g opacity="${opacity}">${ellipse(color, x, y, rx, ry)}</g>`

// Inkprints are data URIs, so they work in both the browser and Node without
// extra asset files or build steps.
function print(draw) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 300" width="1000" height="600" stroke-linecap="round" stroke-linejoin="round">
    <defs><filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".68" numOctaves="3" stitchTiles="stitch"/></filter></defs>
    <rect width="500" height="300" fill="${paper}"/>
    <g>${draw()}</g>
    <rect width="500" height="300" opacity=".11" filter="url(#grain)"/>
  </svg>`
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg)
}

// Shared character silhouettes, kept consistent across multi-frame templates.
const soyjak = (x, y, dir) =>
  at(x, y, 1.05,
    circle(skin, 0, 0, 42) +
    circle(skin, -44, 4, 10) + circle(skin, 44, 4, 10) +
    shape(skin, 'M-7 0L7 0L10 14L-10 14Z') +
    `<rect x="-36" y="-16" width="28" height="20" rx="4" fill="none" stroke="${deep}" stroke-width="4"/>` +
    `<rect x="8" y="-16" width="28" height="20" rx="4" fill="none" stroke="${deep}" stroke-width="4"/>` +
    line(deep, 4, 'M-8-8L8-8') +
    circle(deep, -22, -6, 3) + circle(deep, 22, -6, 3) +
    ellipse(deep, 0, 28, 14, 11) +
    shape(pine, 'M-38 46Q0 34 38 46L44 90L-44 90Z') +
    line(skin, 12, dir < 0 ? 'M26 56L66 42L92 30' : 'M-26 56L-66 42L-92 30') +
    circle(skin, dir < 0 ? 92 : -92, 30, 7))

const vinceFrame = (level) => {
  const mouth = ['M-14 28Q0 26 14 28', 'M-20 22Q0 42 20 22', 'M-16 18Q0 62 16 18Z'][level]
  const brow = [
    'M-36-18L-8-14M8-14L36-18',
    'M-38-26L-8-16M8-16L38-26',
    'M-40-32L-8-18M8-18L40-32',
  ][level]
  const eye = [3, 4, 5][level]
  const aura = [
    wash(250, 145, 110, 85, cobalt, 0.1),
    wash(250, 145, 130, 95, gold, 0.16),
    wash(250, 145, 155, 110, scarlet, 0.2),
  ][level]
  return aura +
    at(250, 155, 1.1 + level * 0.05,
      shape(deep, 'M-76 115Q-64 52-28 44L28 44Q64 52 76 115Z') +
      shape(paper, 'M-24 44L24 44L16 92L-16 92Z') +
      shape(scarlet, 'M-7 48L7 48L11 100L0 114L-11 100Z') +
      shape(skin, 'M-22 20L22 20L24 48L-24 48Z') +
      shape(skin, 'M-46-58Q-48-76 0-78Q48-76 46-58L44 6Q30 36 0 38Q-30 36-44 6Z') +
      shape(deep, 'M-48-56Q-44-84 0-86Q44-84 48-56L38-56Q22-68 0-68Q-22-68-38-56Z') +
      line(deep, 3.5, brow) +
      circle(deep, -22, -8, eye) + circle(deep, 22, -8, eye) +
      line(ink, 3, 'M0-10L-3 12L5 13') +
      `<path stroke="${deep}" stroke-width="3" fill="${level === 2 ? deep : 'none'}" d="${mouth}"/>` +
      (level > 0 ? line(scarlet, 3, 'M-90 20L-125-10M90 20L125-10') : '') +
      (level > 1 ? line(scarlet, 4, 'M-60-90L-85-125M60-90L85-125M0-95L0-135') : '')
    ) +
    text(175, 268, 18, ['一、略感意外', '二、逐渐咧嘴', '三、仰头惊呼'][level], pine)
}

const dongPanel = (kind, caption, accent) =>
  wash(250, 150, 150, 85, accent, 0.1) +
  line(ink, 2, 'M170 40L170 250M330 40L330 250') +
  at(95, 145, 0.95,
    shape(ink, 'M-38 60Q-46 10-18-12L18-12Q40 14 36 60Z') +
    circle(skin, 0, -28, 28) +
    shape(ink, 'M-28-46Q0-70 28-46L24-34Q0-46-24-34Z') +
    `<rect x="-12" y="-66" width="24" height="16" rx="3" fill="${ink}"/>` +
    circle(deep, -10, -28, 3) + circle(deep, 10, -28, 3) +
    line(deep, 2.5, 'M-8-10Q0-6 8-10') +
    (kind === 2 ? line(scarlet, 4, 'M26 20L74-18') : '')
  ) +
  `<rect x="190" y="60" width="125" height="${kind === 1 ? 100 : 70}" rx="10" fill="${paper}" stroke="${ink}" stroke-width="3"/>` +
  text(205, 105, 16, caption[0], ink) +
  (caption[1] ? text(205, 140, 16, caption[1], kind === 1 ? scarlet : ink) : '') +
  (kind === 0 ? text(205, 220, 16, '……', ink) : '') +
  (kind === 2 ? shape(scarlet, 'M340 150L385 120L365 170Z') : '')

const drawings = {
  // A1 GigaChad: square-jawed, chiselled frontal bust with slicked-back hair.
  gigachad: () =>
    wash(250, 140, 130, 100, gold, 0.22) +
    at(250, 150, 1.05,
      shape(deep, 'M-115 120Q-95 55-48 42L-30 62L30 62L48 42Q95 55 115 120Z') +
      shape(skin, 'M-95 120Q-78 66-42 56L-30 78L30 78L42 56Q78 66 95 120Z') +
      shape(skin, 'M-30 30L30 30L36 70L-36 70Z') +
      shape(skin, 'M-48-66Q-50-88 0-90Q50-88 48-66L52-20L44 24L34 46L-34 46L-44 24L-52-20Z') +
      shape(deep, 'M-42-34L-10-30L-12-24L-44-28Z M10-30L42-34L44-28L12-24Z') +
      line(deep, 4, 'M-36-18L-12-18M12-18L36-18') +
      circle(deep, -24, -14, 3.5) + circle(deep, 24, -14, 3.5) +
      line(ink, 3, 'M0-14L-3 8L5 10') +
      line(deep, 3, 'M-16 22L16 22') +
      line(ink, 2, 'M-34 38L34 38') +
      shape(deep, 'M-50-64Q-48-96 0-98Q48-96 50-64L44-58Q30-74 0-74Q-30-74-44-58Z') +
      line(deep, 4, 'M-44 24L-34 46L34 46L44 24')) +
    line(gold, 3, 'M360 50L445 15M370 105L465 90M370 165L455 190') +
    text(320, 250, 20, '完美下颌', pine),

  // A2 EmotiGuy / Joe: smooth yellow 3D bean-man peeking and giving a thumbs-up.
  emotiguy: () =>
    wash(205, 150, 100, 95, gold, 0.22) +
    shape(pine, 'M55 40L102 40L102 250L55 250Z') +
    line(ink, 3, 'M102 40L102 250') +
    at(215, 150, 1.15,
      circle(gold, 0, -28, 46) +
      circle(gold, -48, -26, 8) + circle(gold, 48, -26, 8) +
      shape(gold, 'M-24 16Q0 8 24 16L30 72Q0 80-30 72Z') +
      line(gold, 14, 'M-22 28L-46 60M22 28L44 52') +
      line(gold, 15, 'M-14 70L-16 104M14 70L16 104') +
      circle(deep, -15, -32, 4) + circle(deep, 15, -32, 4) +
      line(deep, 3, 'M-10-8L10-8')) +
    at(365, 165, 1.25,
      shape(gold, 'M-4-6L14-6Q22-10 20-24Q18-40 6-38L-2-26L-22-26L-22 34L-4 34Z') +
      shape(gold, 'M-4-6L14-6L14 34L-4 34Z') +
      line(deep, 3, 'M-4-6L-4 34M14-6L14 30')) +
    text(150, 270, 18, '无语黄豆', pine),

  // A3 Two Soyjaks: bald, glasses, big noses leaning in and pointing.
  soyjaks: () =>
    wash(250, 150, 170, 100, cobalt, 0.12) +
    soyjak(125, 155, 1) + soyjak(375, 155, -1) +
    circle(scarlet, 250, 195, 14) +
    text(195, 270, 18, '指指点点', pine),

  // A4 Vince McMahon three-frame escalation, same suit and face throughout.
  vince0: () => vinceFrame(0),
  vince1: () => vinceFrame(1),
  vince2: () => vinceFrame(2),

  // A5 Vulgar penguin: 3D sunglasses penguin with a bottom caption bar.
  penguin: () =>
    wash(250, 145, 95, 105, ink, 0.1) +
    at(250, 140, 1.05,
      ellipse(deep, 0, 12, 58, 78) +
      ellipse(paper, 0, 26, 40, 56) +
      shape(deep, 'M-55-14Q-78 20-68 62Q-54 60-50 36Z M55-14Q78 20 68 62Q54 60 50 36Z') +
      shape(gold, 'M-11-16L11-16L0 4Z') +
      shape(gold, 'M-38 86L-10 86L-24 108Z M10 86L38 86L24 108Z') +
      shape(deep, 'M-46-40L46-40L42-16L8-16L0-22L-8-16L-42-16Z') +
      line(paper, 2, 'M-38-34L-20-34M10-34L28-34')) +
    shape(deep, 'M90 232L410 232L410 278L90 278Z') +
    text(145, 264, 24, '上早八…', paper) +
    text(190, 28, 18, '高雅人士', pine),

  // A6 吗喽: small crouching macaque with big eyes, long tail and woeful face.
  monkey: () =>
    wash(250, 165, 115, 85, gold, 0.16) +
    at(250, 165, 1.05,
      line(pine, 9, 'M42 46Q108 42 112-10Q114-42 88-40') +
      shape(pine, 'M-34 8Q0-8 34 8L42 72Q0 82-42 72Z') +
      line(pine, 10, 'M-28 40L-52 72L-24 76M28 40L52 72L24 76') +
      circle(pine, -48, -34, 18) + circle(pine, 48, -34, 18) +
      circle(skin, -48, -34, 10) + circle(skin, 48, -34, 10) +
      circle(pine, 0, -34, 44) +
      shape(skin, 'M-30-44Q0-58 30-44L32-8Q0 16-32-8Z') +
      circle(deep, -13, -30, 4.5) + circle(deep, 13, -30, 4.5) +
      circle(paper, -14, -32, 1.5) + circle(paper, 12, -32, 1.5) +
      circle(scarlet, 0, -14, 5) +
      line(deep, 2.5, 'M-9 0Q0-5 9 0')) +
    text(150, 270, 18, '吗喽的命也是命', pine),

  // A7 Polar Bear 2026: awkward kneeling AI bear in snow, with date card.
  polar: () =>
    wash(250, 210, 190, 55, cobalt, 0.12) +
    shape(paper, 'M0 224Q120 196 250 218Q370 198 500 222L500 300L0 300Z') +
    line(cobalt, 2, 'M0 224Q120 196 250 218Q370 198 500 222') +
    at(185, 175, 1,
      shape(paper, 'M-78 58Q-86-6-42-38L-18-58L10-40L36-52L44-18Q76 6 62 58Z') +
      line(ink, 3, 'M-78 58Q-86-6-42-38L-18-58L10-40L36-52L44-18Q76 6 62 58') +
      line(ink, 4, 'M-52 42L-82 74M-44 48L-68 82M-36 50L-52 84') +
      line(ink, 4, 'M48 42L78 76M40 48L62 84') +
      circle(paper, 4, -36, 28) +
      line(ink, 2, 'M-24-36Q4-68 32-36') +
      circle(deep, -8, -40, 4) + circle(deep, 16, -43, 4) +
      ellipse(deep, 4, -22, 8, 5) +
      line(ink, 2, 'M-8-12Q4-6 16-14')) +
    shape(paper, 'M325 45L445 45L445 145L325 145Z') +
    line(scarlet, 3, 'M325 45L445 45L445 145L325 145Z') +
    text(338, 82, 22, '2026', scarlet) +
    text(338, 118, 18, '年11月', ink) +
    text(145, 268, 18, '以后才懂', pine),

  // A8 Grinch: green furry pear-shaped figure with pointed face, hugging a tree.
  grinch: () =>
    wash(250, 155, 115, 90, jade, 0.16) +
    at(215, 160, 1.05,
      shape(pine, 'M-58 62Q-68 2-34-28Q0-48 34-28Q68 2 58 62Z') +
      shape(jade, 'M-32-44L-52-62L-24-58Q0-74 24-58L52-62L32-44L26-4Q0 22-26-4Z') +
      shape(gold, 'M-20-36Q-12-44-4-36Q-12-28-20-36Z M4-36Q12-44 20-36Q12-28 4-36Z') +
      circle(deep, -12, -36, 2.5) + circle(deep, 12, -36, 2.5) +
      line(deep, 3, 'M-16-8Q0 4 16-8') +
      line(ink, 3, 'M-34 62L-40 96M34 62L40 96')) +
    shape(jade, 'M355 48L312 130L398 130Z M355 78L302 178L408 178Z') +
    shape(ink, 'M350 178L360 178L360 210L350 210Z') +
    circle(scarlet, 355, 46, 7) +
    text(150, 270, 18, '扫兴怪人', pine),

  // A9 Angry German Kid: desk, glowing monitor and a raised fist smashing keys.
  keyboard: () =>
    wash(250, 150, 150, 90, scarlet, 0.14) +
    shape(paper, 'M300 55L450 55L450 165L300 165Z') +
    line(ink, 3, 'M300 55L450 55L450 165L300 165Z') +
    shape(cobalt, 'M310 65L440 65L440 155L310 155Z') +
    line(ink, 4, 'M375 165L375 195M345 195L405 195') +
    line(ink, 4, 'M30 205L470 205') +
    shape(ink, 'M120 190L310 184L325 205L110 205Z') +
    at(150, 130, 1,
      shape(deep, 'M-58 75Q-50 20-10 10L20 22Q40 55 30 75Z') +
      circle(skin, -6, -14, 26) +
      shape(deep, 'M-32-22Q-26-46 2-44Q26-42 22-18L10-26Q-10-30-32-22Z') +
      circle(deep, 8, -16, 3) +
      line(deep, 3, 'M4 2L18-2') +
      line(skin, 14, 'M20 30L68-16L95 12') +
      circle(skin, 95, 12, 11)) +
    line(scarlet, 5, 'M245 40L280 5M262 60L305 35M225 25L245-10') +
    text(175, 265, 18, '键盘暴走', pine),

  // A10 Pig God: blocky pixel pig head with a tilted golden crown.
  piggod: () =>
    wash(250, 155, 115, 90, gold, 0.2) +
    at(235, 165, 1.05,
      shape(paper, 'M-60-48H-44V-64H44V-48H60V-16H68V28H52V44H36V56H-36V44H-52V28H-68V-16H-60Z') +
      `<path stroke="${ink}" stroke-width="3" fill="none" d="M-60-48H-44V-64H44V-48H60V-16H68V28H52V44H36V56H-36V44H-52V28H-68V-16H-60Z"/>` +
      shape(paper, 'M-64-64H-44V-48H-64Z M44-64H64V-48H44Z') +
      `<rect x="-40" y="-30" width="14" height="14" fill="${deep}"/>` +
      `<rect x="26" y="-30" width="14" height="14" fill="${deep}"/>` +
      `<rect x="-30" y="0" width="60" height="34" rx="4" fill="${scarlet}" stroke="${ink}" stroke-width="3"/>` +
      `<rect x="-18" y="10" width="8" height="14" fill="${deep}"/>` +
      `<rect x="10" y="10" width="8" height="14" fill="${deep}"/>` +
      shape(gold, 'M-46-64V-88H-30V-76H-14V-92H2V-76H18V-88H34V-64Z') +
      `<path stroke="${ink}" stroke-width="3" fill="none" d="M-46-64V-88H-30V-76H-14V-92H2V-76H18V-88H34V-64Z"/>`) +
    circle(gold, 375, 105, 16) + text(366, 112, 16, '¥', ink) +
    text(175, 265, 18, '猪神', pine),

  // A11 Magic old man: long white beard, pointed hat, raised hands and sigil.
  wizard: () =>
    wash(250, 155, 115, 95, cobalt, 0.18) +
    at(230, 160, 1,
      shape(deep, 'M-48-26L0-124L48-26Z') +
      shape(paper, 'M-56-26L56-26L44-14L-44-14Z') +
      circle(skin, 0, 8, 26) +
      line(paper, 6, 'M-22-2L-6-2M6-2L22-2') +
      circle(deep, -12, 6, 3) + circle(deep, 12, 6, 3) +
      shape(paper, 'M-22 24Q0 34 22 24L26 62Q0 90-26 62Z') +
      shape(deep, 'M-42 62Q0 46 42 62L62 118L-62 118Z') +
      line(deep, 12, 'M-38 58L-66 12M38 58L66 12')) +
    line(ink, 5, 'M365 210L365 62') +
    circle(gold, 365, 52, 16) +
    `<circle cx="365" cy="52" r="34" fill="none" stroke="${cobalt}" stroke-width="2" stroke-dasharray="6 5"/>` +
    text(170, 268, 18, '禁忌巫术', pine),

  // B1 Skull memes: Skyrim skull raising a shield and screaming "Rahhhhh".
  skull: () =>
    wash(250, 150, 140, 95, scarlet, 0.14) +
    at(180, 145, 1.1,
      shape(paper, 'M-42-24Q-42-62 0-62Q42-62 42-24L36 4L22 8L18 28L-18 28L-22 8L-36 4Z') +
      `<path stroke="${ink}" stroke-width="3" fill="none" d="M-42-24Q-42-62 0-62Q42-62 42-24L36 4L22 8L18 28L-18 28L-22 8L-36 4Z"/>` +
      ellipse(deep, -16, -20, 11, 13) + ellipse(deep, 16, -20, 11, 13) +
      shape(deep, 'M-4-2L4-2L0 10Z') +
      line(deep, 3, 'M-18 14L-18 28M-6 14L-6 28M6 14L6 28M18 14L18 28') +
      ellipse(deep, 0, 40, 18, 14)) +
    `<ellipse cx="345" cy="150" rx="48" ry="62" fill="${cobalt}" stroke="${ink}" stroke-width="4"/>` +
    `<ellipse cx="345" cy="150" rx="28" ry="40" fill="none" stroke="${paper}" stroke-width="3"/>` +
    circle(gold, 345, 150, 9) +
    line(scarlet, 4, 'M410 85Q450 145 410 205M435 60Q485 145 435 230') +
    text(175, 265, 18, 'Rahhhhh', scarlet),

  // B2 Angry elephant: ears flared, trunk raised, tusks bared, charging.
  elephant: () =>
    wash(235, 165, 140, 90, ink, 0.12) +
    at(220, 160, 1.05,
      shape(pine, 'M-20-40Q-135-80-120 30Q-105 85-40 55Z') +
      shape(pine, 'M30-40Q135-80 125 30Q110 85 45 55Z') +
      ellipse(pine, -10, 24, 72, 54) +
      circle(pine, 40, -14, 44) +
      `<path stroke="${pine}" stroke-width="18" fill="none" d="M78-22Q124-52 120-110Q116-140 88-132"/>` +
      shape(deep, 'M28 14Q54 34 76 12') +
      shape(paper, 'M52 12L30 46L58 30Z M74 12L96 46L68 30Z') +
      circle(deep, 58, -28, 4.5) +
      line(ink, 3, 'M-60 72L-66 112M-10 76L-14 116M40 70L44 110')) +
    line(scarlet, 4, 'M350 45Q385 75 350 105M375 25Q420 75 375 125M400 8Q455 75 400 145') +
    text(165, 265, 18, '象吼爆发', pine),

  // B3 Blue Lobster: overhead close-up of a blue lobster with wide open claws.
  lobster: () =>
    wash(250, 150, 145, 100, cobalt, 0.2) +
    at(250, 150, 1,
      line(cobalt, 3, 'M-18-52Q-70-110-130-95M18-52Q70-110 130-95') +
      shape(cobalt, 'M-28-26Q-78-48-106-22L-132-44L-118-4L-140 20L-98 18Q-70 40-34 12Z') +
      shape(cobalt, 'M28-26Q78-48 106-22L132-44L118-4L140 20L98 18Q70 40 34 12Z') +
      ellipse(cobalt, 0, 4, 48, 62) +
      ellipse(cobalt, 0, 78, 36, 22) +
      ellipse(cobalt, 0, 104, 28, 16) +
      shape(cobalt, 'M-24 116L-44 140L0 128L44 140L24 116Z') +
      line(cobalt, 5, 'M-40 20L-82 36M-44 44L-84 66M-38 68L-72 94M40 20L82 36M44 44L84 66M38 68L72 94') +
      circle(deep, -16, -42, 5) + circle(deep, 16, -42, 5) +
      line(ink, 2, 'M0-34L0 48M-28 0L28 0M-26 30L26 30')) +
    text(65, 65, 28, '♪', scarlet) + text(395, 75, 26, '♫', scarlet) +
    text(170, 270, 18, '蓝龙虾跳脸', pine),

  // B4 Boring scare: a blank sheet splits to reveal a single staring eye.
  scare: () =>
    wash(250, 150, 110, 80, ink, 0.1) +
    shape(paper, 'M120 50L380 50L380 250L120 250Z') +
    line(ink, 3, 'M120 50L380 50L380 250L120 250Z') +
    line(ink, 3, 'M120 50L250 140L380 50 M120 250L250 140L380 250') +
    shape(scarlet, 'M250 140Q205 140 205 110Q250 82 295 110Q295 140 250 140Z') +
    circle(ink, 250, 112, 12) + circle(paper, 246, 108, 4) +
    text(390, 75, 34, '！', scarlet) +
    text(165, 278, 18, '突然跳吓', pine),

  // B5 Dong Zhuo three-panel: ancient robed figures and dialogue bubbles.
  dongzhuo0: () => dongPanel(0, ['你可有有何话说'], cobalt),
  dongzhuo1: () => dongPanel(1, ['再无话说', '请速动手'], cobalt),
  dongzhuo2: () => dongPanel(2, ['苦命鸳鸯'], scarlet),

  // C1 Red circle meme: group portrait with one conspicuously circled gap.
  redcircle: () =>
    wash(250, 150, 175, 95, cobalt, 0.1) +
    [80, 155, 300, 375, 440].map((x) =>
      at(x, 155, 0.85,
        circle(skin, 0, -18, 22) +
        shape(ink, 'M-26 12Q0 2 26 12L32 70L-32 70Z') +
        circle(deep, -7, -20, 2.5) + circle(deep, 7, -20, 2.5) +
        line(deep, 2, 'M-6-6Q0-2 6-6'))).join('') +
    `<circle cx="228" cy="150" r="46" fill="none" stroke="${scarlet}" stroke-width="6"/>` +
    line(scarlet, 3, 'M228 102L228 56') +
    text(195, 46, 18, '要素察觉', scarlet) +
    text(175, 268, 18, '红圈圈出', pine),

  // C2 Fan vs Enjoyer: calm Chad above, pointing Soyjak crowd below.
  versus: () =>
    wash(250, 150, 175, 95, ink, 0.08) +
    line(ink, 2, 'M40 150L460 150') +
    at(250, 88, 0.8,
      shape(ink, 'M-76 55Q-60 10-30 0L30 0Q60 10 76 55Z') +
      shape(skin, 'M-38-48Q-40-64 0-66Q40-64 38-48L40-6Q28 18 0 20Q-28 18-40-6Z') +
      shape(deep, 'M-40-52Q-34-72 0-74Q34-72 40-52L28-52Q0-62-28-52Z') +
      line(deep, 3, 'M-28-30L-8-28M8-28L28-30') +
      line(deep, 2, 'M-10 4L10 4')) +
    [110, 210, 310, 400].map((x) =>
      at(x, 215, 0.55,
        circle(skin, 0, 0, 30) +
        `<rect x="-26" y="-14" width="20" height="14" rx="3" fill="none" stroke="${deep}" stroke-width="3"/>` +
        `<rect x="6" y="-14" width="20" height="14" rx="3" fill="none" stroke="${deep}" stroke-width="3"/>` +
        ellipse(deep, 0, 16, 10, 8) +
        shape(pine, 'M-28 34Q0 26 28 34L32 62L-32 62Z'))).join('') +
    text(45, 140, 16, '真享受者', pine) +
    text(45, 268, 16, '普通粉丝', pine),

  // C3 Mewing: side profile, finger to lips, jawline traced in red.
  mewing: () =>
    wash(250, 150, 115, 95, gold, 0.16) +
    at(215, 145, 1.3,
      shape(skin, 'M-40-58Q-8-74 22-52L38-22L52-8L36-2L32 20L18 34L20 48Q-14 58-34 32Z') +
      shape(deep, 'M-42-56Q-10-82 26-58Q4-64-16-52Q-34-46-42-56Z') +
      line(deep, 3, 'M8-24L28-24') +
      circle(deep, 18, -20, 3.5) +
      line(ink, 3, 'M22 12L34 10') +
      line(scarlet, 5, 'M-34 32L20 48L32 20')) +
    line(ink, 6, 'M268 168L268 118') +
    circle(skin, 268, 112, 6) +
    line(scarlet, 3, 'M292 182Q325 196 350 225') +
    text(345, 100, 22, '嘘', pine) +
    text(165, 268, 18, '沉默下颌线', pine),

  // C4 Classic meme catalogue: scroll with miniature template thumbnails.
  archive: () =>
    wash(250, 150, 150, 90, pine, 0.12) +
    shape(paper, 'M90 55L410 55L410 235L90 235Z') +
    line(ink, 3, 'M90 55L410 55L410 235L90 235Z') +
    line(ink, 3, 'M75 55L75 235M425 55L425 235') +
    circle(ink, 150, 118, 20) + circle(paper, 150, 118, 12) + circle(ink, 150, 118, 5) +
    ellipse(deep, 230, 120, 18, 24) +
    line(deep, 6, 'M218 108L242 108') +
    `<circle cx="308" cy="118" r="20" fill="none" stroke="${scarlet}" stroke-width="4"/>` +
    shape(cobalt, 'M355 100L375 100L375 140L355 140Z') +
    text(140, 205, 18, 'meme 素材溯源', pine),
}

// Copy, trigger words and placement tier for all 20 curated meme templates.
export const memeCopy = {
  gigachad: { caption: '完美下颌', tier: 'limited', tags: ['完美下颌', '型男', '硬汉', '情绪稳定', '不破防', '完美男人'] },
  emotiguy: { caption: '无语黄豆', tier: 'primary', tags: ['无语', '离谱', '黄豆人', '暗中观察', '竖大拇指', '懂的都懂'] },
  soyjaks: { caption: '指指点点', tier: 'primary', tags: ['指指点点', '大惊小怪', '大呼小叫', '过度兴奋', '狂热'] },
  vince0: { caption: '逐级震惊', tier: 'primary', tags: ['逐级', '一步比一步', '越来越离谱', '层层递进', '一个比一个', '三连震惊'] },
  vince1: { caption: '逐级震惊', tier: 'primary', tags: ['逐级', '一步比一步', '越来越离谱', '层层递进', '一个比一个', '三连震惊'] },
  vince2: { caption: '逐级震惊', tier: 'primary', tags: ['逐级', '一步比一步', '越来越离谱', '层层递进', '一个比一个', '三连震惊'] },
  penguin: { caption: '摆烂企鹅', tier: 'primary', tags: ['恶俗企鹅', '摆烂企鹅', '上早八', '早八', '摆烂', '躺平', '不想干活', '高雅人士'] },
  monkey: { caption: '吗喽打工', tier: 'primary', tags: ['吗喽', '打工人', '加班', '内卷', '命苦', '猴子', '搬砖'] },
  polar: { caption: '未来之熊', tier: 'primary', tags: ['北极熊', '2026', '预言', '以后才懂', '现在还看不懂', '到时候'] },
  grinch: { caption: '扫兴怪人', tier: 'limited', tags: ['圣诞', '扫兴', '怪人', '格伦奇'] },
  keyboard: { caption: '键盘暴走', tier: 'archive', tags: ['砸键盘', '键盘', '暴躁', '我要玩游戏', '崩溃了'] },
  piggod: { caption: '猪神', tier: 'archive', tags: ['猪神', 'technoblade', '还我十万', '像素猪'] },
  wizard: { caption: '禁忌巫术', tier: 'limited', tags: ['魔法老头', '禁忌巫术', '巫术', '魔法', '神秘学'] },
  skull: { caption: '气到嚎叫', tier: 'limited', tags: ['骷髅', '气到嚎叫', '受不了', '嚎叫', '该死了', '崩溃'] },
  elephant: { caption: '象吼爆发', tier: 'primary', tags: ['愤怒的大象', '象吼', '大象', '暴怒', '一脚踩碎'] },
  lobster: { caption: '蓝龙虾跳脸', tier: 'primary', tags: ['蓝色龙虾', '龙虾', '跳脸', 'getting lobstered', '防不胜防'] },
  scare: { caption: '突然跳吓', tier: 'limited', tags: ['最无聊的吓人', '突然跳吓', '吓一跳', '反转惊吓'] },
  dongzhuo0: { caption: '苦命鸳鸯', tier: 'archive', tags: ['董卓', '苦命鸳鸯', '再无话说', '请速动手', '你可有有何话说'] },
  dongzhuo1: { caption: '苦命鸳鸯', tier: 'archive', tags: ['董卓', '苦命鸳鸯', '再无话说', '请速动手', '你可有有何话说'] },
  dongzhuo2: { caption: '苦命鸳鸯', tier: 'archive', tags: ['董卓', '苦命鸳鸯', '再无话说', '请速动手', '你可有有何话说'] },
  redcircle: { caption: '要素察觉', tier: 'primary', tags: ['红圈', '要素察觉', '圈出来', '重点是', '嫌疑人', '关键人物'] },
  versus: { caption: '粉丝与享受者', tier: 'primary', tags: ['粉丝与享受者', '普通粉丝', '真享受者', '享受者', '粉丝'] },
  mewing: { caption: '沉默下颌线', tier: 'primary', tags: ['mewing', '下颌线', '装深沉', '沉默不答', '嘘声', '闭嘴'] },
  archive: { caption: '素材溯源', tier: 'archive', tags: ['meme素材', '表情包出处', '梗图出处', '经典素材', '素材溯源'] },
}

export const memeArtworks = Object.entries(drawings).map(([id, draw]) => ({
  id,
  src: print(draw),
  caption: memeCopy[id].caption,
  tags: memeCopy[id].tags,
  tier: memeCopy[id].tier,
}))

// Three-frame local sequences reuse the existing frames renderer.
export const memeFrames = {
  vince: [
    ...memeArtworks.filter((a) => a.id === 'vince0').map((a) => a.src),
    ...memeArtworks.filter((a) => a.id === 'vince1').map((a) => a.src),
    ...memeArtworks.filter((a) => a.id === 'vince2').map((a) => a.src),
  ],
  dongzhuo: [
    ...memeArtworks.filter((a) => a.id === 'dongzhuo0').map((a) => a.src),
    ...memeArtworks.filter((a) => a.id === 'dongzhuo1').map((a) => a.src),
    ...memeArtworks.filter((a) => a.id === 'dongzhuo2').map((a) => a.src),
  ],
}

// Single-frame catalogue: one entry per curated meme (20 items), with
// sequences represented by their first frame and expanded by memeFrames.
export const memeCatalogue = [
  ...memeArtworks.filter((a) => !['vince1', 'vince2', 'dongzhuo1', 'dongzhuo2'].includes(a.id)),
]
