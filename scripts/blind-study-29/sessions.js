'use strict'
globalThis.StudySession = (() => {
  const F = globalThis.FieldStudy,
    { check } = F
  const {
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
  } = globalThis.StudyPanel
  const now = () => performance.now()
  const since = (t) => Math.max(0, Math.round(now() - t))
  const promptFields = (labels) =>
    Object.fromEntries(Object.entries(labels).map(([k, v]) => [k, input(v, 'long')]))
  const nodes = (o) => Object.values(o).map((v) => v.node)
  const values = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.value()]))
  const rating = (label, high) =>
    select(
      label,
      Array.from({ length: 5 }, (_, i) => [i + 1, i + 1 + (i === 4 ? ' · ' + high : '')]),
    )
  const fatigue = () => rating('疲劳程度，1 最轻', '最累')
  const consentFor = {
    room: '我已在现场，参与者坐在后排并同意记录。',
    intro: '讲者第一次使用，已同意记录。我只观察，不给提示。',
    default: '我未参与开发，也没有提前看过这些材料。我同意匿名记录回答。',
  }
  async function measureFile(file, kind) {
    check(file?.size, '未找到清单中的媒体。')
    const url = URL.createObjectURL(file),
      item = el(kind)
    try {
      const ready = new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('媒体读取超时。')), 20000)
        item.addEventListener(
          kind === 'img' ? 'load' : 'loadedmetadata',
          () => {
            clearTimeout(timer)
            resolve()
          },
          { once: true },
        )
        item.addEventListener(
          'error',
          () => {
            clearTimeout(timer)
            reject(Error('媒体在此设备上不能播放。'))
          },
          { once: true },
        )
      })
      if (kind !== 'img') {
        item.preload = 'metadata'
        item.muted = true
      }
      item.src = url
      await ready
      if (kind === 'img') check(item.naturalWidth && item.naturalHeight, '请检查图像是否完整。')
      else
        check(
          F.positive(item.duration) && (kind !== 'video' || item.videoWidth > 0),
          '无法确认录像尺寸或媒体时长。',
        )
      return Math.round(item.duration * 1000)
    } finally {
      URL.revokeObjectURL(url)
      item.removeAttribute('src')
    }
  }
  async function checkMedia(m, files, hash, status) {
    const read = (name, kind) => measureFile(files.get(hash[name]), kind)
    for (const [i, r] of m.media.entries()) {
      status.textContent = '核对内容与显示时长 ' + (i + 1) + ' / ' + m.media.length
      if (r.map || r.image) await read(r.map || r.image, 'img')
      if (r.audio) {
        const audio = await read(r.audio, 'audio')
        const videos = await Promise.all((r.clip ? [r.clip] : [r.old, r.next]).map((f) => read(f, 'video')))
        check(
          videos.every((ms) => Math.abs(ms - audio) <= 500) && Math.abs(videos[0] - videos.at(-1)) <= 100,
          '请检查第 ' + (i + 1) + ' 组。两版须等长，声音与画面起止相同。',
        )
        if (r.topic === '长讲')
          check(r.approxTenMinutes === true, '请先由主持人确认是计划要求的约十分钟长讲。')
      }
    }
  }
  function begin(t, files) {
    const answers = [],
      active = new Set()
    let interrupted = false,
      release = () => {},
      watching = false,
      startedAt
    const focus = (target) => {
      show(target)
      document.body.classList.add('focus')
    }
    const isObserver = ['room', 'intro'].includes(t.group)
    const shutdown = () => {
      release()
      release = () => {}
      for (const url of active) URL.revokeObjectURL(url)
      active.clear()
      document.removeEventListener('keydown', escape, true)
      document.removeEventListener('visibilitychange', visibility)
      watching = false
    }
    const done = (exit) => {
      interrupted = true
      shutdown()
      finish(
        F.packet(t, 'answer', { token: t.token, agreed: true, independent: true, rows: answers, exit }),
        exit ? '中止记录' : '匿名答卷',
      )
    }
    const abort = (discomfort, reason) => {
      if (interrupted) return
      interrupted = true
      shutdown()
      stop.replaceChildren()
      const exit = { ms: since(startedAt), discomfort, reason }
      if (discomfort || reason !== '主动停止') return done(exit)
      const why = input('记录原因，可只写“主动停止”，请勿输入真实姓名。', 'long')
      why.field.value = reason
      show(
        hero('本次已停止', '已停止播放', '已完成的题目会连同中止信息一起保存。本次不会继续。'),
        box(
          why.node,
          main('保留中止记录', () => done({ ...exit, reason: why.value() })),
        ),
      )
    }
    const escape = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        abort(true, '按下紧急停止，按不适中止登记')
      }
    }
    const visibility = () => {
      if (watching && document.hidden) abort(false, '观看时页面进入后台')
    }
    const stopForPlayback = () => abort(false, '媒体中断、计时漂移或意外暂停，保留失效记录')
    const open = (key) => {
      check(files.has(key), '该原件尚未核对。')
      const url = URL.createObjectURL(files.get(key))
      active.add(url)
      return url
    }
    const media = (tag, key) => {
      const item = el(tag, 'stimulus')
      item.addEventListener(
        'error',
        () => {
          if (!interrupted && item.hasAttribute('src')) abort(false, '无法解码本机材料')
        },
        { once: true },
      )
      item.src = open(key)
      return item
    }
    const play = (key, audioKey, next) => {
      if (interrupted) return
      const film = media('video', key),
        audio = audioKey ? media('audio', audioKey) : null
      film.muted = true
      film.playsInline = true
      film.disablePictureInPicture = true
      if (audio) audio.volume = t.volume
      let began,
        drift = 0,
        poll,
        finished = false
      const tracks = [film, ...(audio ? [audio] : [])]
      const clean = () => {
        finished = true
        clearInterval(poll)
        for (const track of tracks) {
          track.pause()
          URL.revokeObjectURL(track.src)
          active.delete(track.src)
          track.removeAttribute('src')
        }
        watching = false
      }
      release = clean
      watching = true
      focus(film)
      film.addEventListener('playing', () => {
        began ??= now()
      })
      for (const track of tracks)
        for (const ev of ['seeking', 'ratechange', 'pause']) {
          track.addEventListener(ev, () => {
            if (
              !finished &&
              !(ev === 'pause' && track.ended) &&
              !(ev === 'ratechange' && track.playbackRate === 1)
            )
              stopForPlayback()
          })
        }
      const sample = () => {
        if (audio) drift = Math.max(drift, Math.round(Math.abs(audio.currentTime - film.currentTime) * 1000))
      }
      poll = setInterval(() => {
        sample()
        if (drift > 350 && !finished) stopForPlayback()
      }, 125)
      film.addEventListener(
        'ended',
        () => {
          if (finished || interrupted) return
          sample()
          const expectedMs = Math.round(1000 * film.duration),
            wallMs = since(began)
          const timing = {
            valid: true,
            expectedMs,
            viewedMs: Math.round(film.currentTime * 1000),
            wallMs,
            maxDriftMs: drift,
          }
          if (
            !F.positive(expectedMs) ||
            !Number.isFinite(wallMs) ||
            Math.abs(wallMs - expectedMs) > 900 ||
            drift > 350
          )
            return stopForPlayback()
          clean()
          release = () => {}
          next(timing)
        },
        { once: true },
      )
      Promise.all(tracks.map((x) => x.play())).catch(() => {
        if (!finished) stopForPlayback()
      })
    }
    const imageReady = async (key) => {
      const img = media('img', key)
      img.alt = '待观察画面'
      img.draggable = false
      await img.decode()
      return img
    }
    const advance = (answer) => {
      if (interrupted) return
      F.validRecord(t.group, answer, t.trials[answers.length])
      release()
      release = () => {}
      for (const url of active) URL.revokeObjectURL(url)
      active.clear()
      watching = false
      answers.push(answer)
      next()
    }
    const ask = (title, description, labels, callback) => {
      const controls = promptFields(labels)
      show(
        hero('独立记录', title, description),
        box(...nodes(controls), row(main('确认并继续', () => callback(values(controls))))),
      )
    }
    const progress = () => '本次观看　 /　' + (answers.length + 1) + ' / ' + t.trials.length
    function change(q) {
      const r = { ticket: q.ticket }
      show(
        hero(progress(), '先静音看一遍', '画面结束后请独立复述。想不起来可以如实写“未辨认”。'),
        box(
          main('开始静音观看', () =>
            play(q.clip, null, (first) => {
              r.silentTiming = first
              ask(
                '刚才看到什么？',
                '仅根据刚才的画面作答，提交后不能改写。',
                { silent: '主要对象是什么？发生了什么变化？' },
                (firstAnswer) => {
                  Object.assign(r, firstAnswer)
                  show(
                    hero(progress(), '听同一段原声', '再次观看刚才的画面，听讲者怎么说。'),
                    box(
                      main('开始有声观看', () =>
                        play(q.clip, q.audio, (second) => {
                          r.soundTiming = second
                          ask(
                            '这次你听明白了什么？',
                            '请用自己的话回答。',
                            {
                              sound: '听到的内容补充或改变了你的哪些判断？',
                              action: '哪个动作最有意义？它表达了什么？',
                            },
                            async (secondAnswer) => {
                              Object.assign(r, secondAnswer)
                              const img = await imageReady(q.map)
                              if (interrupted) return
                              show(
                                hero(progress(), '回到全图', q.prompt),
                                box(
                                  p('依次找到当前内容和上一论点。每找到一个就立即按下对应按钮。', 'muted'),
                                  main('开始找回', () => {
                                    let start
                                    const previous = main('已找到上一论点', () => complete(true))
                                    const giveUp = button('有内容没找到', () => complete(false))
                                    previous.disabled = true
                                    const current = main('已找到当前内容', () => {
                                      r.searchMs = since(start)
                                      current.hidden = true
                                      previous.disabled = false
                                    })
                                    const complete = (ok) => {
                                      const end = since(start)
                                      watching = false
                                      r.previousMs = end
                                      r.found = ok
                                      if (!F.elapsed(r.searchMs)) r.searchMs = end
                                      ask(
                                        '请说明找到的位置',
                                        '没有找到请如实写明。',
                                        {
                                          current: '当前内容在什么位置？',
                                          previous: '上一论点是什么，位于哪里？',
                                        },
                                        (values) => advance({ ...r, ...values }),
                                      )
                                    }
                                    show(img, row(current, previous, giveUp))
                                    watching = true
                                    start = now()
                                  }),
                                ),
                              )
                            },
                          )
                        }),
                      ),
                    ),
                  )
                },
              )
            }),
          ),
        ),
      )
    }
    function preference(q) {
      const r = { ticket: q.ticket, views: [] }
      const watch = (i) => {
        const before = q.long ? fatigue() : null
        const title = (q.long ? '长讲' : '片段') + ' · ' + (i ? '第二段' : '第一段')
        show(
          hero(
            progress(),
            title,
            q.long
              ? '记录观看前后的疲劳。需要休息时请先休息，不适请立刻停看。'
              : '两段都是同一条原声。先分别观看和评价，再比较。',
          ),
          box(
            before?.node,
            main('开始本段', () => {
              const pre = before && Number(before.value())
              play(q.clips[i], q.audio, (timing) => {
                const scores = q.long
                  ? { after: fatigue() }
                  : {
                      clarity: rating('可读性，1 最难辨认', '最清楚'),
                      rhythm: rating('节奏，1 最难跟上', '最易跟上'),
                      texture: rating('画面质感，1 最粗糙', '最细致'),
                      fatigue: fatigue(),
                    }
                show(
                  hero(progress(), title + ' · 观看后', '只评价刚才这一段。'),
                  box(
                    grid(...nodes(scores)),
                    main('保存这一段评价', () => {
                      const result = Object.fromEntries(
                        Object.entries(values(scores)).map(([k, v]) => [k, Number(v)]),
                      )
                      r.views.push({ timing, ...result, ...(q.long ? { before: pre } : {}) })
                      if (!i) return watch(1)
                      if (q.long) return advance(r)
                      const vote = select('更愿意看哪一段？', [
                        ['first', '第一段'],
                        ['second', '第二段'],
                        ['tie', '没有差别'],
                        ['skip', '不作比较'],
                      ])
                      const reason = input('原因是什么？平局和不作比较也请说明。', 'long')
                      show(
                        hero(progress(), '两段放在一起看', '请根据真实观感选择。'),
                        box(
                          vote.node,
                          reason.node,
                          main('确认比较', () =>
                            advance({ ...r, vote: vote.value(), reason: reason.value() }),
                          ),
                        ),
                      )
                    }),
                  ),
                )
              })
            }),
          ),
        )
      }
      watch(0)
    }
    let previousRound = -1,
      physical
    function room(q) {
      const r = { ticket: q.ticket, click: null, pointMs: null, explainMs: null, observed: true }
      const session = async () => {
        r.physical = { ...physical }
        const img = await imageReady(q.image)
        if (interrupted) return
        const method = select('实际指认方式', [
          ['remote', '后排本人用指针'],
          ['witness', '观察员按后排当事人的实际指认点击'],
        ])
        const watch = () => {
          r.method = method.value()
          const first = now()
          let scan = true,
            timer
          const note = (e) => {
            if (!scan || e.code !== 'Space' || e.repeat) return
            e.preventDefault()
            if (r.explainMs === null && since(first) <= 10000) r.explainMs = since(first)
          }
          release = () => {
            scan = false
            clearTimeout(timer)
            watching = false
            document.removeEventListener('keydown', note, true)
          }
          img.classList.add('room')
          img.addEventListener('pointerdown', (e) => {
            if (!scan || r.click || e.button !== 0 || since(first) > 5000) return
            const b = img.getBoundingClientRect(),
              s = Math.min(b.width / img.naturalWidth, b.height / img.naturalHeight)
            const width = s * img.naturalWidth,
              height = s * img.naturalHeight
            const x = (e.clientX - b.x - (b.width - width) / 2) / width,
              y = (e.clientY - b.y - (b.height - height) / 2) / height
            if (x < 0 || x > 1 || y < 0 || y > 1) return
            r.click = [x, y]
            r.pointMs = since(first)
          })
          document.addEventListener('keydown', note, true)
          watching = true
          focus(img)
          timer = setTimeout(() => {
            r.observedMs = since(first)
            release()
            if (r.observedMs >= 11000) return abort(false, '计时器异常，本次显示超时')
            ask(
              '如实记录当事人的说法',
              '画面已收起。刚才没有指认或没有说清请填“未答”，超时保留为漏项。',
              {
                explain: '这幅图说明了什么？',
                words: '读出的关键词',
                direction: '读出的关系方向',
                units: '读出的单位',
              },
              (reply) => advance({ ...r, ...reply }),
            )
          }, 10000)
        }
        show(
          hero(progress(), '后排读图', q.prompt),
          box(
            p(
              '画面出现后 5 秒内指认，10 秒内讲清证据。第一次有效点击代表指认。口头解释说完的瞬间，由观察员按一次空格键。画面会自动收起。',
              'notice',
            ),
            method.node,
            main('开始 10 秒试次', watch),
          ),
        )
      }
      if (q.round === previousRound) return session().catch(problem)
      const labels = {
        lighting: '实际明暗条件',
        seat: '后排座位区代号',
        aspect: '显示比例或缩放',
        screenWidthCm: '屏幕实际宽度，厘米',
        screenHeightCm: '屏幕实际高度，厘米',
        distanceM: '实际观看距离，米',
        lux: '照度计实测，勒克斯',
      }
      const params = Object.fromEntries(
        Object.entries(labels).map(([k, v], i) => [k, input(v, i >= 3 ? 'number' : 'text')]),
      )
      show(
        hero('观察员记录', '当前教室与座位', '请按现场仪器测量填写。更换照度和座位后，重新测量。'),
        box(
          grid(...nodes(params)),
          main('核对后进入本轮', () => {
            physical = values(params)
            check(F.roomReady(physical), '请检查实际尺寸、观看距离及照度。')
            previousRound = q.round
            return session()
          }),
        ),
      )
    }
    function introduction(q) {
      const setup = input('测试账号首次配置所需时间，秒。单独记录。', 'number')
      const prepared = toggle('测试账号已事先配好，已核对统一小包，测试从首页开始。')
      const r = { ticket: q.ticket, startedMs: null, explainedMs: null, importMs: null }
      const start = () => {
        r.accountSetup = Math.round(setup.value() * 1000)
        prepared.value()
        const began = now(),
          clock = p('0.0 秒', 'timer')
        const update = () => {
          clock.textContent = (since(began) / 1000).toFixed(1) + ' 秒'
        }
        const timer = setInterval(update, 100)
        release = () => clearInterval(timer)
        const buttons = [
          ['importMs', '已导入统一小包'],
          ['explainedMs', '已说完接收范围'],
          ['startedMs', '已成功开始讲话'],
        ].map(([key, title]) => {
          const b = button(title, () => {
            if (r[key] !== null) return
            r[key] = since(began)
            b.textContent = title + ' · ' + (r[key] / 1000).toFixed(1) + ' 秒'
          })
          return b
        })
        const collect = () => {
          release()
          const options = {
            success: yes('讲者实际开讲成功'),
            unguided: yes('全程无人引导'),
            locked: yes('独立完成锁屏'),
            removed: yes('独立完成撤图'),
            resumed: yes('独立完成恢复'),
          }
          const answer = input('请逐字记录讲者对接收方和内容的说明。未答请明确填写“未答”。', 'long')
          show(
            hero(
              '观察员　 /　记录',
              '记录余下操作',
              '锁屏、撤图和恢复在主任务结束后再观察。只记录亲眼见到的结果。',
            ),
            box(
              answer.node,
              grid(...nodes(options)),
              main('记录完成', () => advance({ ...r, ...values(options), explanation: answer.value() })),
            ),
          )
        }
        show(
          hero(
            '观察员　 /　独立设备',
            '只观察，不提供操作提示。',
            '每项在讲者实际完成时点一次。未完成的项目保留为空，不能删除超时记录。',
          ),
          box(clock, row(...buttons), button('结束主要任务计时', collect)),
        )
      }
      show(
        hero(
          '观察员　 /　初次使用',
          '从首页开始计时',
          '请用另一台设备记录，勿让讲者看见计时台。先读统一任务，不透露按钮位置或操作顺序。',
        ),
        box(
          setup.node,
          prepared.node,
          p('请从首页导入提供的资料，说明哪些内容会交给谁，然后开始一次演讲。', 'notice'),
          main('讲者开始，立即计时', start),
        ),
      )
    }
    function icons(q) {
      imageReady(q.image)
        .then((img) => {
          if (interrupted) return
          const response = input('这幅小画让你想到什么？没有认出请写明。', 'long')
          show(
            hero(progress(), '按第一眼的理解回答', '不要查找额外说明。'),
            box(
              img,
              response.node,
              main('确认回答', () => advance({ ticket: q.ticket, meaning: response.value() })),
            ),
          )
        })
        .catch(problem)
    }
    function next() {
      if (answers.length === t.trials.length) return done(null)
      const q = t.trials[answers.length]
      ;({ change, preference, room, intro: introduction, icons })[t.group](q)
    }
    const agreement = toggle(consentFor[t.group] || consentFor.default)
    const disclaimer = toggle('本次独立完成。主持人已说明本地记录用途，现场使用资料已获许可。')
    show(
      hero(
        isObserver ? '观察员任务' : '独立观察',
        F.groups[t.group],
        '没有标准表达方式，请如实记录。感到不适请立刻停下。按 Esc 会立即终止观看，并按不适登记。',
      ),
      box(
        agreement.node,
        disclaimer.node,
        main('确认后开始', () => {
          agreement.value()
          disclaimer.value()
          startedAt = now()
          document.addEventListener('keydown', escape, true)
          document.addEventListener('visibilitychange', visibility)
          stop.replaceChildren(
            button('停止本次', () => abort(false, '主动停止')),
            button('不适，立即停止', () => abort(true, '观看不适'), 'danger'),
          )
          next()
        }),
      ),
    )
  }
  return Object.freeze({ begin, checkMedia })
})()
