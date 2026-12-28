// Deterministic presentation helpers for backend-sent animation events.
// The browser only renders the validated script; it never invents labels or data.
export const sceneLabels = Object.freeze({
  metric: '数据聚焦',
  trend: '趋势变化',
  comparison: '对比关系',
  flow: '流程推进',
  concept: '概念连接',
  none: '无动效',
})

export const motionLabels = Object.freeze({
  pulse: '脉冲',
  pop: '强调',
  highlight: '高亮',
  rise: '上升',
  fall: '下降',
  flat: '平稳',
  balance: '平衡',
  split: '分流',
  contrast: '对照',
  forward: '推进',
  loop: '循环',
  connect: '连接',
  orbit: '环绕',
  emerge: '浮现',
  none: '静止',
})

export const FRAME_MS = 280

export function frameAt(asset, elapsedMs = 0) {
  const src = asset?.src
  if (!Array.isArray(src) || src.length === 0) return ''
  const step = Math.max(0, Math.floor(elapsedMs / FRAME_MS)) % src.length
  return src[step]
}

export function animationDuration(animation, fallback = 2600) {
  const d = Number(animation?.duration)
  return Number.isFinite(d) && d >= 1.5 && d <= 4 ? Math.round(d * 1000) : fallback
}

export function assetCaption(asset) {
  if (!asset) return ''
  return String(asset.caption || asset.label || '').slice(0, 16)
}
