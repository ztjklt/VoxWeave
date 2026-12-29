// All positions are in the actor's own 800 × 424 map units. Derive part
// identity from the surviving public object, never from a clock or a value.
const kinds = new Set(['receipt', 'print', 'idea'])
export const isSubject = (shot) => !!shot && kinds.has(shot.kind) && !shot.picture
const idOf = (shot, index) => String(shot.owner) + '/part/' + index
const clamp = (n) => Math.max(0, Math.min(1, n))
const ease = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t))

function cents(value) {
  const found = /^(\d{1,9})(?:\.(\d{1,2}))?$/u.exec(String(value))
  return found ? Number(found[1]) * 100 + Number((found[2] || '').padEnd(2, '0')) : NaN
}

// Compare all public rows, including those outside the current page. A
// numerical match alone does not prove the speaker listed every item.
// Do not return a calculated total or substitute it for the spoken amount.
export function receiptDisclosure(shot) {
  const { items = [], expected, main, unit } = shot
  if (!items.length) return { label: shot.label, title: main ? '原始金额' : shot.label }
  const label = main ? shot.statedTotal ? '口述总额' : '先前金额' : shot.label
  const stated = cents(main)
  const listed = items.reduce((n, row) => n + (row.unit === unit ? cents(row.value) : NaN), 0)
  const missing = items.length < expected
  const mismatch = items.length > expected || (main && (
    !Number.isSafeInteger(listed) || !Number.isSafeInteger(stated) || listed > stated ||
    (expected === items.length && listed !== stated)
  ))
  if (mismatch) return { label, title: '明细待核对', warning: true }
  if (missing) return { label, title: '明细未齐' }
  return { label, title: expected === items.length ? '交易明细' : '已提及的明细' }
}

// Store only indices and flags. Neither the preceding amount nor a discarded
// claim or label should survive in a published transition or its export.
export function describeChange(shot, last) {
  if (!isSubject(shot)) return {}
  const changed = [], relabelled = []
  const items = shot.items || []
  for (const [i, item] of items.entries()) {
    const prior = last?.items?.[i]
    if (!prior || prior.value !== item.value || prior.unit !== item.unit) changed.push(i)
    else if (prior.label !== item.label || prior.role !== item.role) relabelled.push(i)
  }
  return {
    changed,
    relabelled,
    priorSeparated: !!last?.separated,
    ...(shot.kind === 'idea' && last?.label !== shot.label && { newClaim: true }),
  }
}

export function projectedSubject(shot, view) {
  if (!isSubject(shot) || !view || view.focusId !== shot.owner || view.partEvent !== shot.id) return shot
  const index = view.partIndex
  const selected = Number.isInteger(index) && index >= 0 && index < shot.items?.length ? index : null
  const side = shot.kind === 'print' && [0, 1].includes(view.partSide) ? view.partSide : shot.flip
  const separated = shot.kind === 'print' && !side && shot.items?.length >= 2 &&
    (typeof view.partSplit === 'boolean' ? view.partSplit : !!shot.separated)
  return { ...shot, flip: side, separated, manual: true, selected }
}

export function subjectView(shot, patch = {}) {
  return {
    focusId: shot.owner,
    partEvent: shot.id,
    ...(shot.selected != null && { partIndex: shot.selected }),
    ...(shot.kind === 'print' && { partSide: shot.flip || 0, partSplit: !!shot.separated }),
    ...patch,
  }
}

export function partRows(shot) {
  const items = shot.items || []
  const indicated = shot.action === 'inspect' ? shot.inspectIndex : null
  const focus = shot.selected ?? indicated ?? shot.relabelled?.at(-1) ?? shot.changed?.at(-1)
  const last = Math.max(0, items.length - 3)
  const offset = focus == null ? last : Math.max(0, Math.min(last, focus - 1))
  const count = Math.min(items.length, 3)
  const stride = count === 3 ? 92 : 133
  const top = count === 3 ? 120 : 150
  return items.slice(offset, offset + 3).map((item, i) => {
    const index = offset + i
    return {
      id: idOf(shot, index), index, item,
      y: top + stride * i,
      height: stride - 12,
      selected: index === shot.selected || (shot.selected == null && index === indicated),
      changed: shot.changed?.includes(index) ?? index >= (shot.priorCount || 0),
      labelled: shot.relabelled?.includes(index),
    }
  })
}

// The public semantics are always at their destination. Interruption either
// completes the current transition or jumps directly to the next valid state.
export function partPose(shot, frame = {}) {
  const age = frame.still || shot.manual ? 8 : frame.age ?? 8
  const open = shot.action === 'introduce' ? ease(age / 0.69) : 1
  const from = shot.priorFlip || 0, to = shot.flip || 0
  const joined = shot.priorSeparated && !shot.separated
  const turn = ease((age - (joined ? 0.4 : 0)) / 1.03)
  const flip = from + (to - from) * turn
  const start = Number(!!shot.priorSeparated), end = Number(!!shot.separated)
  const split = start + (end - start) * ease((age - (to !== from && end ? 1.03 : 0)) / (joined ? 0.4 : 0.73))
  const inspection = !frame.still && !shot.manual && from === to &&
    (frame.preview === 'inspect' || shot.action === 'inspect')
  const elapsed = frame.preview === 'inspect' ? frame.previewAge : age
  const scan = inspection ? clamp(elapsed / 1.78) : 0
  const lens = inspection ? ease(elapsed / 0.26) * (1 - ease((elapsed - 1.42) / 0.36)) : 0
  const rows = partRows(shot).map((row, i) => {
    const revision = shot.action === 'revise'
    const start = (shot.action === 'introduce' ? 0.32 : 0) + 0.12 * i
    return {
      ...row,
      // Existing digits never disappear during a correction. The new value
      // replaces the old one immediately, with a local emphasis stroke.
      progress: row.changed && !revision ? ease((age - start) / 0.58) : 1,
      nameIn: row.labelled ? ease(age / 0.43) : 1,
      mark: row.selected ? 1 : (row.changed || row.labelled) && revision ? 1 - ease((age - 0.55) / 0.49) : 0,
    }
  })
  return { rows, open, flip, split, scan, lens, age }
}
