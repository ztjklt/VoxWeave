import { createCanvas } from '@napi-rs/canvas'
import { strToU8, zipSync } from 'fflate'

// Original fictional pilot material. Never loaded by the product or counted
// as a participant response, an unseen talk, or an independently graded item.
export function starterPack() {
  const canvas = createCanvas(1200, 670),
    g = canvas.getContext('2d')
  const ink = '#154f44',
    lime = '#e5eddc',
    rust = '#a54526'
  const text = (s, x, y, size, color = ink) => {
    g.fillStyle = color
    g.font = '600 ' + size + 'px "PingFang SC",sans-serif'
    g.fillText(s, x, y)
  }
  const dot = (x, y, r, color) => {
    g.fillStyle = color
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fill()
  }
  g.fillStyle = '#fffcf1'
  g.fillRect(0, 0, 1200, 670)
  text('云栖步道导览图', 70, 96, 48)
  text('河湾公园  /  演练资料', 846, 91, 24)
  for (const [x, y, r] of [
    [170, 292, 116],
    [593, 347, 155],
    [1029, 262, 144],
  ])
    dot(x, y, r, lime)
  g.beginPath()
  g.lineWidth = 20
  g.strokeStyle = '#89bcb9'
  g.lineCap = 'round'
  g.moveTo(-18, 528)
  g.bezierCurveTo(283, 552, 650, 692, 1203, 475)
  g.stroke()
  g.beginPath()
  g.strokeStyle = ink
  g.lineWidth = 8
  g.moveTo(165, 300)
  g.bezierCurveTo(370, 163, 425, 446, 601, 349)
  g.bezierCurveTo(813, 199, 849, 401, 1034, 262)
  g.stroke()
  for (const [x, y, s] of [
    [165, 300, '西门'],
    [601, 349, '风铃亭'],
    [1034, 262, '观鸟台'],
  ]) {
    dot(x, y, 24, ink)
    dot(x, y, 13, '#fffdf5')
    text(s, x - s.length * 19, y + 89, 38)
  }
  text('起点', 128, 239, 29, rust)
  text('终点', 1002, 201, 29, rust)
  text('虚构示意，仅供操作练习', 70, 635, 23, '#52716c')
  const note =
    '# 云栖步道\n今天介绍云栖步道。请看云栖步道导览图。沿西门进入，经过风铃亭，到达观鸟台。\n\n![云栖步道导览图](path.png)\n'
  return zipSync({ '步道介绍.md': strToU8(note), 'path.png': canvas.toBuffer('image/png') })
}
