// Commons limits the public API separately from the intent model. Respect a
// server back-off before spending on new automatic intents. Never auto-resend.
export function photoAvailability(now = Date.now) {
  let until = 0
  return {
    remaining() {
      return Math.max(0, until - now())
    },
    observe(response) {
      if (![429, 503].includes(response?.status)) return
      const value = response.headers?.get('retry-after')?.trim()
      const wait = value && /^\d+$/u.test(value) ? Number(value) * 1000 :
        value && Date.parse(value) > now() ? Date.parse(value) - now() : 120000
      until = Math.max(until, now() + Math.max(10000, wait))
    },
  }
}
export const commonsAccess = photoAvailability()
