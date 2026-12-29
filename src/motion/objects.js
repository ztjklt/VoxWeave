// Generic object families, drawn in a local 80 × 74 box. Unrecognised goods
// keep a plain label tag, so the drawing never guesses their appearance.
export function objectShape(label = '') {
  // A shared last character is weak evidence for a physical product.
  // Abstract terms, food names and documents retain a neutral price tag.
  if (/(?:奖杯|世界杯|锦标杯|联赛杯|面包|汉堡包|包子|礼包|红包|软件包|工具包|套餐包|安装包|数据包|压缩包|表情包|框架|架构|骨架|打架|铺垫|垫付|合同书|证书|申请书|通知书|说明书|保证书|文书|信箱|邮箱|音箱|冰箱|烤箱|机箱)$/u.test(label))
    return 'tag'
  if (/(?:杯|杯子|马克杯|碗|罐)$/u.test(label)) return 'cup'
  if (/(?:水壶|瓶|瓶子|暖壶|饮料)$/u.test(label)) return 'bottle'
  if (/(?:包|袋|袋子|篮|篮子)$/u.test(label)) return 'bag'
  if (/(?:架|架子|货柜|展柜|书柜|置物柜|层板)$/u.test(label)) return 'shelf'
  if (/(?:垫|垫子|地毯|织物|布料|方巾|桌布)$/u.test(label)) return 'mat'
  if (/(?:书|书本|本子|笔记本|杂志|教材|词典|字典|册子|画册)$/u.test(label)) return 'book'
  if (/(?:纸盒|箱|盒子|盒|纸箱|包裹|快递)$/u.test(label)) return 'box'
  return 'tag'
}

export function drawObject(g, label, x, y, size, tint, amount = 1, far = false) {
  if (!label || !amount) return
  const kind = objectShape(label)
  const ink = '#173d37', paper = '#fbf6df'
  const pale = tint + '33'
  g.save()
  g.translate(x, y + (1 - amount) * 5)
  g.scale(size / 80, size / 80)
  g.lineJoin = g.lineCap = 'round'
  g.globalAlpha *= amount
  // All outlines and folds share contact points. Animate only the new item.
  if (amount < 1) {
    g.beginPath()
    g.rect(-42, -40, 84 * amount, 80)
    g.clip()
  }
  function path(color, fill, points, width = 2.2) {
    g.lineWidth = width
    g.beginPath()
    g.moveTo(...points[0])
    for (const p of points.slice(1)) {
      if (p.length === 2) g.lineTo(...p)
      else if (p.length === 4) g.quadraticCurveTo(...p)
      else g.bezierCurveTo(...p)
    }
    if (fill) {
      g.closePath()
      g.fillStyle = fill
      g.fill()
    }
    if (color) {
      g.strokeStyle = color
      g.stroke()
    }
  }
  function oval(cx, cy, a, b, fill, line) {
    g.beginPath()
    g.ellipse(cx, cy, a, b, 0, 0, 2 * Math.PI)
    g.fillStyle = fill
    g.fill()
    if (line) { g.lineWidth = 2; g.strokeStyle = line; g.stroke() }
  }
  if (!far) oval(1, 27, 30, 4, '#2435261c')
  if (kind === 'cup') {
    path(ink, null, [[13,-14],[36,-20,38,14,13,12]], 6)
    path(paper, null, [[13,-14],[36,-20,38,14,13,12]], 2.2)
    path(ink, paper, [[-26,-20],[-22,18],[-21,28,14,29,15,18],[19,-20]])
    path(null, tint, [[-24,1],[0,9,17,2],[15,18],[12,27,-20,26,-22,18]])
    oval(-3.5,-20,22.5,6.5, paper, ink)
    if (!far) oval(-3,-19,16,2.8, pale)
  } else if (kind === 'bottle') {
    path(ink,paper,[[-9,-26],[-9,-17],[-18,-12,-17,-4],[-17,20],[-17,30,17,30,17,20],[17,-4],[17,-12,9,-17],[9,-26]])
    path(ink,tint,[[-10,-30],[10,-30],[10,-25],[-10,-25]])
    path(ink,pale,[[-17,-4],[17,-4],[17,16],[-17,16]])
    if (!far) path(ink,null,[[-10,-12],[-10,10]],1.2)
  } else if (kind === 'bag') {
    path(ink, paper,[[-23,-15],[21,-18],[29,23],[23,27],[-28,24]])
    path(ink,tint,[[21,-18],[29,23],[23,27],[14,-14]])
    path(ink,null,[[-13,-8],[-14,-39,9,-39,10,-8]],3.2)
    if (!far) {
      path(tint,null,[[-22,18],[-13,1],[3,15],[12,8],[18,19]],2.7)
      oval(4,1,4,4,tint)
    }
  } else if (kind === 'shelf') {
    for (const dx of [-27,17])
      path(ink,pale,[[dx,-19],[dx+10,-27],[dx+10,17],[dx,26]])
    for (const top of [-18,1,22]) {
      path(ink,paper,[[-27,top],[17,top],[28,top-8],[-16,top-8]])
      path(ink,tint,[[-27,top],[17,top],[17,top+3],[-27,top+3]],1.3)
      if (!far) path(tint,null,[[-13,top-6],[7,top-6]],1.2)
    }
  } else if (kind === 'mat') {
    path(ink,tint,[[-34,2],[-8,-20],[32,-6],[32,0],[10,22],[-34,6]])
    path(ink,paper,[[-34,2],[-8,-22],[32,-6],[10,17]])
    path(tint,pale,[[-27,1],[-7,-17],[26,-5],[8,12]],1.5)
    if (!far) {
      path(ink,null,[[-7,-12],[-15,-4]],1.2)
      path(ink,null,[[-3,-11],[-8,-6]],1.2)
    }
  } else if (kind === 'book') {
    path(ink,paper,[[-26,-16],[19,-25],[25,14],[-20,26],[-26,20]])
    path(ink,tint,[[-26,-19],[16,-28],[24,9],[-20,20]])
    if (!far) {
      path(paper,null,[[-19,-15],[-14,12]],1.5)
      path(paper,null,[[-10,-12],[9,-16]],3)
    }
  } else if (kind === 'box') {
    path(ink,paper,[[-27,-14],[2,-26],[28,-11],[28,15],[-2,27],[-27,14]])
    path(ink,pale,[[-27,-14],[-2,0],[-2,27],[-27,14]])
    path(ink,null,[[-2,0],[28,-11]])
    path(ink,tint,[[-16,-18],[-8,-21],[18,-8],[18,3],[11,6],[11,-5]],1.4)
  } else {
    path(ink,paper,[[-29,-5],[-13,-22],[25,-22],[25,15],[-13,15]])
    oval(-14,-4,4,4,tint,ink)
    path(ink,null,[[-18,-4],[-37,-12,-35,7,-20,-2]],1.6)
    if (!far) path(tint,null,[[-3,-5],[13,-5]],2)
  }
  g.restore()
}
