import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { branchAt, composeAtlas, currentQuote } from './sessionAtlas.js'

// State belongs to this presenter window. The source panel never enters
// a view, bookmark, saved session or transport. Approval is bound to this
// exact closed set of sources, range, display and current position.
export function useSessionAtlas({
  session, projection, rows, section, graph, visible, view, enabled, locked, stage, connected, permission,
}) {
  const [panel, setPanel] = useState(null)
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
  const close = () => {
    token.current = null
    setPanel(null)
  }
  current.current = close
  const intent = !view ? 'live' : view.tour ? 'play' : view.fit ? 'fit' : view.focusId ? 'focus' : 'position'
  const stamp = useMemo(() => ({}),
    [id, session?.records, session?.outline, graph, projection, permission, visible?.revision, intent,
      target, section?.index, section?.latest, stage, connected, locked])
  const local = enabled && panel?.id === id && !!panel
  const valid = local && !locked && panel.stamp === stamp
  const mode = !local ? '' : panel.mode === 'directory' || valid ? panel.mode : ''
  useLayoutEffect(() => {
    if (panel && !mode) close()
  }, [mode,panel])
  const open = (mode) => {
    if (!enabled || (mode !== 'directory' && locked)) return
    token.current = null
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
    if (!latest || JSON.stringify(latest)!==JSON.stringify(panel.card)) return close()
    token.current = panel.card
    setPanel({ ...panel, mode:'public' })
  }
  const card = mode === 'public' && token.current === panel.card ? panel.card : null
  const active = mode === 'evidence' ? currentQuote(input) : null
  const quote = active && JSON.stringify(active) === JSON.stringify(panel.quote) ? active : null
  return { open,close,publish,enabled,locked,mode,quote,connected,card,
    preview:mode === 'preview' ? panel.card : null, token, reset:current }
}
