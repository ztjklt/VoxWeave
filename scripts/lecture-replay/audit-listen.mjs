// Join the two rendered surfaces to the original lecture clock. A keyword
// and an SVG transition are sampled independently. Never infer either one
// from the arrival of the other or from the final graph.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { checkWarnings } from './listen-warnings.mjs'
import { visibleCamera } from './listen-camera.mjs'

const key = (name) => (f) => f.items.some(([id]) => id === name)
const visible = {
  推平: (f) => f.grade,
  描河: (f) => f.trace && !f.silt,
  填埋: (f) => f.silt,
  开始倾倒: (f) => f.tilt,
  保留水道: key('keep-water'),
  保留林木: key('keep-trees'),
  补种计划旗: (f) => f.flag,
}
const quantile = (values, fraction) =>
  values.length ? values[Math.ceil(fraction * values.length) - 1] : null
function summarize(units, side) {
  const matched = units
    .map((u) => u[side].delayMs)
    .filter(Number.isFinite)
    .sort((a, b) => a - b)
  return {
    eligible: units.length,
    matched: matched.length,
    missing: units.length - matched.length,
    medianMs: matched.length
      ? (matched[Math.floor((matched.length - 1) / 2)] + matched[Math.floor(matched.length / 2)]) / 2
      : null,
    p95Ms: quantile(matched, 0.95),
    maximumMs: matched.at(-1) ?? null,
    negative: matched.filter((x) => x < 0).length,
    within1s: matched.filter((x) => x >= 0 && x <= 1000).length,
    over2s: matched.filter((x) => x > 2000).length,
  }
}

function audit(file) {
  assert.ok(file.endsWith('-listen.json'))
  const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
  const run = read(file)
  const timing = read(file.replace(/-listen\.json$/, '-delay.json'))
  assert.equal(run.hash, timing.audioHash)
  assert.equal(run.samples.length, timing.samples)
  assert.equal(run.start * 1000, timing.clipStartMs)
  assert.equal(run.error, undefined)
  assert.deepEqual(run.providers, ['whisper-speakers'])
  assert.ok(run.samples.every((s) => s.audience.sources === 0))
  const body = timing.units.filter((u) => {
    const n = Number(u.id.split('-').at(-1))
    return n >= 13 && n <= 68
  })
  const absolute = (s) => Math.round(1000 * (run.start + s.time))
  const expected = timing.keywords.filter((k) => k.endMs >= timing.clipStartMs && k.endMs < timing.clipEndMs)
  const inLoss = expected.some((k) => k.keyword === '推平')
  const inPromise = expected.some((k) => k.keyword === '补种计划旗')
  const simultaneous = body
    .filter((u) => Number.isFinite(u.presenter.firstMs) && Number.isFinite(u.audience.firstMs))
    .map((u) => Math.abs(u.audience.firstMs - u.presenter.firstMs)).sort((a, b) => a - b)
  const brief = {
    kind: run.kind,
    sourceHash: run.hash,
    choice: run.choice,
    samples: run.samples.length,
    finals: run.packets.filter((p) => p.item.final).length,
    warnings: run.packets.filter((p) => p.item.warning || p.item.error).length,
    captionReviews: checkWarnings(run),
    recorderHolds: run.recorderHolds ?? null,
    sampledWindowDifference: {
      matchedBoth: simultaneous.length,
      medianMs: quantile(simultaneous, .5),
      p95Ms: quantile(simultaneous, .95),
      maxMs: simultaneous.at(-1) ?? null,
      note: '两窗首次读到同一字组的采样时间差。落在同一采样周期的观测差为零。',
    },
    timingNote:
      '时间按原声计算。首次采到前后两次差异限定了变化区间，动作时间采用区间上界。保留项仅检测阅读卡，其他项检测 SVG 图层状态。',
  }
  for (const side of ['presenter', 'audience']) {
    const promise = run.samples.filter((s) => absolute(s) >= 484000 && absolute(s) < 510500)
    const decision = run.samples.filter((s) => absolute(s) >= 484000 && absolute(s) < 518000)
    const loss = run.samples.filter((s) => absolute(s) >= 374000 && absolute(s) < 417000)
    const formalLoss = run.samples.filter((s) => absolute(s) >= 401000 && absolute(s) < 439000 &&
      s[side].scene?.node && s[side].plate?.trees === 'damaged' && s[side].plate?.water === 'damaged')
    const returnVisits = run.samples.filter(
      (s) => absolute(s) >= 440000 && absolute(s) < 518000 && s[side].plate,
    )
    const missingDamage = returnVisits.filter((sample) => {
      const frame = sample[side]
      return !frame.felled || ['site', 'water', 'trees'].some((part) => frame.plate[part] !== 'damaged')
    })
    const phases = []
    for (const info of expected) {
      const wordEnd = info.endMs
      const check = visible[info.keyword]
      assert.ok(check)
      // Record only the onset, so a left-over marker from the previous
      // scene does not count as an immediate, successful response.
      const index = run.samples.findIndex((s, i, all) => {
        const t = absolute(s)
        return t >= wordEnd - 500 && t <= wordEnd + 9000 && check(s[side]) && (!i || !check(all[i - 1][side]))
      })
      const frame = index < 0 ? null : absolute(run.samples[index])
      const caption = info[side]?.firstMs ?? null
      const highlight = { 保留水道: 'keptWater', 保留林木: 'keptTrees' }[info.keyword]
      const light = highlight && decision.find((s) => absolute(s) >= wordEnd - 500 && s[side][highlight])
      phases.push({
        keyword: info.keyword,
        observation: info.keyword.startsWith('保留') ? '阅读卡条目' : 'SVG 图层',
        wordEndMs: wordEnd,
        captionMs: caption,
        captionDelayMs: info[side]?.delayMs ?? null,
        previousMs: index > 0 ? absolute(run.samples[index - 1]) : null,
        visibleMs: frame ?? null,
        actionDelayMs: frame != null ? frame - wordEnd : null,
        afterCaptionMs: frame != null && caption != null ? frame - caption : null,
        ...(highlight && decision.some((s) => highlight in s[side]) && {
          highlightMs: light ? absolute(light) : null,
          highlightDelayMs: light ? absolute(light) - wordEnd : null,
        }),
      })
    }
    const startFill = phases.find((p) => p.keyword === '填埋')?.visibleMs
    const startCut = phases.find((p) => p.keyword === '开始倾倒')?.visibleMs
    const duringFill = run.samples.filter((s) => absolute(s) > startFill && absolute(s) < startCut)
    const threeLines = (samples, pattern) => samples.find((s) =>
      s[side].publishedLines?.length === 3 &&
      pattern.every((re, i) => re.test(s[side].publishedLines[i])))?.[side].publishedLines
    const lossLines = threeLines(formalLoss, [/推平/u, /(?:五|5)条河涌.*填埋/u, /(?:七百|700)亩红树.*砍/u])
    const promiseLines = threeLines(decision, [/保留(?:三|3)条河涌/u, /保留.*(?:三百|300)多亩红树/u, /补种(?:七百|700)亩红树/u])
    // In this recording the two retention clauses are never withdrawn.
    // Once both have appeared, a late publication of just the first must
    // not erase the second while the planting verb is still being resolved.
    const twoKept = (f) => key('keep-water')(f) && key('keep-trees')(f)
    const keptIndex = decision.findIndex((s) => twoKept(s[side]))
    const lostRows = []
    for (const s of keptIndex < 0 ? [] : decision.slice(keptIndex)) {
      const f = s[side]
      const lines = f.publishedLines || []
      if (lines.length === 3 && /补种/u.test(lines[2])) break
      if (!twoKept(f) && !(lines.some((l) => /保留.*河涌/u.test(l)) && lines.some((l) => /保留.*红树/u.test(l))))
        lostRows.push(absolute(s))
    }
    brief[side] = {
      main: summarize(body, side),
      all: summarize(timing.units, side),
      camera: visibleCamera(run.samples, side, run.start),
      captionConflicts: run.samples.some((s) => 'captionPhase' in s[side])
        ? run.samples.filter((s) => s[side].captionConflict).map((s) => [absolute(s), s[side].captionConflict]) : null,
      firstCanopyMs: loss.filter((s) => s[side].canopy).map(absolute)[0] ?? null,
      prematureCanopyLossMs: loss.filter((s) => s[side].canopy && (s[side].tilt || s[side].felled)).map(absolute),
      passages: Object.fromEntries([['loss', 374000, 418600], ['promise', 484000, 509600]]
        .map(([key, lo, hi]) => [key, summarize(body.filter((u) => u.endMs >= lo && u.endMs < hi), side)])),
      overlappingLegendMs: run.samples.some((s) => 'overlappingLegends' in s[side])
        ? run.samples.filter((s) => s[side].overlappingLegends).map(absolute) : null,
      visibleNotices: run.samples.filter((s) => s[side].noticeVisible).length,
      noticeOverlapMs: run.samples.filter((s) => s[side].noticeOverlap).map(absolute),
      lossSamples: loss.length,
      promiseSamples: promise.length,
      stumpsWithPlan: promise.filter((s) => s[side].flag && s[side].felled).length,
      seedlingsDuringPromise: promise.filter((s) => s[side].sapling).length,
      planFlags: promise.filter((s) => s[side].flag).length,
      firstStakeMs: promise.filter((s) => s[side].staking).map(absolute)[0] ?? null,
      firstEndingMs: run.samples.filter((s) => s[side].ending).map(absolute)[0] ?? null,
      handoffChecks: decision.filter((s) => s[side].flagHandoff != null).length,
      flagDropsMs: decision.filter((s) => s[side].flagHandoff < .98).map(absolute),
      fullyDamaged: loss.filter((s) => s[side].felled &&
        ['site', 'water', 'trees'].every((part) => s[side].plate?.[part] === 'damaged')).length,
      finalLossMs: formalLoss.filter((s) =>
        s[side].plate.site === 'damaged' && /(?:七百|700)亩红树.*砍/u.test(s[side].point || '')).map(absolute)[0] ?? null,
      interruptedFillMs: duringFill.filter((s) => !s[side].silt).map(absolute),
      lostRetentionRowsMs: lostRows,
      publishedLines: { loss: lossLines || null, promise: promiseLines || null },
      redrawDuringReturnMs: returnVisits.filter((s) => s[side].plate.enter === 'true').map(absolute),
      missingBankMs: formalLoss.filter((s) => s[side].plate.site !== 'damaged').map(absolute),
      shorelineRevisits: returnVisits.length,
      lostDamageMs: missingDamage.map(absolute),
      regrowthBeforeCommitment: returnVisits.filter((s) => s[side].sapling).map(absolute),
      finalPlanMs: decision.filter((s) =>
        s[side].flag && s[side].scene?.node && s[side].plate?.plan === 'plant' &&
        /补种(?:七百|700)亩红树/u.test(s[side].point || '')).map(absolute)[0] ?? null,
      actions: phases,
    }
  }
  writeFileSync(file.replace(/-listen\.json$/, '-audit.json'), JSON.stringify(brief, null, 2) + '\n')
  console.log(
    run.kind,
    brief.audience.main,
    brief.audience.actions.map((e) => [e.keyword, e.actionDelayMs]),
  )
  assert.equal(brief.warnings, brief.captionReviews.length)
  if (brief.warnings) console.warn('需人工复核被拦截的字幕区间', brief.captionReviews)
  for (const side of ['presenter', 'audience']) {
    assert.deepEqual(brief[side].noticeOverlapMs, [], side + ' 状态提示压住字幕或投影控制')
    if (brief[side].captionConflicts)
      assert.deepEqual(brief[side].captionConflicts, [], side + ' 字幕越界或与画面重叠')
    assert.deepEqual(brief[side].prematureCanopyLossMs, [], side + ' 仅描树冠阶段不应倒树')
    if (side === 'audience') assert.equal(brief[side].visibleNotices, 0, '讲者提示泄露到投影')
    if (brief[side].overlappingLegendMs)
      assert.deepEqual(brief[side].overlappingLegendMs, [], side + ' 图注交接时叠字')
    if (inLoss) assert.ok(brief[side].lossSamples, side + ' 缺少受损时段采样')
    if (inPromise) {
      assert.ok(brief[side].promiseSamples, side + ' 缺少承诺时段采样')
      assert.equal(brief[side].seedlingsDuringPromise, 0)
      assert.ok(brief[side].planFlags, side + ' 未观察到补种计划旗')
    }
    if (inLoss && inPromise) {
      const report = brief[side]
      for (const action of report.actions) {
        assert.ok(Number.isFinite(action.visibleMs), side + ' 缺少动作 ' + action.keyword)
        if ('highlightMs' in action) assert.ok(Number.isFinite(action.highlightMs), side + ' 缺少高亮 ' + action.keyword)
      }
      assert.ok(report.fullyDamaged > 0, side + ' 受损场景缺少完整变化')
      assert.equal(report.interruptedFillMs.length, 0, side + ' 填土后、砍伐前跳回了旧画面')
      assert.deepEqual(report.lostRetentionRowsMs, [], side + ' 未改口时保留河涌或红树条目消失')
      assert.equal(report.redrawDuringReturnMs.length, 0, side + ' 回访时重新绘制了整片地形')
      assert.equal(report.missingBankMs.length, 0, side + ' 正式卡承接时岸地提前复绿')
      assert.ok(report.finalLossMs, side + ' 正式卡缺少完整受损状态或砍伐面积')
      assert.ok(report.finalPlanMs, side + ' 缺少正式补种承诺或补种面积')
      if (run.samples.some((s) => 'publishedLines' in s[side])) {
        assert.ok(report.publishedLines.loss, side + ' 受损正式卡三行未完整呈现')
        assert.ok(report.publishedLines.promise, side + ' 保留和补种未在正式卡同时呈现')
      }
      assert.equal(report.stumpsWithPlan, report.planFlags, side + ' 补种标记出现时树桩消失')
      assert.deepEqual(report.flagDropsMs, [], side + ' 正式卡交接中补种标记回落')
      assert.deepEqual(report.lostDamageMs, [], side + ' 回到同一地点时受损状态丢失')
      assert.deepEqual(report.regrowthBeforeCommitment, [], side + ' 留存或计划被画成已补种')
    }
  }
}

assert.ok(process.argv.length > 2, '先运行 measure-listen.py，然后传入一个或多个 *-listen.json 文件')
for (const file of process.argv.slice(2)) audit(file)
