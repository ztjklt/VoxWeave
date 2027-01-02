import { unlimited, validImageLimit } from './imageLimits.js'

// A drawing grant belongs to the provider shown in the consent checkbox.
// Keep only availability flags, never the credential inventory, on the live
// session. Re-opening a canvas restores jobs, not the grant.
export const isImageProvider = (id) => id === 'openai' || id === 'gemini'
export const imageProviderName = (id) => id === 'gemini' ? 'Gemini' : 'GPT'

// Only the service identifier may accompany the illustration on a public screen.
export function imageCredit(provider) {
  return isImageProvider(provider) ? { generated: true, generatedBy: provider } : { generated: false }
}

function selectedProvider(status, defaults) {
  const { art } = defaults(status)
  // DeepSeek is a separate manual vector option. Preserve the existing
  // optional GPT fallback, always named and separately authorized.
  const provider = art === 'deepseek' ? 'openai' : art
  return isImageProvider(provider) && status[provider] ? provider : null
}

export function drawingOffer(services, defaults) {
  const status = {
    openai: services.includes('openai'),
    gemini: services.includes('gemini'),
    deepseek: services.includes('deepseek'),
  }
  const provider = selectedProvider(status, defaults)
  return provider ? { provider, status } : null
}

// A display mode never grants search. Only fresh forms propose auto. A live
// choice without a known mode retains the original presenter review step.
export function photoChoice(value) {
  if (value?.photos !== true) return { photos: false }
  return { photos: true, photoMode: value.photoMode === 'auto' ? 'auto' : 'manual' }
}

export const photoModeLabel = (mode) => mode === 'auto' ? '自动上屏' : '手选后上屏'

// Fresh launch forms only. An explicit local choice, a different image
// provider, or an unavailable key must not silently start a Gemini request.
export function initialIllustration(services, offer) {
  const generate = offer?.provider === 'gemini' && services.includes('gemini')
  return {
    autoArt: true,
    artGrant: generate ? offer : null,
    artLimit: generate ? unlimited : 0,
    ...photoChoice({ photos: services.includes('deepseek'), photoMode: 'auto' }),
    photoLimit: unlimited,
  }
}

export function grantedProvider(session) {
  if (!validImageLimit(session?.artLimit)) return null
  // Older live sessions only offered GPT. Never transfer this grant to Gemini.
  if (session.artGrant === undefined) return [1, 2, 3, 5].includes(session.artLimit) ? 'openai' : null
  const grant = session.artGrant
  return isImageProvider(grant?.provider) && grant.status?.[grant.provider] === true ? grant.provider : null
}

export function drawingAllowed(session, defaults) {
  const provider = grantedProvider(session)
  if (!provider) return false
  const status = session.artGrant?.status || { openai: true, gemini: true }
  return selectedProvider(status, defaults) === provider
}
