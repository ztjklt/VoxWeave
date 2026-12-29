'use strict'
globalThis.StudyConditions = (() => {
  const F = globalThis.FieldStudy,
    B = globalThis.BlindStudy
  const { check } = F
  const blank = () => ({
    format: 29,
    type: 'conditions',
    simulation: false,
    permission: { enrolment: false, recordingUse: false, externalDelivery: false },
    testing: {
      questionsFrozen: false,
      acceptableSynonymsFrozen: false,
      budgetFrozen: false,
      materialsApproved: false,
      viewingConditionsEqual: false,
      voicesInSync: false,
      captionsAnalysedSeparately: false,
      notPreviouslySeen: false,
    },
    people: { cross: Array(12).fill(''), labels: ['', ''], adjudicator: '', grader: '', observer: '' },
    notes: {
      constraints: '',
      storage: '',
      retention: '',
      noMotionCases: '',
      device: '',
      acousticSetting: '',
    },
  })
  function verify(form, hosts) {
    check(
      form?.type === 'conditions' && form.format === 29 && form.simulation === false,
      '请使用原始条件清单。',
    )
    check(
      form.permission?.enrolment === true && form.permission.recordingUse === true,
      '报名与本地录音使用须分别确认。',
    )
    check(form.permission.externalDelivery === false, '此离线流程不负责外发，任何外发都需独立授权。')
    const ref = blank()
    check(
      Object.keys(ref.testing).every((k) => form.testing?.[k] === true) &&
        Object.keys(ref.notes).every((k) => F.text(form.notes?.[k])),
      '核对冻结规则、材料许可、设备、纯字幕分组和匿名数据留存。',
    )
    const { people } = form
    check(
      people?.cross?.length === 12 && people.labels?.length === 2,
      '登记 12 位未见观众、两名标注员、第三人、独立盲评和观察员。',
    )
    const register = [...people.cross, ...people.labels, people.adjudicator, people.grader, people.observer]
    check(register.every(F.id) && F.unique(register), '匿名代号无效或不同工作之间存在人员交叉。')
    const cross = hosts.filter((x) => x.type === 'director'),
      groups = hosts.filter((x) => x.type === 'host')
    check(
      cross.length === 1 && groups.length + 1 === hosts.length,
      '需要一份正式交叉主持文件和各组主持文件。',
    )
    const h = cross[0]
    B.validatePlan(h)
    groups.forEach(F.verifyHost)
    check(
      F.unique(groups.map((x) => x.m.group)) &&
        ['change', 'preference', 'room', 'intro'].every((g) => groups.some((x) => x.m.group === g)),
      '需要主体变化、偏好、后排及初讲的独立主持文件。',
    )
    check(
      groups.every((x) => x.m.candidate === h.version && x.m.baseline === h.baseline),
      '版本不一致，请分轮核验。',
    )
    const combined = register.concat(groups.flatMap((x) => x.m.roster))
    check(
      F.unique(combined.map((x) => x.toLowerCase())),
      '不同组或评审角色间存在重复登记码，请检查人员安排。',
    )
    const used = new Set(h.scenes.flatMap((s) => Object.values(s.fingerprints)))
    for (const g of groups) {
      const assets = Object.values(g.fingerprints)
      check(!assets.some((x) => used.has(x)), '独立试验之间有重复媒体，请避免材料泄题。')
      assets.forEach((x) => used.add(x))
    }
    return {
      format: 29,
      type: 'eligibility',
      simulation: false,
      study: h.study,
      version: h.version,
      baseline: h.baseline,
      registered: combined.length,
      cohorts: groups.map((x) => ({ group: x.m.group, n: x.schedule.length, study: x.study })),
      limits:
        '仅核对登记码、原文件摘要和主持人确认。相同原声的不同剪辑、复述和人员冒名仍需现场独立确认。这里没有答卷或通过结论。',
    }
  }
  return Object.freeze({ blank, verify })
})()
