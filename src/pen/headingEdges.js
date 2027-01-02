// Only the outside of existing public text slots is eligible. No text
// measurement, inferred labels, camera reads or motion state.
export function paperRole(n, hub) {
  const { w, h } = n
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < 136 || h < 54 ||
      Math.max(w, h) > Number.MAX_SAFE_INTEGER || n.opening || n.cover || n.image ||
      n.manual || n.artSlot || n.performance || n.poster || n.folio || n.annotation ||
      n.hasNotes || n.mark || n.formula || n.variable || n.penKey) return
  if (n.listPart) {
    if (w < 220) return
    if (n.kind === 'group' && n.listPart === 'heading') return 'heading'
    if (n.kind === 'note' && n.panel && (n.listPart === 'line' || n.listPart === 'last')) return n.listPart
    return
  }
  if (n.kind === 'core' || n.kind === 'group') {
    if (hub || n.compact || w < 220 || h < 94) return 'tab'
    return n.kind === 'core' ? 'title' : 'section'
  }
  if (n.kind === 'note' && n.panel && w >= 220 && h >= 94 && (!n.visual || n.visual === 'text'))
    return 'leaf'
}

export function headingEdges(role, w, h, id) {
  // Keep the tooth of the pencil small in world units, even on a tall title.
  let seed = 13
  for (const c of String(id)) seed = (31 * seed + c.codePointAt(0)) % 997
  const a = (seed % 7 - 3) * .5
  const b = (Math.floor(seed / 7) % 5 - 2) * .5
  const x = ratio => Math.round(w * ratio)
  const y = ratio => Math.round(h * ratio)
  const R = w - 5, B = h - 5
  if (role === 'tab') {
    // A low sling with a short return at the right ear. Keep the top open.
    const foot = `M5 ${y(.42)} Q4 ${y(.63)} 5 ${B-11} Q5 ${B} 18 ${B-1} C${x(.34)} ${B-4+a} ${x(.7)} ${B+4} ${R-15} ${B-1} Q${R+1} ${B-1} ${R} ${B-12} Q${R-1} ${y(.56)} ${R} ${y(.38)}`
    const top = `Q${R+1} ${y(.27)} ${R} 15 Q${R} 5 ${R-14} 6 C${x(.6)} ${9+b} ${x(.32)} 1 17 6 Q5 6 5 17Z`
    return {
      sheet: `${foot} ${top}`,
      ink: `${foot} M5 ${y(.53)} Q3 22 5 15 Q6 5 19 6 Q${x(.23)} 5 ${x(.34)} ${5+a}`,
      press: `M5 ${B-17} Q4 ${B-1} 19 ${B-2} Q${x(.35)} ${B-3} ${x(.53)} ${B} Q${x(.27)} ${B-1} 20 ${B+1} Q2 ${B+1} 5 ${B-17}Z`,
      dry: `M${R-24} ${B+1} Q${R+3} ${B+2} ${R+2} ${B-11} M8 17 Q6 7 17 7 L25 8`,
    }
  }
  if (role === 'heading' || role === 'line' || role === 'last') {
    // The three pieces of a list meet at identical side anchors. Only
    // the upper row carries a crest, only the last turns under the list.
    const top = role === 'heading'
      ? `M5 ${h} C7 ${y(.65)} 2 19 9 10 Q14 4 52 5 C${x(.32)} ${a+9} ${x(.69)} 1 ${R-21} 6 Q${R+1} 7 ${R} 26 Q${R-2} ${y(.64)} ${R} ${h}`
      : `M5 0 Q${6+a} ${y(.47)} 5 ${h} M${R} 0 Q${R+b-1} ${y(.6)} ${R} ${h}`
    const fold = `M5 0 Q${6+a} ${B-8} 13 ${B-2} Q20 ${B+1} ${x(.48)} ${B-1} Q${R-18} ${B-3+b} ${R-8} ${B} Q${R+2} ${B-2} ${R} 0`
    const rule = `M16 4 C${x(.24)} ${1+b} ${x(.69)} ${7+a} ${R-15} 3`
    if (role === 'heading') return {
      sheet: `${top}Z`, ink: top,
      press: `M6 41 Q4 6 23 5 C67 3 ${x(.28)} 8 ${x(.58)} 5 Q${x(.41)} 10 41 8 Q7 5 6 21Z`,
      dry: `M15 9 Q25 6 102 8 M${R-54} 3 Q${R+2} 0 ${R+2} 28`,
    }
    return {
      sheet: role === 'last' ? `${fold}Z` : `M5 0 Q${6+a} ${y(.47)} 5 ${h} L${R} ${h} Q${R+b-1} ${y(.6)} ${R} 0Z`,
      ink: `${role === 'last' ? fold : top} ${rule}`,
      press: `M13 4 Q${x(.13)} 1 ${x(.32)} ${4+b} Q${x(.18)} ${6+a} 13 4Z`,
      dry: role === 'last' ? `M8 ${B-11} Q7 ${B+2} 36 ${B+2} L86 ${B+1}` : '',
    }
  }

  // Paper conceals passing wires, but the *line* has deliberate lifts.
  const crown = `M6 ${y(.51)} C8 ${y(.31)} 1 14 14 8 Q24 3 60 5 C${x(.35)} ${10+a} ${x(.65)} ${2+b} ${R-26} 6`
  const right = `Q${R+1} 6 ${R} 25 C${R-3} ${y(.42)} ${R+2} ${y(.65)} ${R-1} ${B-15} Q${R-3} ${B+1} ${R-27} ${B-1}`
  const base = `C${x(.61)} ${B-6+b} ${x(.36)} ${B+4} 25 ${B-1} Q4 ${B-1} 5 ${B-22} Q${7+b} ${y(.67)} 6 ${y(.51)}`
  const sheet = `${crown} ${right} ${base}Z`
  const shoulder = `M6 ${y(.45)} C6 9 2 1 44 4 Q${x(.28)} 7 ${x(.44)} 6 Q${x(.3)} ${10+a} 42 7 C9 5 8 11 6 ${y(.45)}Z`
  if (role === 'title') return {
    sheet,
    ink: `${crown} ${right} M${x(.83)} ${B-2} Q${x(.62)} ${B-5} ${x(.44)} ${B} Q22 ${B+1} 13 ${B-4} C3 ${B-9} 7 ${y(.7)} 5 ${y(.4)}`,
    press: `${shoulder} M${x(.59)} ${B-2} Q${R-4} ${B+1} ${R-2} ${B-15} Q${R-2} ${B+6} ${x(.59)} ${B-2}Z`,
    dry: `M3 ${y(.37)} Q2 12 12 6 M33 9 Q${x(.23)} 11 ${x(.31)} 9 M${R+1} ${y(.69)} Q${R+3} ${B-45} ${R+1} ${B-21} Q${R} ${B+4} ${R-36} ${B+2} L${x(.71)} ${B+1}`,
  }
  if (role === 'section') return {
    sheet,
    ink: `M6 ${B-11} C3 ${y(.67)} 8 ${y(.32)} 6 24 Q4 6 24 6 Q${x(.25)} 4 ${x(.52)} ${7+b} M${x(.77)} 6 Q${R-2} 2 ${R} 17 L${R-1} ${y(.5)} M${R} ${y(.64)} Q${R-2} ${y(.71)} ${R} ${B-17} Q${R} ${B+2} ${R-26} ${B-1} Q${x(.58)} ${B-4} 19 ${B+1}`,
    press: `M9 ${B} C${x(.31)} ${B-3+a} ${x(.64)} ${B-4} ${R-16} ${B-1} Q${x(.54)} ${B} 9 ${B+2}Z M6 36 Q0 2 23 5 Q6 8 6 36Z`,
    dry: `M9 22 Q8 8 35 9 M${x(.61)} ${B+2} Q${R+4} ${B+6} ${R+1} ${B-15}`,
  }
  // Secondary text gets a light open margin, not another title enclosure.
  return {
    sheet,
    ink: `${crown} M${R} ${y(.57)} Q${R+1} ${y(.76)} ${R-1} ${B-15} Q${R-3} ${B+1} ${R-27} ${B-1} ${base}`,
    press: `M6 42 Q2 5 23 5 Q${x(.23)} ${3+a} ${x(.37)} 7 Q8 2 6 17Z`,
    dry: `M${x(.78)} ${B+1} Q${R+1} ${B+5} ${R+2} ${B-24}`,
  }
}
