// Inflect only registered verb/object combinations. The classifier must
// fit the noun. Match in place so the saved word includes all the speech
// between verb and object, even with 把 or a second, fronted object.
const units = {
  张:'桌子 桌面 地图 纸 白纸 废纸 草稿纸 纸张 标签 便签 便签纸 便利贴 传单 图纸 设计图',
  个:'纸箱 箱子 纸团 苹果 沙堡 电话 瓶子 玻璃瓶 水瓶 罐子 书架 书柜 抢答器',
  盆:'花 花儿 花草', 根:'蜡烛 生日蜡烛 水管', 扇:'窗户 窗', 面:'旗子 小旗 墙 墙壁',
  颗:'螺丝 螺钉 苹果', 枚:'螺丝 螺钉', 份:'讲义 纸质资料', 座:'沙堡',
  本:'书', 盘:'菜 蔬菜', 道:'菜', 只:'小狗 狗', 件:'衬衫 衣服 礼物', 双:'鞋', 通:'电话',
}
const classifiers = new Map()
for (const [unit,nouns] of Object.entries(units)) for (const noun of nouns.split(' '))
  classifiers.set(noun,(classifiers.get(noun) || '')+unit)
const objects = [...classifiers.keys()].sort((a,b)=>b.length-a.length)
const verbs = /擦(?:拭|干净)?|清理|洗|修|补|包装|包|贴上?|封[好上]?|浇|刷|摘|炒|开|打开?|接听?|拧[紧好]?|吹[灭熄]?|举起|[摊铺展推拉合]开|整理好?|收拾|粉刷|翻炒|采摘?|分发|发放?|按[响下]?|堆起?|摞|码好?|搭|遛|合上|揉成|挥动?|放[回到上]|装进|搬到|熨烫?/u
const token = new RegExp(objects.join('|')+'|'+verbs.source,'gu')
function slot(part) {
  const measure=classifiers.get(part)
  if (measure) {
    // A single flame, flag, leash or spread map would contradict a
    // simultaneous plural. A repeatable close-up may show one step.
    const single=/^(?:生日蜡烛|蜡烛|小旗|旗子|小狗|狗|地图|沙堡)$/u.test(part)
    const count=single ? '[这那]?一?' : '[这那]?[一两三四五六七八九几]?'
    return '(?:'+count+'['+measure+'])?'+part
  }
  if (/^[擦洗]$/u.test(part)) return part+'(?:了'+part+'|了[一两]遍|了|过|着)?'
  if (/^(?:[修补熨封]|整理|收拾|包装?|熨烫|粉刷|翻炒|采摘?)$/u.test(part)) return part+'(?:好了?|完了?|了|过|着)?'
  if (part==='遛') return '遛(?:了会儿?|了|过|着)?'
  if (part==='贴') return '贴(?:上了?|好了?|了|过|着)?'
  return part+'(?:了|过|着)?'
}

// Build once from the live catalog. Search, topic recognition and the
// catalog itself never acquire generated alternatives. A bare noun, an
// existing literal form or a tie between different drawings cannot win.
export function predicateLookup(catalog, packs) {
  const endings = new Map()
  function register(id,pattern,end) {
    if (!endings.has(end)) endings.set(end,[])
    endings.get(end).push({id,pattern:new RegExp(pattern+'$','u')})
  }
  for (const [id] of packs) for (const entry of catalog.spokenFor(id)) {
    const base=entry.replace(/([成进到回])了/u,'$1')
    if (base.length<2 || !/^\p{Script=Han}+$/u.test(base) || /[了过着]/u.test(base) ||
        !verbs.test(base) || !objects.some(noun=>base.includes(noun))) continue
    register(id,base.replace(token,slot),base.at(-1))
    // A completed 把 construction can also state how many passes were
    // made. Invert only a transitive that owns the same concrete object.
    const action=/^(擦|刷|洗|浇|整理|收拾|熨|修|封)(.+)$/u.exec(base)
    if (action && classifiers.has(action[2])) {
      const phrase='[把将]'+slot(action[2])+action[1]
      register(id,phrase+'了[一两]遍','遍')
      register(id,phrase+'好','好')
      register(id,phrase+'完','完')
    }
  }
  return label => {
    const text=label.replace(/(?:了|啦|呀|啊)?[。！.!]?$/u,'')
    const rows=endings.get(text.at(-1))
    if (!rows || /同时|一口气|总共|合计|一共|总计/u.test(text) &&
        /[两三四五六七八九几][张个盆根扇面颗枚份座本盘道只件双通]/u.test(text)) return
    let best, tie=false
    for (const {id,pattern} of rows) {
      const word=pattern.exec(text)?.[0]
      if (!word || catalog.spokenFor(id).includes(word)) continue
      if (!best || word.length>best.word.length) {
        best={id,word}
        tie=false
      } else if (word.length===best.word.length && id!==best.id) tie=true
    }
    if (!tie) return best
  }
}
