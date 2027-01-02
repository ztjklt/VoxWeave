// A veto before the first save. These weak references never authorize
// publication, recreate an edit or leave the active recording.
import { literalCorrections } from './spokenCommands.js'

const issued = new WeakMap(), byFinal = new WeakMap()

export function rememberIssuedValue(live, edit, proof, result) {
  if (!literalCorrections(live) || edit.manual || edit.documentRefs || edit.editSession !== live.id ||
      !/^(?:[万亿]?元|%)$/u.test(edit.unit)) return
  const record = live.records[edit.at]
  const branch = result.outline.find(b => b.topicId === edit.topicId)
  const peers = []
  for (const at of branch?.pointSources || []) {
    const r = live.records[at]
    if (Number.isSafeInteger(at) && at < edit.at && at !== edit.priorRef &&
        r?.recorded && /\d/u.test(r.text)) peers.push([at, new WeakRef(r)])
  }
  const stamp = { proof, edit: new WeakRef(edit), leadRef: edit.leadRef, priorRef: edit.priorRef,
    label: branch?.label, from: branch?.from, peers }
  if (!byFinal.has(record)) byFinal.set(record, new Map())
  byFinal.get(record).set(edit.pointId, stamp)
  issued.set(edit, stamp)
}

export const issuedPoint = (r, key) => byFinal.get(r)?.get(key)

export function replacedValue(live, e, branch) {
  const witness = issued.get(e) || issuedPoint(live.records[e.at], e.pointId)
  if (!witness) return false
  const { proof, leadRef, priorRef } = witness, rows = proof.journal.deref()
  const replaced = (i, record, source) => !rows || (rows[i]?.revision === 1 &&
    (record.deref() !== live.records[i] || source.deref() !== rows[i] ||
      live.records[i]?.text !== rows[i].text))
  const refs = live.sources?.[witness.label]
  return !Array.isArray(refs) || !refs.includes(e.at) || !refs.includes(priorRef) ||
    (leadRef != null && !refs.includes(leadRef)) || witness.edit.deref() !== e ||
    leadRef !== e.leadRef || priorRef !== e.priorRef ||
    (branch && (branch.label !== witness.label || branch.from !== witness.from)) ||
    replaced(e.at, proof.current, proof.to) || replaced(e.priorRef, proof.prior, proof.from) ||
    (leadRef != null && replaced(leadRef, proof.cue, proof.lead))
}

// A separately retained point has to be the same recorded final as
// before the edit. A transcript revision is handled by the editor.
export function changedPeers(live, edits) {
  const changed = new Set()
  if (Array.isArray(edits)) for (const e of edits) {
    if (e?.kind !== 'value') continue
    const stamp = issued.get(e) || issuedPoint(live.records[e.at], e.pointId)
    if (!stamp?.peers.length) continue
    const rows = stamp.proof.journal.deref()
    for (const [i, ref] of stamp.peers) if (rows?.[i]?.revision === 1 &&
        ref.deref() !== live.records[i]) changed.add(i)
  }
  return changed
}
