import { commonsAccess } from './photoAvailability.js'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { draw } from './useAutoArt.js'
import { proposedPhoto } from './autoPhoto.js'
import { drawingAllowed } from './artProvider.js'
import { routeDefaults, serverAvailable } from './ai.js'
import { createFillQueue, decidePhoto, fillPlan } from './engine/canvasFill.js'

export function useCanvasFill({
  graph,
  session,
  current,
  theme,
  projection,
  shadow,
  update,
  hidden,
  enabled,
  paused,
}) {
  const access = enabled && serverAvailable && session?.canvasFill
  const allowDraw = !!access?.generate && drawingAllowed(session, routeDefaults)
  const canReview = enabled && !!session?.canvasFill?.photos
  const allowPhoto = serverAvailable && canReview && !commonsAccess.remaining() && routeDefaults({ deepseek: true }).art !== 'local'
  const plan = useMemo(
    () =>
      fillPlan({
        graph,
        session,
        theme,
        projection,
        rows: shadow.current?.rows,
        hidden,
        allowDraw,
        allowPhoto,
        canReview,
      }),
    [graph, session, theme, projection, shadow, hidden, allowDraw, allowPhoto, canReview],
  )
  const latest = useRef(null)
  const worker = useMemo(
    () => createFillQueue({ draw, search: proposedPhoto, read: () => latest.current }),
    [],
  )
  useLayoutEffect(() => () => worker.close(), [worker])
  useLayoutEffect(() => {
    latest.current = {
      plan,
      session,
      theme,
      paused,
      items: plan.queue.filter((item) => (item.kind === 'photo' ? allowPhoto : allowDraw)),
      fresh: () => current.current === session,
      update: (patch) => {
        if (current.current?.id === session?.id) update(patch)
      },
    }
    worker.sync()
  })
  return {
    ...plan,
    reviewPaused: paused,
    decide(job, publish, selection) {
      if (!enabled || paused || hidden || !canReview || current.current !== session ||
          latest.current?.plan !== plan || latest.current.paused) return
      const patch = decidePhoto(session, plan, job, publish, selection)
      if (patch) update(patch)
    },
  }
}
