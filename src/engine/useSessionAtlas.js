import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { branchAt, composeAtlas, currentQuote, directoryQuotes } from './sessionAtlas.js'

// State belongs to this presenter window. The source panel never enters
// a view, bookmark, saved session or transport. Approval is bound to this
// exact closed set of sources, range, display and current position.
export function useSessionAtlas({
  session, projection, rows, section, graph, visible, view, enabled, locked, stage, connected, permission,
}) {
  const [panel, setPanel] = useState(null)
  const [published, setPublished] = useState(null)
  const current = useRef(null)
  const history = useRef({})
  const token = useRef(null)
  const id = session?.id
  const input = { session, projection, rows, section, graph, visible, view }
  const target = view?.focusId || view?.anchor?.primaryId || visible?.activeId
  const place = useMemo(() => enabled && !locked ? branchAt(input) : null,
    [enabled,locked,section?.index,id,projection,visible,graph,target])
  const old = history.current.id === id ? history.current : {}
  const previous = old.place?.branch === place?.branch ? old.prior : old.place
  useLayoutEffect(() => {
    if (!place || locked || !enabled) history.current = {}
    else history.current = { id, place, prior:previous }
  }, [place,locked,enabled,id])
  // Opening a private directory, proof or preview must never dismiss a
  // previously approved projection. Only explicit navigation ends both.
  const dismiss = () => setPanel(null)
  const close = () => {
    token.current = null
    setPublished(null)
    dismiss()
  }
  current.current = close
  const intent = !view ? 'live' : view.tour ? 'play' : view.fit ? 'fit' : view.focusId ? 'focus' : 'position'
  const stamp = useMemo(() => ({}),
    [id, session?.records, session?.outline, graph, projection, permission, visible?.revision, intent,
      target, section?.index, section?.latest, stage, connected, locked])
  const local = enabled && panel?.id === id && !!panel
  const valid = local && !locked && panel.stamp === stamp
  const card = enabled && !locked && published?.stamp === stamp &&
    published.id === id && token.current === published.card ? published.card : null
  const dialog = local && (panel.mode === 'directory' || valid) ? panel.mode : ''
  const mode = dialog || (card ? 'public' : '')
  useLayoutEffect(() => {
    if (panel && !dialog) dismiss()
    if (published && !card) {
      token.current = null
      setPublished(null)
    }
  }, [dialog,panel,published,card])
  const open = (mode) => {
    if (!enabled || (mode !== 'directory' && locked)) return
    if (mode === 'evidence') {
      setPanel({mode, id, stamp, quote:currentQuote(input)})
    } else if (mode === 'preview') {
      setPanel({mode, id, stamp, card:composeAtlas(input,place,previous)})
    } else if (mode === 'directory') setPanel({mode,id})
  }
  const publish = () => {
    if (mode !== 'preview' || !valid || !panel.card) return
    // Do not substitute a newly computed map for the one just previewed.
    const latest = composeAtlas(input,place,previous)
    if (!latest || JSON.stringify(latest)!==JSON.stringify(panel.card)) return dismiss()
    token.current = panel.card
    setPublished({ card: panel.card, id, stamp })
    dismiss()
  }
  const directory = dialog === 'directory' && !locked
    ? { stamp, find: options => directoryQuotes(input, options) }
    : null
  const active = mode === 'evidence' ? currentQuote(input) : null
  const quote = active && JSON.stringify(active) === JSON.stringify(panel.quote) ? active : null
  return { open,close,dismiss,publish,enabled,locked,mode,quote,connected,card,directory,
    preview:mode === 'preview' ? panel.card : null, token, reset:current }
}
