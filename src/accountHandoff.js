import { requestAccounts } from './accountScope.js'
import { grantedProvider } from './artProvider.js'
import { pausedBudget } from './liveBudget.js'
import { releaseRecommendations } from './presentationGrant.js'
import { presentationHints } from './presentationMaterials.js'

// An account change is not a new document. Keep the speaker's history,
// manual choices and spent attempts. Only interrupt the affected services.
export function accountHandoff(session, desk, changed) {
  if (!session) return
  const writers = requestAccounts('outline', { provider: session.writer })
  const art = grantedProvider(session)
  const affected = changed.filter(p => writers.includes(p) || session.speech === p ||
    art === p || (p === 'deepseek' && session.canvasFill?.photos))
  if (!affected.length) return
  const writer = affected.some(p => writers.includes(p))
  const speech = affected.includes(session.speech)
  const previous = session.accountPause
  const accountPause = {
    providers: [...new Set([...(previous?.providers || []), ...affected])],
    writer: writer || !!previous?.writer,
    speech: speech || !!previous?.speech,
  }
  const patch = { accountPause }
  if (writer && session.writingBudget) patch.writingBudget = pausedBudget(session.writingBudget)
  let presentation = desk?.presentation
  if ((speech || writer) && presentation) {
    presentation = releaseRecommendations(presentation)
    const manual = session.manualHints || ''
    patch.hints = desk.presentationOff ? manual : presentationHints(presentation, manual)
  }
  if (affected.includes(art) || (affected.includes('deepseek') && session.canvasFill?.photos)) {
    patch.artLimit = 0
    patch.artGrant = null
    patch.canvasFill = null
    for (const field of ['artJobs', 'photoJobs']) {
      if (session[field]) patch[field] = session[field].map(job =>
        job.pending ? { ...job, pending: false } : job)
    }
  }
  return { patch, writer, speech, presentation }
}
