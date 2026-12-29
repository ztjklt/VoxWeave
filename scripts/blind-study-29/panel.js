'use strict'
globalThis.StudyPanel = (() => {
  const F = globalThis.FieldStudy,
    R = globalThis.StudyReport
  const { check, text } = F
  const page = document.querySelector('#page'),
    notice = document.querySelector('#message'),
    stop = document.querySelector('#stop')
  const el = (tag, cls, ...parts) => {
    const node = document.createElement(tag)
    if (cls) node.className = cls
    node.append(...parts.flat().filter((x) => x !== undefined && x !== null))
    return node
  }
  const row = (...x) => el('div', 'row', ...x),
    box = (...x) => el('section', 'paper', ...x),
    grid = (...x) => el('div', 'grid', ...x)
  const p = (s, cls = '') => el('p', cls, s),
    head = (s) => el('h2', '', s)
  const hero = (k, title, desc) =>
    el('section', 'hero', p(k, 'kicker'), el('h1', '', title), p(desc, 'muted'))
  const show = (...x) => {
    document.body.classList.remove('focus')
    notice.hidden = true
    page.replaceChildren(...x.filter((v) => v))
    window.scrollTo(0, 0)
  }
  const problem = (e) => {
    notice.hidden = false
    notice.textContent = e.message || '本机文件未能打开，请核对格式。'
    notice.scrollIntoView({ block: 'nearest' })
  }
  const button = (label, fn, cls = '') => {
    const b = el('button', cls, label)
    b.type = 'button'
    b.addEventListener('click', async () => {
      b.disabled = true
      notice.hidden = true
      try {
        await fn()
      } catch (e) {
        problem(e)
      } finally {
        b.disabled = false
      }
    })
    return b
  }
  const main = (label, fn) => button(label, fn, 'main')
  const download = (data, name) => {
    const href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    const a = Object.assign(el('a'), { href, download: name + '.json' })
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(href), 5000)
  }
  const select = (title, choices) => {
    const field = el('select')
    field.append(new Option('请选择', ''))
    for (const [k, v] of choices) field.append(new Option(v, String(k)))
    return {
      field,
      node: el('label', '', title, field),
      value: () => {
        check(field.value !== '', '请填写「' + title + '」。')
        return field.value
      },
    }
  }
  const yes = (title) => {
    const s = select(title, [
      ['yes', '是'],
      ['no', '否'],
    ])
    return { ...s, value: () => s.value() === 'yes' }
  }
  const input = (title, kind = 'text') => {
    const field = kind === 'long' ? el('textarea') : Object.assign(el('input'), { type: kind })
    field.autocomplete = 'off'
    if (kind === 'number') field.min = 0
    return {
      field,
      node: el('label', '', title, field),
      value: () => {
        const value = field.value.trim()
        check(text(value), '请填写「' + title + '」。')
        if (kind === 'number') {
          check(Number.isFinite(+value) && +value >= 0, '数值不正确。')
          return +value
        }
        return value
      },
    }
  }
  const toggle = (label) => {
    const field = Object.assign(el('input'), { type: 'checkbox' })
    return {
      field,
      node: el('label', 'toggle', field, label),
      value: () => {
        check(field.checked, '尚未确认「' + label + '」。')
        return true
      },
    }
  }
  const pick = (label, action, media = false, multiple = false, cls = '') =>
    button(
      label,
      () => {
        const input = el('input')
        input.type = 'file'
        input.multiple = multiple
        if (!media) input.accept = '.json'
        input.addEventListener(
          'change',
          async () => {
            if (!input.files?.length) return
            try {
              const files = Array.from(input.files)
              if (!media)
                check(
                  files.every((f) => f.size <= 25_000_000),
                  '任务文件过大。请检查是否选中了媒体。',
                )
              const data = media
                ? files
                : await Promise.all(files.map(async (f) => JSON.parse(await f.text())))
              await action(multiple ? data : data[0])
            } catch (e) {
              problem(e)
            }
          },
          { once: true },
        )
        input.click()
      },
      cls,
    )
  async function fingerprint(file) {
    const digest = async (bytes) => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    const chunks = []
    for (let i = 0; i < file.size; i += 8388608)
      chunks.push(await digest(await file.slice(i, i + 8388608).arrayBuffer()))
    const combined = new Uint8Array(chunks.length * 32)
    chunks.forEach((v, i) => combined.set(v, i * 32))
    return Array.from(await digest(combined), (x) => x.toString(16).padStart(2, '0')).join('')
  }
  async function catalogue(files, status) {
    const store = new Map()
    for (const [i, file] of files.entries()) {
      status.textContent = '正在核验材料 ' + (i + 1) + ' / ' + files.length
      check(file.size > 0, '不能装入空文件。')
      store.set(await fingerprint(file), file)
    }
    status.textContent = '已核对本机文件。'
    return store
  }
  function home() {
    stop.replaceChildren()
    const info = F.groups
    const options = Object.entries(info).map(([k, v]) =>
      button(v, () => download(F.blank(k), '空白清单-' + v)),
    )
    show(
      hero(
        '离线使用　 /　现场观察',
        '让画面自己说话。',
        '由主持人先装入本机文件。观察者只会看到分配的内容。中途不适可随时停止。',
      ),
      grid(
        box(
          head('接收任务'),
          p('个人答题、后排观察和独立盲评都从这里开始。', 'muted'),
          row(pick('打开匿名任务', openTask, false, false, 'main')),
        ),
        box(
          head('主持与复核'),
          p('冻结方案、分配匿名材料、核对独立答卷。主持文件请单独保管。', 'muted'),
          row(pick('装入本组清单或主持文件', hostFile), pick('交叉试验补充核对', crossHost)),
        ),
      ),
      box(
        p('主持人准备', 'kicker'),
        head('选择一组空白清单'),
        p('填写授权、设备、预期答案和文件名，在首次发放前完成冻结。已保存文件可重新载入。', 'muted'),
        row(...options),
      ),
      box(
        head('开测条件与分组隔离'),
        p('登记码只在主持人端使用。核对各组人数、独立分工、录像许可、相同版本和材料摘要。', 'muted'),
        row(
          button('保存空白登记表', () => download(globalThis.StudyConditions.blank(), '入组条件')),
          pick(
            '核对登记与各组主持文件',
            (files) => {
              const forms = files.filter((f) => f.type === 'conditions')
              check(forms.length === 1, '请装入一份登记表和各组主持文件。')
              const result = globalThis.StudyConditions.verify(
                forms[0],
                files.filter((f) => f !== forms[0]),
              )
              download(result, '开测条件核对')
            },
            false,
            true,
          ),
        ),
      ),
      row(elLink('../blind-study/index.html', '四场正式交叉与双人标注'), elLink('README.md', '本机操作手册')),
      p('当前没有载入答卷。页面不会自动存盘或联网，离开前请保存所需文件。', 'muted'),
    )
  }
  function elLink(href, label) {
    return Object.assign(el('a', 'action', label), { href })
  }
  async function hostFile(data) {
    if (data.type === 'host') return coordinator(F.verifyHost(data))
    const m = F.validate(data),
      status = p('等待选择预登记材料。', 'notice')
    const prepare = async (files) => {
      const list = F.paths(m)
      check(
        list.every((name) => files.some((f) => f.name === name)) && F.unique(files.map((f) => f.name)),
        '缺少配置中的文件，或文件名重复。',
      )
      const f = files.filter((x) => list.includes(x.name))
      const all = await catalogue(f, status)
      const fingerprints = Object.fromEntries(Array.from(all, ([key, v]) => [v.name, key]))
      const h = F.freeze(m, fingerprints)
      await globalThis.StudySession.checkMedia(m, all, fingerprints, status)
      F.verifyHost(h)
      download(h, '主持留存-' + h.study.slice(0, 8))
      coordinator(h)
    }
    show(
      hero(
        '主持人　 /　首次发放',
        F.groups[m.group],
        m.roster.length +
          ' 个独立席位，' +
          m.media.length +
          ' 份预登记材料。已冻结的同一批次请重新打开主持文件。',
      ),
      box(
        head('核对原件后一次分配'),
        status,
        row(pick('选择本机原件并冻结分配', prepare, true, true, 'main'), button('返回', home)),
      ),
    )
  }
  const resultPage = (r) => {
    show(
      hero(
        '主持人　 /　逐项复核',
        '保留每个分母',
        '分数只覆盖这组任务。查看错误项、反对意见、退出记录和各版本差异后再下结论。',
      ),
      box(
        row(
          main('保存核验结果', () => download(r, '本组核验-' + r.study.slice(0, 8))),
          button('返回首页', home),
        ),
        el('pre', '', JSON.stringify(r, null, 2)),
      ),
    )
  }
  function coordinator(h) {
    const { m } = h
    const answers = [],
      grades = []
    const status = p('尚未载入任何答卷。', 'notice')
    const load = (files) => {
      const pending = files.filter((t) => t.type === 'answer')
      const added = files.filter((t) => t.type === 'grades')
      check(
        added.length + pending.length === files.length &&
          added.length + grades.length <= 1 &&
          added.every((x) => x.study === h.study && x.simulation === false && x.group === m.group),
        '仅可载入本组的独立答卷与一份盲评结果。',
      )
      F.verifyAnswers(h, [...answers, ...pending], false)
      answers.push(...pending)
      grades.push(...added)
      const exits = answers.filter((a) => a.exit)
      status.textContent =
        '已核对 ' +
        answers.length +
        ' / ' +
        h.schedule.length +
        ' 份答卷，收到 ' +
        grades.length +
        ' 份盲评。中止 ' +
        exits.length +
        ' 人，不适 ' +
        exits.filter((a) => a.exit.discomfort).length +
        ' 人。'
    }
    const distribute = h.schedule.map((seat) =>
      row(
        el('code', '', seat.person),
        button('保存该席匿名任务', () => download(F.task(h, seat), '任务-' + seat.token.slice(0, 10))),
      ),
    )
    show(
      hero(
        '主持人留存　 /　请勿直接交予被试',
        F.groups[m.group],
        m.candidate + ' 与 ' + m.baseline + ' · 冻结于 ' + m.frozenAt,
      ),
      box(
        head('匿名分配'),
        p('主持人记录登记码和任务文件的对应关系。只将单人的任务文件交给对应当事人。', 'muted'),
        row(
          button('保存本组主持文件', () => download(h, '主持留存-' + h.study.slice(0, 8))),
          button('返回首页', home),
        ),
        grid(...distribute),
      ),
      box(
        head('接收核验'),
        status,
        row(
          pick('装入本组结果', load, false, true, 'main'),
          m.group === 'preference'
            ? null
            : button('保存匿名盲评任务', () =>
                download(R.review(h, answers), '匿名判分-' + h.study.slice(0, 8)),
              ),
          button('查看本组结果', () => resultPage(R.report(h, answers, grades[0]))),
        ),
      ),
    )
  }
  function crossHost(h) {
    globalThis.BlindStudy.validatePlan(h)
    const files = [],
      state = p('先用四场正式交叉入口产生 12 份答卷。', 'notice')
    show(
      hero(
        '主持人　 /　交叉试验补充核对',
        '旧数和截图有没有被误认？',
        '本页与四场正式交叉使用同一份主持文件和 24 次回答。重复试次和演练资料不能合入。',
      ),
      box(
        state,
        row(
          pick(
            '装入正式结果',
            (values) => {
              for (const v of values)
                check(v.study === h.study && v.simulation === false, '发现其他试验或演练资料。')
              files.push(...values)
              state.textContent =
                '已装入 ' +
                files.length +
                ' 个文件。答卷 ' +
                files.filter((f) => f.type === 'answers').length +
                ' / 12。'
            },
            false,
            true,
            'main',
          ),
          button('保存额外盲评任务', () =>
            download(R.crossReview(h, files), '匿名复核-' + h.study.slice(0, 8)),
          ),
          button('检查 12b 和 12c', () => resultPage(R.crossReport(h, files))),
          button('返回首页', home),
        ),
      ),
      p(
        '出补评卷只需 12 份答卷。判定时需另加两份独立标注、裁决、四题评分和本页补评。重复导入时请重新打开主持文件。',
        'muted',
      ),
    )
  }
  const labels = {
    subject: '仅按静音复述，主体正确',
    change: '仅按静音复述，变化正确',
    meaning: '正确解释画面含义',
    current: '全图找到当前位置',
    previous: '全图找到上一论点',
    oldNumber: '误把旧数当作当前结论',
    oldEvidence: '误把旧截图当作当前结论',
    explain: '正确解释目标证据',
    words: '读清关键词',
    direction: '辨清方向',
    units: '辨清单位',
    recipients: '说清谁会接收',
    scope: '说清接收哪些内容',
  }
  const questions = {
    silent: '静音复述',
    sound: '听声补充',
    action: '动作含义',
    current: '全图当前位置',
    previous: '全图上一论点',
    explain: '证据解释',
    words: '关键词',
    direction: '方向',
    units: '单位',
    meaning: '图意',
    explanation: '授权说明',
    ...globalThis.BlindStudy.questions,
  }
  function judge(t) {
    check(F.checks[t.group] && t.items?.length && F.unique(t.items.map((i) => i.key)), '试次为空或重复。')
    const rater = input('独立盲评代号，仅用英文字母、数字、短横线或下划线，至少三位')
    const blind = toggle('我未接触分配、版本和观看顺序，并独立判断。')
    const marks = []
    const next = () => {
      const item = t.items[marks.length]
      const options = F.checks[t.group].map((k) => [k, yes(labels[k])])
      const responses = Object.entries(item.response).map(([k, v]) =>
        el('div', '', p(questions[k] || k, 'muted'), p(String(v))),
      )
      show(
        hero(
          '独立盲评　 /　' + (marks.length + 1) + ' / ' + t.items.length,
          '根据事先写好的范围评分',
          '判断“是否误认”的题目，选“是”即记录一次误认。不能确定的请先留在本题，保留原卷再核对。',
        ),
        grid(
          box(head('匿名原答'), ...responses),
          box(
            head('预写范围'),
            p(typeof item.rubric === 'string' ? item.rubric : JSON.stringify(item.rubric)),
          ),
        ),
        box(
          grid(...options.map(([, o]) => o.node)),
          row(
            main('确认本题', () => {
              const result = Object.fromEntries(options.map(([k, o]) => [k, o.value()]))
              marks.push({ key: item.key, ...result })
              if (marks.length < t.items.length) return next()
              finish(F.packet(t, 'grades', { marks, rater: rater.value(), blinded: true }), '盲评分数')
            }),
          ),
        ),
      )
    }
    show(
      hero(
        '独立盲评',
        '看回答，核对证据。',
        '已打乱顺序。评审任务不含观看者代号、版本、分配表或材料文件名。',
      ),
      box(
        rater.node,
        blind.node,
        row(
          main('开始独立评分', () => {
            check(F.id(rater.value()), '代号不符合格式。')
            blind.value()
            next()
          }),
          button('返回', home),
        ),
      ),
    )
  }
  function finish(file, label) {
    stop.replaceChildren()
    const name = label + '-' + (file.token || file.study).slice(0, 10)
    show(
      hero('仅在本机保存', label + '已准备好', '请先保存。关闭页面后无法取回尚未下载的记录。'),
      box(
        row(
          main('保存记录', () => download(file, name)),
          button('回到首页', home),
        ),
      ),
    )
  }
  function openTask(t) {
    check(t?.format === 29 && t.simulation === false && F.id(t.study), '请选择正式的单人任务或匿名盲评。')
    if (t.type === 'review') return judge(t)
    check(
      t.type === 'task' && F.id(t.token) && Object.hasOwn(F.groups, t.group) && t.trials?.length,
      '这不是正式单人任务。',
    )
    const status = p('请由主持人装入素材，再交给参与者。', 'notice')
    const receive = async (files) => {
      const all = await catalogue(files, status)
      const need = t.trials
        .flatMap((v) => [v.clip, v.audio, v.map, v.image, v.archive, ...(v.clips || [])])
        .filter(Boolean)
      check(need.length && need.every((k) => all.has(k)), '所选内容与任务摘要不符，未启动。')
      globalThis.StudySession.begin(t, all)
    }
    show(
      hero('现场准备', F.groups[t.group], '选择主持人预先核对过的本机原件。所有素材仅供本次观看。'),
      box(status, row(pick('核验本机材料', receive, true, true, 'main'), button('返回', home))),
    )
  }
  home()
  return {
    el,
    row,
    box,
    grid,
    p,
    head,
    hero,
    show,
    problem,
    button,
    main,
    input,
    toggle,
    yes,
    select,
    finish,
    page,
    stop,
    home,
    fingerprint,
  }
})()
