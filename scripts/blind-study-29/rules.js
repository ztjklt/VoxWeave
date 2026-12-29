// Readable via file://. Only the coordinator retains allocation, media
// names, grading keys and the anonymous enrolment register.
'use strict'
globalThis.FieldStudy = (() => {
  const groups = {
    change: '主体与变化',
    preference: '观看偏好与疲劳',
    room: '后排读图',
    intro: '初次开讲',
    icons: '无字小画',
  }
  const topics = ['实物操作', '抽象解释', '数据比较', '随口聊天']
  const fields = {
    change: ['silent', 'sound', 'action', 'current', 'previous'],
    preference: ['clarity', 'rhythm', 'texture', 'fatigue'],
    room: ['explain', 'words', 'direction', 'units'],
    intro: ['explanation', 'accountSetup', 'startedMs', 'importMs', 'explainedMs'],
    icons: ['meaning'],
  }
  const checks = {
    change: ['subject', 'change', 'meaning', 'current', 'previous'],
    room: ['explain', 'words', 'direction', 'units', 'oldNumber', 'oldEvidence'],
    icons: ['meaning'],
    intro: ['recipients', 'scope'],
    cross: ['oldNumber', 'oldEvidence'],
  }
  const groupSize = (group) => (group === 'intro' ? 10 : 5)
  const positive = (n) => Number.isFinite(n) && n > 0
  const elapsed = (n) => Number.isSafeInteger(n) && n >= 0
  const id = (n) => typeof n === 'string' && /^[a-z0-9_-]{3,64}$/iu.test(n)
  const text = (n) => typeof n === 'string' && n.trim().length > 0 && n.length <= 4096
  const unique = (list) => new Set(list).size === list.length
  const check = (ok, why) => {
    if (!ok) throw Error(why)
  }
  const score = (n) => Number.isInteger(n) && n >= 1 && n <= 5
  const level = (base, ideal) => (base ? (ideal ? '达到理想' : '达到最低') : '未达到')
  const empty = (n) => Array.from({ length: n }, () => '')
  const blank = (group) => {
    check(Object.hasOwn(groups, group), '请选择一种试验。')
    const base = {
      format: 29,
      type: 'setup',
      group,
      simulation: false,
      frozenAt: '',
      candidate: '',
      baseline: '',
      method: '',
      device: '',
      budget: '',
      keepStill: '',
      roster: empty(groupSize(group)),
      permissions: {
        enrolled: false,
        playback: false,
        independent: false,
        originalSound: false,
        filesInspected: false,
        unseen: false,
        localOnly: true,
      },
      media: [],
      volume: 1,
    }
    if (group === 'change')
      base.media = ['自动', '人工参照'].map((kind) => ({
        kind,
        material: '',
        clip: '',
        map: '',
        audio: '',
        rubric: '',
        returnPrompt: '',
      }))
    if (group === 'preference')
      base.media = [...topics, '长讲'].map((topic) => ({
        topic,
        old: '',
        next: '',
        audio: '',
        ...(topic === '长讲' ? { approxTenMinutes: false } : {}),
      }))
    if (group === 'room') {
      base.media = ['自动定位', '手动框选'].map((mode) => ({
        mode,
        material: '',
        image: '',
        target: [],
        prompt: '',
        rubric: '',
      }))
      base.rounds = [1, 2].map(() => ({
        lighting: '',
        seat: '',
        screenWidthCm: null,
        screenHeightCm: null,
        distanceM: null,
        lux: null,
        aspect: '',
      }))
    }
    if (group === 'intro') {
      base.media = [{ archive: '', rubric: '' }]
      base.accountReady = false
    }
    if (group === 'icons') base.media = [{ image: '', rubric: '', topic: '' }]
    return base
  }
  const pathsFor = {
    change: ['clip', 'audio', 'map'],
    preference: ['old', 'next', 'audio'],
    room: ['image'],
    intro: ['archive'],
    icons: ['image'],
  }
  const paths = (m) => [...new Set(m.media.flatMap((r) => pathsFor[m.group].map((k) => r[k])))]
  const goodBox = (b) =>
    Array.isArray(b) &&
    b.length === 4 &&
    b.every((v) => Number.isFinite(v) && v >= 0 && v <= 1) &&
    b[0] < b[2] &&
    b[1] < b[3]
  const roomReady = (r) =>
    ['lighting', 'seat', 'aspect'].every((k) => text(r[k])) &&
    ['screenWidthCm', 'screenHeightCm', 'distanceM'].every((k) => positive(r[k])) &&
    Number.isFinite(r.lux) &&
    r.lux >= 0
  function validate(m) {
    check(
      m?.format === 29 && m.type === 'setup' && m.simulation === false && Object.hasOwn(groups, m.group),
      '请选择第 29 号正式试验清单。',
    )
    check(
      Number.isFinite(Date.parse(m.frozenAt)) && Date.parse(m.frozenAt) <= Date.now(),
      '请填写实际冻结日期及时间。',
    )
    check(
      ['candidate', 'baseline', 'method', 'device', 'keepStill', 'budget'].every((k) => text(m[k])) &&
        m.candidate !== m.baseline,
      '请填写不同的版本、程序、设备、预算和不应动作的条件。',
    )
    check(
      m.volume > 0 && m.volume <= 1 && typeof m.volume === 'number',
      '请选择统一的播放音量，范围为 0 至 1。',
    )
    const required = ['enrolled', 'playback', 'independent', 'unseen', 'filesInspected', 'localOnly']
    if (['preference', 'change'].includes(m.group)) required.push('originalSound')
    check(
      required.every((k) => m.permissions?.[k] === true),
      '入组、现场使用、文件去标记、分组隔离或原声许可尚未确认。',
    )
    check(
      Array.isArray(m.roster) &&
        m.roster.length >= groupSize(m.group) &&
        m.roster.every(id) &&
        unique(m.roster) &&
        (m.group !== 'intro' || m.roster.length === 10),
      '请填写规定人数的不重复匿名登记码，请勿写姓名。',
    )
    check(
      Array.isArray(m.media) &&
        m.media.length > 0 &&
        m.media.every((r) => r && pathsFor[m.group].every((k) => text(r[k]) && !/[\\/]/u.test(r[k]))),
      '只填写本地文件名，每个位置都需要材料。',
    )
    const { media, group } = m
    if (group === 'change') {
      check(
        media.every(
          (r) =>
            ['自动', '人工参照'].includes(r.kind) &&
            text(r.material) &&
            text(r.rubric) &&
            text(r.returnPrompt),
        ) &&
          ['自动', '人工参照'].every((k) => media.some((r) => r.kind === k)) &&
          unique(media.map((r) => r.clip)),
        '需要自动和人工参照两类画面、同源音轨、全图、回访问题和预写答案。',
      )
      check(
        media.every((r) => media.filter((s) => s.material === r.material).every((s) => s.audio === r.audio)),
        '同一材料请使用同一条原声音轨。',
      )
    }
    if (group === 'preference') {
      check(
        media.find((r) => r.topic === '长讲')?.approxTenMinutes === true,
        '请由主持人确认长讲为计划要求的约十分钟。',
      )
      check(
        media.length === 5 &&
          [...topics, '长讲'].every((t) => media.some((r) => r.topic === t)) &&
          paths(m).length === 15,
        '需要四类各一组及一组长讲。每组用两份录像和一条同源声音。',
      )
    }
    if (group === 'room') {
      check(
        Array.isArray(m.rounds) && m.rounds.length && m.rounds.every(roomReady),
        '请记录照度、座位、屏幕实际宽高、比例和后排距离。',
      )
      check(
        media.every(
          (r) =>
            text(r.rubric) &&
            text(r.material) &&
            text(r.prompt) &&
            goodBox(r.target) &&
            ['自动定位', '手动框选'].every((x) =>
              media.some((q) => q.material === r.material && q.mode === x),
            ),
        ) &&
          unique(media.map((r) => r.material + '/' + r.mode)) &&
          media.every((r) => ['自动定位', '手动框选'].includes(r.mode)),
        '每个画面均需预先填写匿名问题、答案和归一化目标框，分别提供自动定位与手动框选。',
      )
    }
    if (group === 'intro')
      check(
        media.length === 1 && text(media[0].rubric) && m.accountReady === true,
        '需事先配置测试账号、统一小包和授权答案。',
      )
    if (group === 'icons')
      check(
        media.every(
          (r) =>
            text(r.rubric) &&
            text(r.topic) &&
            (!r.themes || (Array.isArray(r.themes) && r.themes.every(text) && unique(r.themes))),
        ) &&
          unique(paths(m)) &&
          paths(m).length === media.length,
        '请逐张填写小画、题材和可接受解释。',
      )
    return m
  }
  const randomCode = () => crypto.randomUUID().replaceAll('-', '')
  function shuffled(list) {
    const a = [...list]
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor((crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296) * (i + 1))
      const t = a[i]
      a[i] = a[j]
      a[j] = t
    }
    return a
  }
  const aspectChange = (rounds) =>
    rounds.some((a) => rounds.some((b) => a.lux !== b.lux && a.seat !== b.seat && a.lighting !== b.lighting))
  function freeze(setup, fingerprints) {
    const m = validate(setup)
    check(
      paths(m).every((n) => /^[a-f0-9]{64}$/u.test(fingerprints[n])),
      '请为清单中的每个文件加载原件。',
    )
    if (m.group === 'preference')
      check(unique(paths(m).map((n) => fingerprints[n])), '两版录像及各场音轨应分别装入，文件内容有重复。')
    const study = randomCode(),
      order = shuffled([0, 1, 2, 3]),
      flip = shuffled([0, 1])[0]
    const schedule = shuffled(m.roster).map((person, i) => {
      const entry = ({ index, reverse, round }) => ({
        ticket: randomCode(),
        grade: randomCode(),
        index,
        reverse,
        round,
      })
      const list = m.media.map((r, index) => index)
      let trials
      if (m.group === 'preference') {
        const entries = shuffled(topics.map((t) => list.find((j) => m.media[j].topic === t)))
        entries.push(list.find((j) => m.media[j].topic === '长讲'))
        trials = entries.map((index) => {
          const slot = topics.indexOf(m.media[index].topic)
          return entry({ index, reverse: !!((i + flip + (slot < 0 ? 0 : order[slot])) % 2) })
        })
      } else if (m.group === 'room') {
        trials = m.rounds.flatMap((r, round) => shuffled(list).map((index) => entry({ index, round })))
      } else trials = shuffled(list).map((index) => entry({ index }))
      return { person, token: randomCode(), trials }
    })
    return { format: 29, type: 'host', study, simulation: false, m, fingerprints, schedule }
  }
  function verifyHost(h) {
    check(
      h?.format === 29 && h.type === 'host' && h.simulation === false && id(h.study),
      '请装入本组正式主持文件。',
    )
    const m = validate(h.m),
      risks = [],
      tickets = []
    check(
      Array.isArray(h.schedule) &&
        h.schedule.length === m.roster.length &&
        unique(h.schedule.map((x) => x.person)) &&
        unique(h.schedule.map((x) => x.token)),
      '主持分配人数或编号不符。',
    )
    for (const seat of h.schedule) {
      check(
        m.roster.includes(seat.person) &&
          id(seat.token) &&
          seat.trials?.length === m.media.length * (m.rounds?.length || 1),
        '试次数与清单不符。',
      )
      const keys = seat.trials.map((t) => {
        check(Number.isInteger(t.index) && m.media[t.index] && id(t.ticket) && id(t.grade), '发现无效试次。')
        if (m.group === 'room') check(Number.isInteger(t.round) && m.rounds[t.round], '场次缺少照度或座位。')
        if (m.group === 'preference') check(typeof t.reverse === 'boolean', '缺匿名顺序。')
        tickets.push(t.ticket, t.grade)
        return t.index + '/' + (m.group === 'room' ? t.round : '')
      })
      check(unique(keys), '重复分配试次。')
      if (m.group === 'preference') {
        const short = seat.trials.filter((t) => m.media[t.index].topic !== '长讲')
        check(
          short.filter((t) => t.reverse).length === 2 &&
            seat.trials.at(-1).index === m.media.findIndex((x) => x.topic === '长讲'),
          '同一人所见次序不均衡。',
        )
      }
    }
    check(unique(tickets), '试次代号重复。')
    if (m.group === 'preference')
      for (let j = 0; j < m.media.length; j++) {
        const reverse = h.schedule.filter((s) => s.trials.find((t) => t.index === j).reverse).length
        if (Math.abs(reverse * 2 - h.schedule.length) > 1) risks.push(j)
      }
    check(!risks.length, '同一组材料呈现次序失衡。')
    check(
      paths(m).every((n) => /^[a-f0-9]{64}$/u.test(h.fingerprints?.[n])),
      '缺少材料指纹。',
    )
    return h
  }
  // Export only the fields required for this viewer's task. No manifest,
  // sequence key, answer, source file name or enrolment code crosses over.
  function task(host, seat) {
    verifyHost(host)
    check(host.schedule.includes(seat), '这份试验没有此席位。')
    const { m } = host,
      key = (n) => host.fingerprints[n]
    const trials = seat.trials.map((t) => {
      const r = m.media[t.index],
        ticket = t.ticket
      if (m.group === 'change')
        return { ticket, clip: key(r.clip), audio: key(r.audio), map: key(r.map), prompt: r.returnPrompt }
      if (m.group === 'preference')
        return {
          ticket,
          long: r.topic === '长讲',
          clips: (t.reverse ? [r.next, r.old] : [r.old, r.next]).map(key),
          audio: key(r.audio),
        }
      if (m.group === 'room') return { ticket, round: t.round, image: key(r.image), prompt: r.prompt }
      if (m.group === 'icons') return { ticket, image: key(r.image) }
      return { ticket, archive: key(r.archive) }
    })
    return {
      format: 29,
      type: 'task',
      simulation: false,
      group: m.group,
      study: host.study,
      token: seat.token,
      volume: m.volume,
      trials,
    }
  }
  const packet = (t, type, extra) => ({
    format: 29,
    study: t.study,
    group: t.m?.group || t.group,
    type,
    simulation: false,
    ...extra,
  })
  const findSeat = (h, a) => h.schedule.find((s) => s.token === a.token)
  const validFields = (row, names) => names.every((n) => text(row[n]))
  const validTiming = (t) =>
    t?.valid === true &&
    positive(t.expectedMs) &&
    positive(t.viewedMs) &&
    positive(t.wallMs) &&
    Math.abs(t.viewedMs - t.expectedMs) <= 500 &&
    Math.abs(t.wallMs - t.expectedMs) <= 900 &&
    t.maxDriftMs >= 0 &&
    t.maxDriftMs <= 350 &&
    Number.isFinite(t.maxDriftMs)
  function validRecord(group, r, trial) {
    check(r?.ticket === trial.ticket, '作答编号或顺序不符。')
    if (group === 'change') {
      check(
        validFields(r, fields.change) &&
          typeof r.found === 'boolean' &&
          elapsed(r.searchMs) &&
          elapsed(r.previousMs) &&
          r.previousMs >= r.searchMs,
        '需先回答静音与同源声音问题，再记录两项全图查找时长。',
      )
      check(
        validTiming(r.silentTiming) &&
          validTiming(r.soundTiming) &&
          r.silentTiming.expectedMs === r.soundTiming.expectedMs,
        '静音和有声两遍需完整播放同一画面。',
      )
    }
    if (group === 'icons') check(text(r.meaning), '请填写所见含义，没认出也请如实记录。')
    if (group === 'preference') {
      check(
        Array.isArray(r.views) &&
          r.views.length === 2 &&
          r.views.every((v) => validTiming(v.timing)) &&
          Math.abs(r.views[0].timing.expectedMs - r.views[1].timing.expectedMs) <= 100,
        '两段录像必须等长、同源且完整观看。',
      )
      if (trial.long) {
        check(
          r.views.every((v) => score(v.before) && score(v.after)),
          '长讲两段分别记录观看前、后疲劳。',
        )
      } else {
        check(
          ['first', 'second', 'tie', 'skip'].includes(r.vote) && text(r.reason),
          '请记录偏好、平局或弃答原因。',
        )
        check(
          r.views.every((v) => fields.preference.every((k) => score(v[k]))),
          '请逐段填写可读性、节奏、质感及疲劳。',
        )
      }
    }
    if (group === 'room') {
      check(
        r.observed === true &&
          text(r.method) &&
          r.observedMs >= 10000 &&
          r.observedMs < 11000 &&
          roomReady(r.physical),
        '需现场记录真实照度、座位、比例、屏幕与后排距离，并完整呈现 10 秒。',
      )
      const point =
        r.click === null ||
        (Array.isArray(r.click) &&
          r.click.length === 2 &&
          r.click.every((x) => Number.isFinite(x) && x >= 0 && x <= 1))
      check(
        point &&
          ((r.click === null && r.pointMs === null) ||
            (r.click !== null && elapsed(r.pointMs) && r.pointMs <= 5000)) &&
          (r.explainMs === null || (elapsed(r.explainMs) && r.explainMs <= 10000)) &&
          validFields(r, fields.room),
        '请记录指认、复述及原话，未答请保留未答记录。',
      )
    }
    if (group === 'intro') {
      check(
        text(r.explanation) &&
          elapsed(r.accountSetup) &&
          ['importMs', 'explainedMs', 'startedMs'].every((k) => r[k] === null || elapsed(r[k])) &&
          ['unguided', 'locked', 'removed', 'resumed', 'success'].every((k) => typeof r[k] === 'boolean'),
        '请逐项填入开讲实测，未做的步骤保留未完成。',
      )
      if (r.success) check(elapsed(r.startedMs), '开讲成功需有时间。')
    }
    return r
  }
  function verifyAnswers(h, files, complete = true) {
    verifyHost(h)
    const seen = new Set()
    for (const a of files) {
      const seat = findSeat(h, a)
      check(
        a.format === 29 &&
          a.type === 'answer' &&
          a.simulation === false &&
          a.study === h.study &&
          a.group === h.m.group &&
          seat &&
          !seen.has(seat.token),
        '答卷重复、试验不同或编号不正确。',
      )
      seen.add(seat.token)
      check(
        a.agreed === true && a.independent === true && Array.isArray(a.rows),
        '答卷缺少独立参与和同意记录。',
      )
      const taskTrial = task(h, seat).trials
      check(a.rows.length <= taskTrial.length, '答卷含未知题目。')
      a.rows.forEach((r, i) => validRecord(a.group, r, taskTrial[i]))
      if (a.exit)
        check(
          text(a.exit.reason) && elapsed(a.exit.ms) && typeof a.exit.discomfort === 'boolean',
          '中止需保留原因、时间和不适情况。',
        )
      else check(a.rows.length === taskTrial.length, '有漏题。无法继续请保留中止记录。')
    }
    if (complete) check(seen.size === h.schedule.length, '实际答卷尚未收齐。')
    return files
  }
  const api = {
    groups,
    topics,
    fields,
    checks,
    blank,
    validate,
    freeze,
    verifyHost,
    task,
    paths,
    packet,
    groupSize,
    validRecord,
    verifyAnswers,
    roomReady,
    aspectChange,
    check,
    text,
    id,
    positive,
    unique,
    elapsed,
    score,
    level,
    shuffled,
  }
  return Object.freeze(api)
})()
