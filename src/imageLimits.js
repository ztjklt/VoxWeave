// Keep "off" (0) separate from an enabled service with no ceiling. Only
// the calculation uses Infinity, never a session field or an API payload.
export const unlimited = 'unlimited'

export function validImageLimit(limit) {
  return limit === unlimited || (Number.isSafeInteger(limit) && limit > 0)
}

export function remainingImages(limit, used) {
  if (limit === unlimited) return Infinity
  return validImageLimit(limit) ? Math.max(0, limit - used) : 0
}

export function imageLimitLabel(limit) {
  if (limit === unlimited) return '不限次数'
  return validImageLimit(limit) ? '最多 ' + limit + ' 次' : '请填写正整数'
}

export function imageUsage(limit, used) {
  return limit === unlimited ? used + ' 次 · 不限次' : used + '/' + limit + ' 次'
}

export function fillUsage(session) {
  const fill = session.canvasFill
  return [
    fill?.photos && '实景 ' + imageUsage(fill.photoLimit, session.photoJobs?.length || 0),
    fill?.generate &&
      (session.artGrant?.provider === 'gemini' ? 'Gemini ' : 'GPT ') +
        imageUsage(session.artLimit, session.artJobs?.length || 0),
  ]
    .filter(Boolean)
    .join(' · ')
}
