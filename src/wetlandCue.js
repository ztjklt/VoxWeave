import { initialStory, previewWetland, sameShore, storyAccent, wetlandLabel } from './fieldStory.js'
import { interruptsPreview, plantingLead, sceneLead, withSceneLead } from './sceneEvidence.js'

// A detached recording may start in the middle of a case, before any
// public point exists. Require direct evidence before resolving "that site".
const place = /湿地|滩涂|潮滩|红树|原生态的?河[涌冲]|[一二两三四五六七八九十百\d]+条河[涌冲]/u
const change =
  /(?:另一个|下一[个处]|其[他它]|另一[块片处])(?:例子|项目|湿地|地方|地区|城市|话题)|回到.{0,8}(?:街|路|口|区|话题)|换个|接下来.{0,5}讲/u
const unrelated = /公路|停车场|楼房|工地|旧城|厂房|商场|仓库|房屋|建筑|小区|操场|球场|果园|农田/u
const permit =
  /(?:没(?:有)?|未)(?:做|开展|通过|办理|拿到|取得)(?:那个|过)?(环(?:境|评)?(?:影响)?(?:评估)?|手续|备案|审批|许可|批[文复]?)?[，,。]?$/u
// A draft following “环境影响” may still be spelling out the kind of review.
// Keep this allowance short and never apply it to a final or a correction.
const reviewTail = /(?<=环境影响)(?!.*(?:砍|填|毁|坏|推|损|撤|错|不|否|假|谣))[\p{Script=Han}]{1,3}[，,。]?$/u
const survivingCount = /(?:还有|尚有|剩下?)[一二两三四五六七八九十百\d]+条(?:原生态的?)?河[涌冲][，,。]?$/u
const incompleteFill = /^(?:有)?[一二两三四五六七八九十百\d]+条(?:原生态的?)?河[涌冲]基本的填埋[，,。]?$/u
const echo = /([一二两三四五六七八九十百\d]+条(?:原生态的?)?河[涌冲])还活着(?:然后)?(?:沿岸|两岸|岸边)有\1[，,。]?$/u
const notes = (old, next) => {
  const items = new Map()
  for (const item of [...old, ...next]) {
    if (!item.key.startsWith('topic-') && item.key !== 'trace-water')
      items.set(item.key, {
        ...item,
        label: wetlandLabel(item.label),
      })
  }
  return [...items.values()].slice(-3)
}

// Keep only diagram states, fixed labels and quantities. Never retain
// transcript text, change the map or send another event to the audience.
export function wetlandCue() {
  let current = null,
    confirmed = null,
    prefix,
    lead,
    serial
  function clear() {
    prefix = lead = serial = undefined
    current = confirmed = null
    return null
  }
  function revalidate(backdrop) {
    if (current?.origin && current.origin !== backdrop?.key) clear()
    return current
  }
  function update(e, published, now = Date.now(), backdrop) {
    revalidate(backdrop)
    if (current && now >= current.until) clear()
    if (e.clear) return clear()
    if (e.hold && current && serial === e.serial) {
      current.until = Math.max(current.until, e.expires)
      return current
    }
    if (!e.text) return current
    if (e.expires <= now || e.clipped || change.test(e.text)) return clear()
    if (serial !== e.serial) {
      prefix = lead?.until > now ? lead.value : ''
      lead = undefined
      serial = e.serial
    }
    if (e.final) lead = { value: sceneLead(e.text), until: e.expires + 4000 }
    // A missing assessment or permit does not retract the previous loss.
    // A negated action, a correction or a question must still clear it.
    const paperwork = permit.exec(e.final ? e.text : e.text.replace(reviewTail, ''))
    if (
      current?.phase === 'damage' &&
      current === confirmed &&
      current.serial !== e.serial &&
      !prefix &&
      paperwork &&
      (!e.final || paperwork[1]) &&
      !interruptsPreview(e.text.slice(0, paperwork.index))
    )
      return current
    // "不同的" in the next report does not negate the preceding final.
    // Other negations and explicit corrections must still clear immediately.
    if (current === confirmed && current?.phase === 'survivor' && current.serial !== e.serial &&
        !prefix && !e.final && !place.test(e.text) && /(?:研究报告|规划).+不同的[。,.，]?$/u.test(e.text) &&
        !interruptsPreview(e.text.replace(/不同的[。,.，]?$/u, ''))) return current
    if (interruptsPreview(e.text) || prefix === '据说。') {
      current = confirmed = null
      return null
    }
    // Once a public drawing is on screen it has its own preview channel.
    if (!current && published?.subject === 'wetland') return null
    const direct = place.test(e.text)
    if (!direct && (!confirmed || unrelated.test(e.text))) {
      if (current?.serial === e.serial || unrelated.test(e.text)) return clear()
      return current
    }
    const before = confirmed?.paint || initialStory('wetland')
    // A pause can split the inventory immediately after the water count.
    // Carry only the time reference to an adjacent, quantified tree noun.
    const continuedSurvey =
      confirmed?.phase === 'survey' &&
      confirmed.serial + 1 === e.serial &&
      confirmed.accent.items.at(-1)?.key === 'survey-water' &&
      /^(?:还有|有|以及|和|两岸有|岸边有)?(?:大概|大约|约)?[一二两三四五六七八九十百千万\d]+多?亩的?红树/u.test(
        e.text,
      )
    const line = withSceneLead(prefix || (continuedSurvey ? '当时有' : ''), e.text)
    // A draft can repeat the very same measured noun before recognising
    // the acreage. Do not create a second fact or erase the first one.
    const spoken = !e.final && current?.phase === 'survivor' && current.serial === e.serial
      ? line.replace(echo, '$1还活着') : line
    let mark = storyAccent(spoken, before, !e.final)
    // A partial “基本给填” may become “基本的填埋” for a single packet.
    // Keep only the existing neutral trace. Never fill on that reading,
    // carry it over a correction or extend it into a new utterance.
    if (!mark && !e.final && current?.serial === e.serial &&
        current.accent.action === 'trace' && incompleteFill.test(spoken)) return current
    // Wait for "还活着" on a return visit. A still-unfinished count is
    // neither proof of survival nor a reason to recreate the initial forest.
    if (backdrop && mark?.kind === 'survey' && survivingCount.test(line) &&
        !/当时|曾经|原来|最初|从前|原先|以前|原本/u.test(line)) return current
    // An incomplete promise has not yet identified the original site.
    // Do not briefly redraw an intact forest while waiting for “原地保留”.
    if (mark?.kind === 'agenda' && backdrop) return current
    // A new commitment can arrive before the object and its area. Only
    // display the action until the complete noun phrase confirms the count.
    if (
      !e.final &&
      mark?.action === 'keep' &&
      /红树/u.test(e.text) &&
      /(?:承诺|答应).{0,16}(?:以后|之后|将|会)(?:就会?)?补种[\d一二两三四五六七八九十百千万]*亩?(?:的?红)?[，,。]?$/u.test(
        e.text,
      ) &&
      !/疑|可能|也许|取消|反悔|避免|禁止|待核|能否|传闻|[?？]/u.test(e.text)
    )
      mark = {
        ...mark,
        kind: 'plant',
        action: 'plant',
        impact: 'trees',
        items: [...mark.items, { key: 'plant-trees', label: plantingLead(line) }],
      }
    if (
      !mark?.items?.length ||
      !['survey', 'survivor', 'agenda', 'trace', 'damaged', 'plan', 'plant'].includes(mark.kind)
    ) {
      if (current?.serial === e.serial) current = confirmed
      return current
    }
    const phase = ['survey', 'survivor'].includes(mark.kind)
      ? mark.kind
      : ['plan', 'agenda', 'plant'].includes(mark.kind)
        ? 'plan'
        : 'damage'
    const carry = confirmed?.phase === phase ? confirmed.accent.items : []
    const merged =
      mark.kind === 'agenda'
        ? mark.items.map((item) => ({
            ...item,
            label: wetlandLabel(item.label),
          }))
        : notes(carry, mark.items)
    const accent = { ...mark, final: !!e.final, items: merged.length ? merged : mark.items }
    const origin =
      confirmed?.origin ||
      (['survivor', 'plan'].includes(phase) && sameShore(line, mark.steps, backdrop) && backdrop.key)
    if (phase === 'survivor' && !origin && confirmed?.phase !== 'damage') return current
    const paint = previewWetland(origin ? { ...before, ...backdrop.terrain } : before, accent)
    // With local speaker identification a long final can take several
    // seconds. A repeated inventory is a safe backdrop while it arrives,
    // but only a final can establish the referent for a later action.
    const repeatedSurvey =
      phase === 'survey' &&
      current?.phase === phase &&
      current.serial === serial &&
      current.accent.items.some((old) =>
        accent.items.some((item) => item.key === old.key && item.label === old.label),
      )
    const grace = e.final
      ? phase === 'damage'
        ? 12500
        : phase === 'survey'
          ? 9500
          : 5500
      : repeatedSurvey
        ? 6000
        : 800
    // A brief pause or an interjected date is common between a survey and
    // the first action. A rewrite in the same turn replaces the draft.
    current = {
      ...(origin && { origin }),
      phase,
      serial,
      accent,
      paint,
      until: e.expires + grace,
    }
    if (e.final) confirmed = current
    return current
  }
  return { update, clear, revalidate }
}

export function wetlandCaughtUp(frame, story) {
  if (!frame?.accent.final || story?.subject !== 'wetland') return false
  if (frame.phase === 'damage')
    return ['site', 'water', 'trees'].every((part) => frame.paint[part] === story[part])
  if (frame.origin && ['site', 'water', 'trees'].some((part) => frame.paint[part] !== story[part]))
    return false
  if (frame.phase === 'survivor') return story.signal === 'survivor' && frame.paint.impact === story.impact
  return (
    frame.phase === 'plan' &&
    // Keeping the waterway can be the first clause of a multi-part
    // promise. Do not release the card before the next noun arrives.
    frame.accent.action === 'plant' &&
    story.signal === 'plan' &&
    story.plan === frame.paint.plan &&
    story.impact === frame.paint.impact
  )
}
