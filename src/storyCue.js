import { differentRoute, followsRailPlan, initialStory, storyAccent } from './fieldStory.js'
import { interruptsPreview } from './sceneEvidence.js'

const grove = initialStory('grove')
const town = initialStory('town')
const route = /地铁|铁路|轨道|走线|线路|路线|号线/u
const historical = /历史(?:文化)?(?:街区|城区|区域|保护区)|历史文化区|老街|旧街/u
const forest = /(?:许多|很多|大量|大片|成片|一片|一批|一群)(?:的)?(?:老|古|大)树|古树群|树林|森林/u
const recap =
  /^(?:回到(?:今天的|开头的|最初的|我们今天的)?(?:题目|主题|问题)|最后总结|总结一下|综上所述|归根结底)/u
export const startsRecap = (text) => recap.test(text)

// A microphone cut may divide the closing thought over several finals.
// Keep only its scope. A correction, a new subject, a gap or a rewrite
// removes it, and none of the spoken text becomes a title.
export function recapScope(before, event, now) {
  if (event.clear || !event.text || event.expires <= now ||
      /说错|更正|撤回|改口|取消|不对|换个话题|接下来|下一个话题|另一个(?:话题|案例|项目)/u.test(event.text)) return
  const same = before?.serial === event.serial
  const fresh = !event.clipped && startsRecap(event.text)
  if (!fresh) {
    if (!before || before.until <= now) return
    if (event.clipped) {
      if (!same || !event.continued) return
    } else if (!(((same && before.linked) || (before.final && before.serial + 1 === event.serial)) &&
        /^(?:因为|其实|而且|所以|只有|通过|可是|但是|谢谢)/u.test(event.text))) return
  }
  return {
    serial: event.serial,
    final: !!event.final,
    linked: !fresh,
    until: event.expires + 4600,
    heading: fresh ? /^回到(?:今天的|开头的|最初的|我们今天的)?(?:题目|主题|问题)/u.test(event.text) : before.heading,
  }
}

export function publicRecap(event, scope, title, activeId) {
  if (!scope?.heading || scope.serial !== event.serial || !activeId ||
      typeof title !== 'string' || !title.trim() || title.length > 28 ||
      /^(?:现场记录|新建画布|未命名|无限画布)$|[<>\r\n]|https?:/iu.test(title)) return
  return { kind: 'recap', id: activeId }
}

// Only a short, dated heading can temporarily supersede a dated policy.
// Never copy the speaker's unfinished description of what was decided.
const publicOffice = /^(国务院|(?:国家|省|市|区|县)(?:人民政府|政府|海洋局|规划局|自然资源局|生态环境局|发展改革委|教育局|交通局|林业局))(?=$|已经?|出|发|就|将|会|推|加|规|管|监)/u
function nextPolicy(point, text) {
  if (point.kind !== 'note' || !/(?:发文加强|规管|管控|监管)/u.test(point.label) ||
      /更正|口误|可能|或者|疑问|假如|如果|也许|拟|撤销|取消|大概|[“”「」《》]/u.test(text)) return
  const heading = (s) => {
    const match = /^(?:而且)?(?:到了?|在)?((?:19|20)\d{2}年)(?:的时候|时)?(.+)$/u.exec(
      s.replace(/[，,\s]/gu, '').replace(/[。！!]$/u, ''))
    const office = match && publicOffice.exec(match[2])?.[1]
    return office && { year: match[1], office }
  }
  const prior = heading(point.label), next = heading(text)
  if (prior && next && prior.year !== next.year && (text.match(/\d{4}年/gu) || []).length === 1)
    return { kind: 'policy', id: point.id, prior, next }
}

// A return to a named place is navigation. Its label must already be
// visible in a public town note. No former decision or route is replayed.
function locateTown(label, place) {
  if (!label || /^(?:我们|线路|地铁|铁路|建筑|之前|地方|问题|街区|这个|刚才|今天)$/u.test(place)) return
  const at = label.indexOf(place)
  if (at < 0 || (at && !/(?:经过|穿过|穿越|途经|回到|地处|像|在|从|是|到|[，,。])$/u.test(label.slice(0, at)))) return
  const end = at + place.length
  if (/^(?:$|是|这|的|老街|历史|街区|[，,。])/u.test(label.slice(end))) return label.slice(at, end)
}
function publicPlace(world, cue) {
  return !!cue?.revisit &&
    world.stories?.get(cue.id)?.subject === 'town' &&
    !!locateTown(world.byId.get(cue.id)?.label, cue.revisit)
}
export function publicTown(world, cue) {
  return cue?.from === world.activeId && publicPlace(world, cue)
}

// The next text may be the new transport plan for the district being
// revisited. Only bridge to that published plan while BOTH sources exist.
export function townToPlan(world, cue, point) {
  return cue?.kind === 'town' && cue.from !== world.activeId && world.byId.has(cue.from) &&
    point?.kind === 'note' && /^(?:它(?:那个|这个)|那个|这个|该|本)?(?:地铁站|公交站|车站|枢纽|道路|桥梁|街区)的(?:规划|设计方案|建设方案|改造方案|方案)(?:$|将|会)/u.test(point.label) &&
    /征求(?:公众|居民|市民)意见/u.test(point.label) && publicPlace(world, cue)
}
function revisitTown(event, world, current) {
  const line = event.text.replace(/\s+/gu, '')
  if (event.clipped || /撤销|收回|作废|改口|口误|说错|撤回|更正|不对|另一个|另外一个|换个|其他地方|湿地|河涌|红树|[？?“”「」]/u.test(line)) return
  const move = /^(?:OK|好|好吧|那么|现在)?[，,]?(?:我们)?(?:很?高兴)?(?:再)?回到([\p{Script=Han}]{2,8}?)这(?:个|一)(?:个案|案|案例|话题|问题|地方|项目|例子|岸)[。！!]?$/iu.exec(line) ||
    /^(?:OK|好)[，,]?(?:我们)?很?高兴回到([\p{Script=Han}]{2,8})之间[。！!]?$/iu.exec(line)
  if (move && event.final && !interruptsPreview(line)) {
    if (/岸[。！!]?$/u.test(line) && !line.includes('高兴回到')) return
    for (const n of world.nodes) {
      if (n.kind !== 'note' || world.stories?.get(n.id)?.subject !== 'town') continue
      const revisit = locateTown(n.label, move[1])
      if (revisit) return { kind: 'town', id: n.id, from: world.activeId, revisit }
    }
  }
  if (!publicTown(world, current)) return
  // Keep only the public place while a draft is spelling out this
  // particular qualification. A final must independently prove retention.
  const venues = /图书馆.{0,9}纪念馆|纪念馆.{0,9}图书馆/u.test(line)
  const scope = venues ? line.replace(/(保留(?:下来)?[，,]?)暂不(?:拆迁?|$)/u, '$1') : line
  if (interruptsPreview(scope)) return
  if (line.startsWith(current.revisit) || line.startsWith('其实' + current.revisit))
    return current
  if (venues)
    return { kind: 'town', id: current.id, from: current.from, revisit: current.revisit, venues: true }
}

// Hints that can bridge a change of subject. Carry only a fixed category
// or a bounded heading. No speech, claim or inferred quantity enters the map.
export function storyCue(event, world, reviewing, current) {
  const text = event.text
  const point = world.byId.get(world.activeId)
  if (!point || !text || point.opening || point.sceneLabel === '结论') return
  const townVisit = revisitTown(event, world, current)
  if (event.final && !event.clipped && text.includes('暂不拆迁') &&
      storyAccent(text, town)?.items?.some(item => item.key === 'town-hold'))
    return { kind: 'town', ...(townVisit?.venues ? townVisit : {}), protection: 'keep' }
  if (townVisit) return townVisit
  if (reviewing) {
    const tail = text.split(/[。！!?？]/u).filter(Boolean)
    const clause = /^(?:谢|谢谢(?:大家|各位)?)$/u.test(tail.at(-1)) ? tail.at(-2) : tail.at(-1)
    if (clause && !interruptsPreview(clause) && !/[?？“”]/u.test(text)) {
      const topics = world.nodes.filter(
        (n) => n.kind === 'core' && n.collection && n.label?.length >= 2 && n.label.length <= 12,
      )
      for (const { label, id } of topics) {
        const start = clause.replace(/^(?:而且|所以|因此|最后)[，,]?/u, '')
        if (
          (start.startsWith('通过' + label) || start.startsWith('只有' + label)) &&
          /^(?:[，,](?:其实)?|其实)(?:我们|大家)?(?:才|就|能|可以)/u.test(start.slice(2 + label.length))
        )
          return { kind: 'topic', id }
      }
    }
  }
  if (
    event.clipped ||
    interruptsPreview(text) ||
    /[“”「」]|传闻|尚待|暂缓|存疑|取消|避免|否认|禁止/u.test(text)
  )
    return
  const policy = nextPolicy(point, text)
  if (policy) return policy
  if (
    forest.test(text) &&
    /(?:可能|恐怕|或将|面临|担心).{0,8}砍(?!价|预算|经费|开支)/u.test(text) &&
    storyAccent(text, grove, !event.final)?.kind === 'risk'
  )
    return { kind: 'grove' }
  if (
    (route.test(text) || followsRailPlan(text, point.label)) &&
    /(?:将|会|计划|拟|准备)(?:要|从)?(?:穿过|穿越|经过|下穿|途经)/u.test(text) &&
    historical.test(text) &&
    !differentRoute.test(text)
  )
    return { kind: 'town' }
}
