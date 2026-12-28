// Offline only, from projection geometry and the recording clock. No dialogue,
// node labels or captions are read here. A count is a sample, not a video frame.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const ratio = (n, d) => (d ? n + '/' + d : '未测')
const hits = (rows, condition) => ratio(rows.filter(condition).length, rows.length)
const span = (list) => (list.length ? [Math.min(...list), Math.max(...list)] : null)
const ids = (rows) => new Set(rows.map((s) => s.id).filter(Boolean)).size
const together = (s) => s.visible && s.parentVisible
const same = (s) => s.id && s.embedded && s.direct && s.spot === s.id

function focus(rows) {
  const targets = rows.filter((s) => s.id)
  const withParent = targets.filter((s) => s.parent)
  const copy = targets.filter((s) => s.copyVisible)
  const captions = targets.filter((s) => s.caption && (s.copyVisible || s.scoreVisible))
  const ink = targets.filter((s) => s.motifVisible)
  return {
    采样: rows.length,
    焦点数: ids(targets),
    有焦点: hits(rows, (s) => s.id),
    焦点可见: hits(targets, (s) => s.visible),
    同号直接嵌入: hits(targets, same),
    嵌入且可见: hits(targets, (s) => same(s) && s.visible && s.scoreVisible),
    有连线: hits(rows, (s) => s.wires > 0),
    焦点连线: hits(targets, (s) => s.incident > 0),
    父子同框: hits(withParent, together),
    父子连线同框: hits(withParent, (s) => together(s) && s.linkedParent),
    其他节点可见: hits(targets, (s) => s.otherNodes > 0),
    字幕与词块或物件相交: hits(captions, (s) => s.captionOverlap),
    字幕与正文框相交: hits(
      captions.filter((s) => s.copyVisible),
      (s) => s.copyOverlap,
    ),
    溢出: hits(copy, (s) => s.overflow),
    仅词块越出正文框: hits(copy, (s) => s.wordPx > 2 && s.scrollPx <= 2 && s.copyPx <= 2),
    排版滚动溢出: hits(copy, (s) => s.scrollPx > 2),
    正文框越出节点: hits(copy, (s) => s.copyPx > 2),
    越出画框: hits(copy, (s) => s.clipped),
    有可见插画的焦点: ratio(ids(ink), ids(targets)),
  }
}

export function reportMapProof(samples, audit, clock) {
  assert.ok(Array.isArray(samples) && samples.length, '缺少投影几何采样')
  assert.ok(clock?.length >= 2, '缺少录音时钟')
  // Invert the same piecewise clock used by the encoder; rows outside the
  // captured interval (in particular during writing the media files) are excluded.
  let k = 0
  const observations = []
  for (const [i, s] of samples.entries()) {
    assert.ok(Number.isFinite(s.wall) && (!i || samples[i - 1].wall <= s.wall), '样本时钟异常')
    if (s.wall < clock[0][0] || s.wall > Math.min(clock.at(-1)[0], audit.lastWall ?? Infinity)) continue
    while (k + 2 < clock.length && clock[k + 1][0] <= s.wall) k++
    const [a, x] = clock[k],
      [b, y] = clock[k + 1]
    const ms = b === a ? y : x + ((s.wall - a) * (y - x)) / (b - a)
    if (ms >= 0) observations.push({ ...s, sec: +(ms / 1000).toFixed(2) })
  }
  const rows = observations.filter((s) => !s.error && !s.missing)
  const overview = audit.overviewWall ?? Infinity
  const back = audit.returnWall ?? Infinity
  const speech = rows.filter((s) => s.wall < overview)
  const first = speech.findIndex((s) => s.id && !(s.score && !s.spot && !s.copyBox && !s.parent))
  const body = first < 0 ? [] : speech.slice(first)
  const active = body.filter((s) => s.id)
  const anchor = active.findLast((s) => same(s) && s.scoreVisible)
  function zoom(block, returning = false) {
    if (!block.length) return null
    const still = block.filter((s) => s.idle)
    const copy = still.filter((s) => s.copyVisible)
    const node = (s) =>
      anchor &&
      ((s.id === anchor.id && s.dom === anchor.dom) ||
        (s.tracked === anchor.id && s.trackedDom === anchor.dom && s.retained))
    const score = (s) =>
      node(s) &&
      ((s.id === anchor.id && s.score === anchor.score) ||
        (anchor.scoreRetained && s.tracked === anchor.id && s.trackedDom === anchor.dom && s.scoreRetained))
    return {
      时段秒: span(block.map((s) => s.sec)),
      稳定采样: hits(block, (s) => s.idle),
      缩放: span(still.map((s) => s.scale)),
      可见节点: span(still.map((s) => s.visibleNodes)),
      全部节点同框: hits(still, (s) => s.nodes > 0 && s.nodes === s.visibleNodes),
      稳定时有连线: hits(still, (s) => s.wires > 0),
      停稳后排版滚动溢出: hits(copy, (s) => s.scrollPx > 2),
      停稳后越出画框: hits(copy, (s) => s.clipped),
      原节点保留: anchor ? hits(block, node) : '未测',
      原动画保留: anchor ? hits(block, score) : '未测',
      稳定时原节点可见: anchor
        ? hits(still, (s) => node(s) && (s.id === anchor.id ? s.visible : s.trackedVisible))
        : '未测',
      稳定时原动画可见: anchor
        ? hits(still, (s) => score(s) && (s.id === anchor.id ? s.scoreVisible : s.trackedScoreVisible))
        : '未测',
      稳定时焦点回原位: !returning
        ? undefined
        : anchor
          ? hits(still, (s) => s.id === anchor.id && same(s) && score(s) && s.visible && s.scoreVisible)
          : '未测',
    }
  }
  const instances = new Map()
  for (const s of active) {
    if (!instances.has(s.id)) instances.set(s.id, new Set())
    instances.get(s.id).add(s.dom)
  }
  const repeated = [...instances.values()].filter((g) => g.size > 1)
  const firstTimes = (fn) =>
    body
      .filter(fn)
      .slice(0, 4)
      .map((s) => s.sec)
  return {
    录像内采样: observations.length,
    缺失或采样错误: observations.length - rows.length,
    开场排除: speech.length - body.length,
    正文秒: span(body.map((s) => s.sec)),
    稳定: focus(body.filter((s) => s.idle)),
    运动: focus(body.filter((s) => !s.idle)),
    正文含独立浮层: hits(body, (s) => s.detached > 0),
    焦点发生DOM替换: ratio(repeated.length, instances.size),
    可见插画: [...new Set(body.filter((s) => s.motifVisible).map((s) => s.motif))],
    首次异常秒: {
      字幕相交: firstTimes((s) => s.captionOverlap),
      字幕与正文框相交: firstTimes((s) => s.copyOverlap),
      溢出: firstTimes((s) => s.copyVisible && s.overflow),
      停稳滚动溢出: firstTimes((s) => s.idle && s.copyVisible && s.scrollPx > 2),
      停稳越界: firstTimes((s) => s.idle && s.clipped),
      焦点未嵌入: firstTimes((s) => s.id && !same(s)),
      返回停稳滚动溢出: rows
        .filter((s) => s.wall >= back && s.idle && s.copyVisible && s.scrollPx > 2)
        .slice(0, 4)
        .map((s) => s.sec),
    },
    操作: { 查看全图: audit.overview, 跟随发言: audit.followed, 异常: audit.closingError },
    缩放前锚点: anchor ? { 秒: anchor.sec, 节点: anchor.dom, 动画: anchor.score, 缩放: anchor.scale } : null,
    全图: zoom(rows.filter((s) => s.wall >= overview && s.wall < back)),
    回来: zoom(
      rows.filter((s) => s.wall >= back),
      true,
    ),
    口径: '每350毫秒取样。正文含停收后至切全图前的尾声。稳定指镜头停稳，文字可能仍在动画中。父子指标只计有父级的焦点，溢出只计可见正文偏差超过2像素。连线按中心线采样，字幕按几何相交，未检查像素遮挡。',
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2]
  assert.ok(dir, '请指定实际录制目录')
  const read = (file) => JSON.parse(readFileSync(join(dir, file), 'utf8'))
  console.log(
    JSON.stringify(
      reportMapProof(read('map-proof.json'), read('audit.json'), read('blind/host.json').clock),
      null,
      2,
    ),
  )
}
