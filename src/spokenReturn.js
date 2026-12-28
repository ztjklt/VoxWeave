import { headingTerms } from './engine/publicTerms.js'
import { hiddenSpeech } from './speechRelations.js'

// A mention in a list or a comparison is not an instruction to travel.
// Accept a named destination at the start of an explicit spoken transition.
const transition =
  /^(?:(?:好的?|那|那么|接下来|然后|下面|现在|我们|大家|让我们)[，,]?){0,3}(再说说|说回|再?回到|回顾一下|回过?头看|再谈谈|再聊聊|接着说|继续说|先看|再看|再来看看)(?:刚才的|之前的|前面的|刚才提到的|前面提到的)?([\p{Script=Han}A-Za-z0-9]{2,16})(?=$|[，。！；,.!;])/u

export function spokenDestination(world, text) {
  const compact = text.replace(/\s+/gu, '')
  const match = transition.exec(compact)
  if (!match || hiddenSpeech(text) || /[?？]|撤回|说错|更正|不是|不对|改口|假设|如果/u.test(text)) return null
  const [, verb, term] = match
  const mixed = /[A-Za-z0-9]/u.test(term)
  // Product/version names often arrive one token at a time. Wait for a
  // boundary and require the exact, unique published name before moving.
  if (
    mixed &&
    (!/[A-Za-z]/u.test(term) ||
      /^(?:先看|再看|再来看看)$/u.test(verb) ||
      match[0].length === compact.length ||
      /^\.[A-Za-z0-9]/u.test(compact.slice(match[0].length)))
  )
    return null
  if (/^(?:今天|这里|那里|原来|之前|现在|刚才|正题|主题|问题|现场|这个|那个)$/u.test(term)) return null
  let target
  for (const node of world.nodes) {
    if (node.formula || node.variable || node.mark || node.collection || !node.label)
      continue
    // A short name can be the subject of a longer published fact. Do not
    // take an arbitrary substring or guess between two matching cards.
    if (mixed) {
      if (node.label.replace(/\s+/gu, '').toLowerCase() !== term.toLowerCase()) continue
    } else {
      if (!node.label.startsWith(term)) continue
      const heading = node.label.match(/^[\p{Script=Han}]{2,16}/u)?.[0]
      if (node.label !== term && !headingTerms(heading).includes(term)) continue
    }
    if (target) return null
    target = node
  }
  return target && target.id !== world.activeId
    ? { id: target.id, label: target.label, complete: match[0].length < compact.length }
    : null
}

function current(world, cue) {
  // A new publication can precede its planned camera move by one reading
  // interval. Do not fly backwards during that gap or outlive a withdrawal.
  return (
    world &&
    cue &&
    world.activeId === cue.from &&
    (world.revision === cue.revision || world.revision > cue.revision) &&
    world.byId.get(cue.id)?.label === cue.label
  )
}

// Only the stage sees this view. Keep the published graph, layout, speaker,
// manual history and next publication independent of speculative speech.
export function spokenView(world, cue) {
  return current(world, cue)
    ? { ...world, activeId: cue.id, previewFocus: cue.id, previewFrom: cue.from, companions: [] }
    : world
}

export function followSpokenReturns(channel, onChange) {
  let world, cue, serial, blocked, settle, expiry
  function reset() {
    clearTimeout(settle)
    clearTimeout(expiry)
    if (cue?.shown) onChange(null)
    cue = null
  }
  function show() {
    if (!current(world, cue) || cue.expires <= Date.now()) return reset()
    cue.shown = true
    onChange({ id: cue.id, from: cue.from, label: cue.label, revision: cue.revision })
  }
  function until(expires) {
    clearTimeout(expiry)
    cue.expires = expires
    expiry = setTimeout(reset, expires - Date.now())
  }
  const detach = channel.subscribe((event) => {
    if (event.clear) {
      blocked = serial
      return reset()
    }
    if (!Number.isSafeInteger(event.serial)) return
    if (event.hold) {
      if (cue && serial === event.serial) until(event.expires)
      return
    }
    if (serial !== event.serial) reset()
    serial = event.serial
    if (!world) blocked = serial
    if (blocked === serial || !event.text || !(event.expires > Date.now())) return reset()
    if (event.clipped) return cue && event.continued ? until(event.expires) : reset()
    const target = spokenDestination(world, event.text)
    if (cue && cue.id !== target?.id) reset()
    // A matching final may bridge the brief wait for publication but can
    // never start a speculative move. A corrected final cancels it at once.
    if (!target) return
    if (!cue?.shown && event.final) return reset()
    if (!cue) {
      cue = { id: target.id, label: target.label, from: world.activeId, revision: world.revision }
      // Before punctuation, allow the recognizer to finish a longer name.
      settle = setTimeout(show, 260)
    }
    until(event.expires)
    if (!cue.shown && target.complete) {
      clearTimeout(settle)
      show()
    }
  })
  return {
    update(next) {
      world = next
      if (!world || (cue && !current(world, cue))) {
        blocked = serial
        reset()
      }
    },
    destroy() {
      detach()
      reset()
    },
  }
}
