'use strict'
globalThis.StudyReport = (() => {
  const F = globalThis.FieldStudy,
    B = globalThis.BlindStudy
  const { check, text, unique, id, shuffled, packet, level } = F
  const pick = (row, names) => Object.fromEntries(names.map((k) => [k, row[k]]))
  const count = (rows, fn) => rows.filter(fn).length
  const median = (values) => {
    const a = values.slice().sort((x, y) => x - y),
      k = a.length >> 1
    return a.length ? (a.length % 2 ? a[k] : (a[k - 1] + a[k]) / 2) : null
  }
  const marks = (review, file, excluded = []) => {
    check(
      file?.type === 'grades' &&
        file.format === 29 &&
        file.simulation === false &&
        file.study === review.study &&
        file.group === review.group,
      '请载入匹配的独立盲评结果。',
    )
    check(
      file.blinded === true && id(file.rater) && !excluded.includes(file.rater),
      '盲评人须独立于参与者和原声标注人员。',
    )
    check(
      file.marks?.length === review.items.length && unique(file.marks.map((r) => r.key)),
      '盲评分数有重复或漏项。',
    )
    const all = new Map(file.marks.map((r) => [r.key, r]))
    for (const item of review.items) {
      const row = all.get(item.key)
      check(
        row && F.checks[file.group].every((k) => typeof row[k] === 'boolean'),
        '盲评尚有未判项，请保留原卷并完成裁决。',
      )
    }
    return all
  }
  function entries(h, answers) {
    F.verifyAnswers(h, answers)
    return answers.flatMap((a) =>
      a.rows.map((row, i) => {
        const seat = h.schedule.find((p) => p.token === a.token)
        const trial = seat.trials[i]
        return { row, trial, material: h.m.media[trial.index], code: seat.person }
      }),
    )
  }
  function review(h, answers) {
    const g = h.m.group
    check(F.checks[g], '此组无需另行盲评。')
    const items = entries(h, answers).map(({ row, trial, material: r }) => ({
      key: trial.grade,
      rubric: r.rubric,
      response: pick(row, g === 'intro' ? ['explanation'] : F.fields[g]),
    }))
    check(items.length, '暂无完整试次可评。')
    return packet(h, 'review', { items: shuffled(items) })
  }
  function crossReview(h, files) {
    B.validatePlan(h)
    check(h.simulation === false, '不接受演练资料。')
    const blind = B.blindAnswers(
      h,
      files.filter((f) => f.type === 'answers'),
    )
    return packet(h, 'review', {
      group: 'cross',
      items: shuffled(blind.tests.map((t) => ({ key: t.id, rubric: t.rubric, response: t.answers }))),
    })
  }
  function crossGate(old, next, stale) {
    const delta = { main: next.main - old.main, evidence: next.evidence - old.evidence }
    const impossible = Math.max(12 - old.main, 12 - old.evidence) < 2
    const baseTopic = next.topic >= 10 && next.evidence >= 10
    const baseProgress =
      Math.min(delta.main, delta.evidence) >= 0 &&
      Math.max(delta.main, delta.evidence) >= 2 &&
      next.attribution <= old.attribution &&
      stale === 0
    return {
      delta,
      conflict: impossible ? '两道题均无增加两人的空间，原增量要求仍生效，须保留冲突。' : null,
      '12b': !baseTopic
        ? '未达到'
        : next.topic >= 11 && next.evidence >= 11
          ? '最低已达，理想需独立检查分类弱点'
          : '达到最低',
      '12c': level(
        baseProgress,
        next.main >= 11 && next.evidence >= 11 && next.correction >= 11 && !next.attribution,
      ),
    }
  }
  function crossReport(h, files) {
    const extra = crossReview(h, files)
    const get = (type, n = 1) => {
      const list = files.filter((f) => f.type === type)
      check(list.length === n, '数量不符，请核对 ' + type + ' 文件。')
      return n === 1 ? list[0] : list
    }
    const responses = get('answers', 12),
      scores = get('scores'),
      labels = get('labels', 2),
      verdict = get('verdict')
    const pipeline = B.evaluate(h, [...labels, verdict, ...responses, scores])
    const gold = pipeline.checks.find((c) => c.name === '标注与裁决')
    check(gold?.state === '通过', '先按 01 号计划核验四场、双标注和第三人裁决。' + (gold?.reason || ''))
    const excluded = [...labels.map((l) => l.rater), verdict.rater, ...h.schedule.map((v) => v.viewer)]
    check(!excluded.includes(scores.rater), '问答盲评须独立于答题和标注。')
    const corrections = marks(extra, get('grades'), excluded)
    const summary = B.scoreViewers(h, responses, scores)
    const trials = h.schedule.flatMap((s) => s.trials)
    const details = trials.map((t) => {
      const e = corrections.get(t.id)
      return {
        trial: t.id,
        condition: t.version,
        category: h.scenes.find((s) => s.id === t.scene).category,
        marks: scores.rows.find((r) => r.id === t.id).marks,
        oldNumber: e.oldNumber,
        oldEvidence: e.oldEvidence,
      }
    })
    const byGroup = {}
    for (const s of h.scenes)
      for (const v of ['old', 'next']) {
        const group = details.filter((r) => r.condition === v && r.category === s.category)
        byGroup[s.category + ' ' + v] = {
          n: group.length,
          ...Object.fromEntries(
            Object.keys(B.questions).map((k) => [k, count(group, (r) => r.marks[k] === '正确')]),
          ),
        }
      }
    const stale = (v) => count(details, (r) => r.condition === v && (r.oldNumber || r.oldEvidence))
    return packet(h, 'report', {
      group: 'cross',
      version: h.version,
      baseline: h.baseline,
      summary,
      byGroup,
      stale: { old: stale('old'), next: stale('next') },
      details,
      gold,
      ...crossGate(summary.old, summary.next, stale('next')),
      note: '小样本仅供试用判断。12b 理想条件仍需按四类独立检查。完整语义与计时报告需在正式交叉入口另行导入观察记录。',
    })
  }
  function preferenceStats(votes, long, adverse, completed) {
    const short = votes.filter((v) => v.choice !== 'skip'),
      n = short.length,
      better = count(short, (v) => v.choice === 'next')
    const before = long.filter((x) => x.condition === 'old').map((x) => x.after - x.before)
    const after = long.filter((x) => x.condition === 'next').map((x) => x.after - x.before)
    const comparison = { old: median(before), next: median(after) }
    const judge = completed && n >= 20 && before.length >= 5 && after.length === before.length
    return {
      n,
      better,
      old: count(short, (v) => v.choice === 'old'),
      ties: count(short, (v) => v.choice === 'tie'),
      skipped: count(votes, (v) => v.choice === 'skip'),
      skipPeople: new Set(votes.filter((v) => v.choice === 'skip').map((v) => v.code)).size,
      rate: n ? better / n : null,
      fatigue: comparison,
      adverse,
      status: !judge
        ? '未测完整，保留中止和缺答'
        : level(better / n >= 0.7, better / n >= 0.85 && comparison.next <= comparison.old && !adverse),
    }
  }
  function report(h, answers, grades) {
    const g = h.m.group,
      rows = entries(h, answers)
    const exits = answers.filter((a) => a.exit).map((a) => ({ token: a.token, ...a.exit }))
    const attendees = answers.length,
      completed = !exits.length
    const out = packet(h, 'report', {
      version: h.m.candidate,
      baseline: h.m.baseline,
      attendees,
      exits,
      opportunities: h.schedule.reduce((s, r) => s + r.trials.length, 0),
      finished: rows.length,
    })
    if (g === 'preference') {
      const votes = [],
        long = []
      for (const { row: r, trial: t, material, code } of rows) {
        const positions = t.reverse ? ['next', 'old'] : ['old', 'next']
        if (material.topic === '长讲') {
          r.views.forEach((v, i) =>
            long.push({
              code,
              condition: positions[i],
              before: v.before,
              after: v.after,
              elapsedMs: v.timing.viewedMs,
            }),
          )
        } else {
          const choice = r.vote === 'first' ? positions[0] : r.vote === 'second' ? positions[1] : r.vote
          votes.push({
            code,
            topic: material.topic,
            choice,
            reason: r.reason,
            views: r.views.map((v, i) => ({ condition: positions[i], ...pick(v, F.fields.preference) })),
          })
        }
      }
      return {
        ...out,
        '12d': preferenceStats(
          votes,
          long,
          count(exits, (e) => e.discomfort),
          completed,
        ),
        votes,
        long,
      }
    }
    if (!rows.length) return { ...out, status: '无完整试次，保留退出记录' }
    const byGrade = marks(review(h, answers), grades, h.m.roster)
    const graded = rows.map((r) => ({ ...r, mark: byGrade.get(r.trial.grade) }))
    const status = (base, ideal) => (completed ? level(base, ideal) : '试次不完整，保留中止记录')
    if (g === 'intro') {
      const tasks = graded.map(({ row: r, mark: m, code }) => {
        const times = [r.importMs, r.explainedMs, r.startedMs]
        const finish = times.every(F.elapsed) ? Math.max(...times) : null
        const core = finish !== null && r.unguided && r.success && m.scope && m.recipients
        return {
          code,
          ms: finish,
          accountSetupMs: r.accountSetup,
          base: core && finish <= 90000,
          ideal: core && finish <= 60000 && r.locked && r.removed && r.resumed,
        }
      })
      const base = count(tasks, (t) => t.base),
        ideal = count(tasks, (t) => t.ideal)
      return { ...out, '01e': status(base >= 9, ideal === 10), base, ideal, tasks }
    }
    if (g === 'change') {
      const details = h.m.media.map((r, i) => {
        const group = graded.filter((x) => x.trial.index === i)
        const recognized = count(group, (x) => x.mark.subject && x.mark.change)
        const meaning = count(group, (x) => x.mark.meaning && x.mark.change && x.mark.subject)
        const recall = count(group, (x) => x.row.found && x.mark.current && x.mark.previous)
        return {
          material: r.material,
          kind: r.kind,
          recognized,
          meaning,
          recall,
          n: attendees,
          retrieval: group.map((x) => ({
            code: x.code,
            currentMs: x.row.searchMs,
            previousMs: x.row.previousMs,
            success: x.row.found && x.mark.current && x.mark.previous,
          })),
        }
      })
      const auto = details.filter((r) => r.kind === '自动')
      const gap = auto.map((a) => {
        const reference = details.find((r) => r.kind === '人工参照' && r.material === a.material)
        return {
          material: a.material,
          delta: reference
            ? {
                recognized: a.recognized - reference.recognized,
                meaning: a.meaning - reference.meaning,
                recall: a.recall - reference.recall,
              }
            : null,
        }
      })
      return {
        ...out,
        '12a': status(
          auto.every((r) => r.recognized / attendees >= 0.8),
          auto.every((r) => r.meaning === attendees) && gap.every((r) => r.delta),
        ),
        '08b概览': status(
          auto.every((r) => r.recall / attendees >= 0.8),
          auto.every((r) => r.recall === attendees),
        ),
        details,
        gap,
        note: '人工参照单列。未同源配对项不能推算差距，艺术差别须独立审阅。',
      }
    }
    if (g === 'room') {
      const details = h.m.rounds.flatMap((set, round) =>
        h.m.media.map((r, index) => {
          const group = graded.filter((x) => x.trial.index === index && x.trial.round === round)
          const [left, top, right, bottom] = r.target
          const trials = group.map(({ row: v, mark: m, code }) => {
            const point =
              v.click &&
              v.pointMs <= 5000 &&
              v.click[0] >= left &&
              v.click[0] <= right &&
              v.click[1] >= top &&
              v.click[1] <= bottom
            const explain = v.explainMs !== null && v.explainMs <= 10000 && m.explain
            return {
              code,
              physical: v.physical,
              ms: [v.pointMs, v.explainMs],
              point: !!point,
              explain,
              recognized: !!point && explain,
              old: m.oldNumber || m.oldEvidence,
              detail: m.words && m.direction && m.units,
            }
          })
          return {
            material: r.material,
            mode: r.mode,
            round,
            set,
            trials,
            n: attendees,
            correct: count(trials, (t) => t.recognized),
            misread: count(trials, (t) => t.old),
            complete: count(trials, (t) => t.detail && t.recognized),
          }
        }),
      )
      const changed = h.m.roster.every((code) =>
        F.aspectChange(graded.filter((x) => x.code === code).map((x) => x.row.physical)),
      )
      return {
        ...out,
        '12e': status(
          details.every((r) => r.correct / attendees >= 0.8 && !r.misread),
          changed && details.every((r) => r.complete === attendees),
        ),
        details,
      }
    }
    const groups = [...new Set(h.m.media.map((r) => r.topic))].map((topic) => {
      const list = graded.filter((r) => r.material.topic === topic)
      return {
        topic,
        correct: count(list, (r) => r.mark.meaning),
        n: h.m.media.filter((r) => r.topic === topic).length * attendees,
      }
    })
    const correct = count(graded, (r) => r.mark.meaning)
    const themes = [...new Set(h.m.media.flatMap((r) => r.themes || []))].map((topic) => {
      const includes = (r) => r.themes?.includes(topic)
      const list = graded.filter((r) => includes(r.material))
      return {
        topic,
        correct: count(list, (r) => r.mark.meaning),
        n: h.m.media.filter(includes).length * attendees,
      }
    })
    return {
      ...out,
      '07c无字含义': status(
        correct / out.opportunities >= 0.85,
        themes.length >= 6 && themes.every((g) => g.correct / g.n >= 0.95),
      ),
      correct,
      groups,
      themes,
      note: '同一图形在多个题材重复使用时，主题分组可以交叉。分组只查共用资产识读，不能相加为独立答卷或替代完整语境的归属检查。',
    }
  }
  return Object.freeze({ review, crossReview, report, crossReport, crossGate, preferenceStats, marks })
})()
