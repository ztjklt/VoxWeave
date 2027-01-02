// 02c. Only synthetic terms and in-memory sockets. No key, account store,
// microphone, model, network or file access. No words, errors, user IDs,
// paths, raw messages or request headers are written to the report.
import { createHash } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual as equal } from 'node:util'
import { connectSpeech } from '../server/speech.js'
import { contextPayload } from '../src/asrSession.js'
import { liveTermState, openingFields, termPreview } from '../src/launchReview.js'
import { presentationHintList } from '../src/presentationMaterials.js'
import { microphoneLink } from '../src/recording.js'
import { importHintReport, pasteHints } from '../src/termPresets.js'

const hash = (value) => createHash('sha256').update(String(value)).digest('hex').slice(0, 16)
const marks = (words) => words.map((word) => [word.length, hash(word)])
const scripted = (terms) =>
  '以下是普通话访谈，使用简体中文。' + (terms.length ? '涉及：' + terms.join('、') + '。' : '')
const prompt = (request) => request.payload.input.context?.[0]?.content?.[0]?.text ?? ''
const weights = (request) => Object.entries(request.payload.parameters?.hotwords || {})
const action = (request) =>
  ['run-task', 'continue-task', 'finish-task'].includes(request.header.action) ? request.header.action : 'unknown'
const instant = (names) => names.filter((name) => name.length <= 15)
const index = (n) => String(n).padStart(2, '0')
const selected = (name, reading = '') => ({ name, reading, selected: true })
const sign = (name, reading) => ({ ...selected(name, reading), quickGranted: true })
const chosen = (terms) => ({ sections: [], terms, cards: [] })

// The same controller, server context builder, ready receipt and provider
// serializer as a local desktop session. Replace both transports only.
// Frames are synthetic counters. No acoustic content or recognition.
function capture(initial, local = false) {
  const links = [],
    dispatch = [],
    seen = [],
    frames = []
  let starts = 0,
    finishes = 0,
    reconnects = 0,
    switches = 0,
    run
  const enqueue = (fn) => dispatch.push(fn)
  function pump() {
    let n = 0
    while (dispatch.length) {
      if (++n > 200) throw Error('loop')
      dispatch.shift()()
    }
  }
  const report = (item) => {
    if (item.meta?.decoding) run = item.meta.decoding
    if (item.hintsSent) run = { ...run, sentTerms: item.hintsSent }
    if (item.restart) reconnects++
    if (item.changedVocabulary) switches++
  }
  const link = microphoneLink({
    service: local ? 'whisper' : 'aliyun',
    hints: initial,
    review: false,
    delays: Array(10).fill(0),
    start() {
      starts++
    },
    finish() {
      finishes++
    },
    report,
    connect() {
      const relay = new EventEmitter()
      let first, remote
      class Receiver extends EventEmitter {
        readyState = 1
        constructor() {
          super()
          remote = this
        }
        send(raw) {
          if (Buffer.isBuffer(raw)) {
            frames.push(raw.readUInt32LE())
            return
          }
          const command = JSON.parse(raw)
          seen.push(command)
          if (command.header.action === 'finish-task') enqueue(() => this.signal('task-finished'))
        }
        signal(event) {
          this.emit(
            'message',
            JSON.stringify({ header: { event, task_id: seen.at(-1).header.task_id }, payload: {} }),
          )
        }
        close() {
          if (this.readyState === 1) {
            this.readyState = 3
            this.emit('close')
          }
        }
      }
      const ws = {
        readyState: 1,
        close() {
          if (this.readyState !== 1) return
          this.readyState = relay.readyState = 3
          relay.emit('close')
          this.onclose()
        },
        send(raw) {
          if (first !== undefined) {
            const binary = Buffer.isBuffer(raw)
            enqueue(() => relay.emit('message', binary ? raw : Buffer.from(raw), binary))
            return
          }
          first = raw
          if (typeof raw !== 'string' || Buffer.byteLength(raw) > 2000 || raw.length > 600) throw Error('frame')
          connectSpeech(relay, { DASHSCOPE_WORKSPACE: 'isolated' }, local ? 'whisper' : 'aliyun', raw, Receiver, {
            title: '',
            preview: true,
            review: false,
            worker(hints, _, ready) {
              ws.local = hints
              enqueue(ready)
              return {
                stop() {},
                run() {
                  throw Error('unexpected decode')
                },
              }
            },
          })
        },
        get first() {
          return first
        },
        get remote() {
          return remote
        },
      }
      relay.readyState = 1
      relay.send = (raw) => enqueue(() => ws.onmessage({ data: raw }))
      relay.close = () => enqueue(() => ws.close())
      links.push(ws)
      return ws
    },
  })
  return {
    links,
    seen,
    frames,
    get run() {
      return run
    },
    count: () => ({ tasks: links.length, starts, finishes, reconnects, switches }),
    open(change) {
      const socket = links.at(-1)
      socket.onopen()
      pump()
      socket.remote?.emit('open')
      if (change !== undefined) link.updateContext(contextPayload(null, change))
      socket.remote?.signal('task-started')
      pump()
      return socket
    },
    update(hints, profile) {
      link.updateContext(contextPayload(profile, hints))
      pump()
    },
    disconnect() {
      links.at(-1).close()
      pump()
    },
    switch() {
      const accepted = link.changeVocabulary()
      pump()
      return accepted
    },
    frame(n) {
      const counter = Buffer.alloc(4800)
      counter.writeUInt32LE(n)
      link.frame(counter)
      pump()
    },
    cancel() {
      link.cancel()
      pump()
    },
  }
}

function scenarios() {
  const cases = []
  const add = (id, manual, terms, extra = {}) => cases.push({ id, manual, terms, ...extra })
  for (const size of [23, 24, 25]) {
    const names = Array.from({ length: size - 2 }, (_, i) => '短词' + index(i))
    const doc = chosen([...names.map((name) => sign(name)), selected('手选')])
    add('items-' + size, '手填', ['手填', '手选', ...names].slice(0, 24), { doc, why: size === 25 ? /24/ : null })
  }
  for (const size of [159, 160, 161]) {
    const prefix = Array.from({ length: 15 }, (_, i) => '窗'.repeat(8) + index(i))
    const words = [...prefix, '岸'.repeat(size - 150)]
    add('total-' + size, words.join('、'), size === 161 ? prefix : words, { why: size === 161 ? /160/ : null })
  }
  for (const size of [14, 15, 16, 24, 25]) {
    const word = '段'.repeat(size)
    add('one-' + size, word + '=本机别名', size <= 24 ? [word] : [], {
      why: size === 25 ? /24/ : null,
      upstream: ['本机别名'],
    })
  }
  for (const size of [599, 600, 601]) {
    const word = '山谷=' + '岭'.repeat(size - 7)
    const words = size === 601 ? ['山谷'] : ['山谷', '星光站']
    add('prepared-' + size, word, words, { doc: chosen([selected('星光站')]), why: size === 601 ? /600/ : null })
    add('plain-' + size, word + ',星光站', words, { why: size === 601 ? /600/ : null })
    const pasted = pasteHints('', 0, 0, word + '\r\n星光站')
    add('paste-' + size, pasted.hints, words, { entryOK: !!pasted.warning === (size === 601) })
    const imported = importHintReport('', '术语\r\n' + word + '\r\n星光站')
    add('import-' + size, imported.hints, words, { entryOK: imported.skipped === +(size === 601) })
  }
  add('readings', '风桥=封桥', ['风桥', '星原', 'xing yuan', '青岛', 'qing1 dao3'], {
    doc: chosen([selected('星原', 'xing yuan'), { ...selected('青岛', 'qing1 dao3'), aliases: '青岛市' }]),
    upstream: ['封桥', '青岛市'],
  })
  add('tone-marks', '', ['晴谷'], { doc: chosen([selected('晴谷', 'qíng gǔ')]), why: /拼音|格式/ })
  add('multi-space', 'Blue    Ridge=蓝岭，Park Avenue', ['Blue Ridge', 'Park Avenue'], { upstream: ['蓝岭'] })
  add('line-crlf', '南湾\r\n东岭\nWest Harbor', ['南湾', '东岭', 'West Harbor'])
  add('line-cr', 'North Pier\rEast Wind', ['North Pier', 'East Wind'])
  add('prepared-cr', 'North Pier\rEast Wind', ['North Pier', 'East Wind'], { doc: chosen([]) })
  add('prepared-cr-name', '朝北=晨北\r暖阳', ['朝北', '暖阳'], { doc: chosen([]), upstream: ['晨北'] })
  add('same-case-alias', 'Amber  Bay=琥珀湾', ['Amber Bay', '潮汐'], {
    doc: chosen([selected('amber bay'), sign('AMBER BAY'), sign('潮汐')]),
    upstream: ['琥珀湾'],
  })
  const pressure = Array.from({ length: 23 }, (_, i) => '名称' + index(i))
  add('duplicate-quota', 'Amber Bay=琥珀湾', ['Amber Bay', ...pressure], {
    doc: chosen([selected('amber bay'), ...pressure.map((w) => sign(w))]),
    upstream: ['琥珀湾'],
  })
  const imported = importHintReport('Amber   Bay=琥珀湾', '术语\namber bay\n帆船')
  add('import-spaces', imported.hints, ['Amber Bay', '帆船'], {
    entryOK: imported.added === 1,
    upstream: ['琥珀湾'],
  })
  add('selection', '长岛', ['长岛', '云林'], {
    doc: chosen([
      selected('云林'),
      { ...selected('排除项'), excluded: true },
      { ...selected('未勾选'), selected: false },
      { ...selected('受限项'), private: true },
    ]),
    blocked: ['排除项', '未勾选', '受限项'],
  })
  add('private-alias', '公园,南风=不要记录', ['公园'], { blocked: ['南风', '不要记录'] })
  const refused = [
    '禁止发送远山',
    '别发送峰谷',
    '仅限讲者',
    '禁止识别清流',
    '不做热词鱼池',
    '不要将云图用作热词',
    'Do Not Send',
    'never upload',
    'Internal Only',
    'not for sharing',
    '勿外发晨星',
  ]
  for (const [i, item] of refused.entries())
    add('refusal-' + index(i), '雨点,' + item, ['雨点'], { blocked: [item] })
  add('refusal-alias', '山川=不要识别,平原', ['平原'], { blocked: ['山川', '不要识别'] })
  add('refusal-reading', '', ['山海'], { doc: chosen([selected('山海', '禁止发送')]), blocked: ['禁止发送'] })
  add('manual-without-name', '=本机写法,月台', ['月台'], { why: /标准|名称/, upstream: ['本机写法'] })
  add('ordinary', '分别发送器,识别系统,远帆2,Signal Box', ['分别发送器', '识别系统', '远帆2', 'Signal Box'])
  // Further boundaries exercise the same envelope, independent of the
  // observed production result. Aliases are for local correction only.
  const pair = ['西港', '衔月']
  for (const sep of ['\u2028', '\u2029']) {
    add('unicode-line-' + sep.codePointAt(0), pair.join(sep), pair)
    add('prepared-line-' + sep.codePointAt(0), pair.join(sep), pair, { doc: chosen([]) })
    const pasted = pasteHints('', 0, 0, pair.join(sep))
    add('paste-line-' + sep.codePointAt(0), pasted.hints, pair)
    const merged = importHintReport('', pair.join(sep))
    add('import-line-' + sep.codePointAt(0), merged.hints, pair, { entryOK: merged.added === 2 })
  }
  add('long-name-short-reading', '', ['山'.repeat(16), 'shan gu'], {
    doc: chosen([selected('山'.repeat(16), 'shan gu')]),
  })
  add('oversize-short-reading', '', ['shan gu'], {
    doc: chosen([selected('山'.repeat(25), 'shan gu')]),
    why: /24/,
  })
  add('old-name-two-readings', '', ['南湾', 'nan wan', 'nan1 wan1'], {
    doc: chosen([selected('南湾', 'nan wan'), selected('南湾', 'nan1 wan1')]),
  })
  add('compound-case', 'North    Pier=北岸,Sun Deck＝日台', ['North Pier', 'Sun Deck', '三角洲'], {
    doc: chosen([sign('NORTH PIER'), sign('Sun Deck'), selected('三角洲')]),
    upstream: ['北岸', '日台'],
  })
  add('same-alias-two-spellings', '辰星=晨星,宸星=晨星', ['辰星', '宸星'], { upstream: ['晨星'] })
  add('denied-bulk', '约定', ['约定'], {
    doc: chosen([{ name: 'Red Lake', excluded: true }, sign('red   lake', '红湖')]),
    blocked: ['red lake', '红湖'],
    omitted: 1,
  })
  add('denied-reading-bulk', '约定', ['约定'], {
    doc: chosen([{ name: 'Red Lake', excluded: true }, sign('红湖', 'red   lake')]),
    blocked: ['红湖', 'red lake'],
    omitted: 1,
  })
  add('denied-manual-vs-bulk', '明天=禁止发送,标准名', ['标准名'], {
    doc: chosen([sign('明天', 'ming tian')]),
    blocked: ['明天', 'ming tian'],
    omitted: 2,
  })
  add('explicit-standard', 'Red Lake=红湖', ['Red Lake'], {
    doc: chosen([{ name: 'red lake', excluded: true }]),
    upstream: ['红湖'],
  })
  add('private-section', '手填', ['手填'], {
    doc: {
      terms: [{ ...selected('限制章节', '附属读音'), sectionId: 'chapter' }],
      sections: [{ id: 'chapter', private: true }],
    },
    blocked: ['限制章节', '附属读音'],
    omitted: 1,
  })
  add('mask-placeholder', '已隐藏,禁止上传', ['已隐藏'], { blocked: ['禁止上传'], omitted: 1 })
  add('denied-before-600', '天台,' + '禁发'.repeat(2) + '=不要发送,' + '谷'.repeat(586) + ',西客站', ['天台'], {
    blocked: ['不要发送'],
    why: /600/,
    omitted: 3,
  })
  const outside = '不外传,'.repeat(150) + '边界'
  add('removed-before-600', outside, [], { blocked: ['不外传'], upstream: ['边界'], why: /600/ })
  add('prepared-removed-before-600', outside, [], {
    doc: chosen([]),
    blocked: ['不外传'],
    upstream: ['边界'],
    why: /600/,
  })
  const moreRefusals = [
    '禁止扩散',
    '不对外',
    '不准使用',
    '不要用于热词',
    '不得用作识别',
    '不要加入识别词表',
    '不要用作语音识别',
    '不要把这个信息发给外部',
    '仅本人',
    '仅限本机使用',
    '只在本地',
    '不做识别词',
    '不要发给云端',
    '不记录',
    '不同意发送',
    '此项不发',
    '不\u200b要发送',
    '不要 发 送',
    '仅本机',
    'No Sharing',
    'No Upload',
    'No Hotword',
    'Not for ASR',
    'Not For Display',
    'DoNotSend',
  ]
  for (const [i, item] of moreRefusals.entries())
    add('restricted-' + index(i), '雨点,' + item, ['雨点'], { blocked: [item], omitted: 1 })
  add('plain-positives', '分别发送器,特别发送,识别系统,不锈钢,Noisy Sender,别克汽车,不发达经济,不使用防腐剂', [
    '分别发送器',
    '特别发送',
    '识别系统',
    '不锈钢',
    'Noisy Sender',
    '别克汽车',
    '不发达经济',
    '不使用防腐剂',
  ])
  return cases
}

function opening({ id, manual, terms, doc, why, entryOK, blocked = [], upstream = [], omitted }) {
  const list = doc ? presentationHintList(doc, manual) : { hints: manual.trim() }
  const plan = termPreview(list.hints, list.exceeded)
  const preview = openingFields({ ...list, options: {} }, { mode: 'voice', speech: 'aliyun', writer: 'excerpt' })
  const session = capture(list.hints)
  try {
    const slot = session.open()
    const start = session.seen[0]
    const actual = weights(start)
    const words = instant(terms)
    const state = liveTermState(list.hints, session.run, list.exceeded)
    const expectedText = terms.length ? scripted(terms) : ''
    const text = prompt(start)
    const checks = {
      input: entryOK !== false,
      command: action(start) === 'run-task',
      preview: equal(terms, preview.terms) && equal(words, preview.hotwords),
      exclusion:
        (!why || plan.excluded.some((it) => why.test(it.reason))) &&
        (omitted === undefined || preview.omitted === omitted),
      hotwords: equal(
        words,
        actual.map(([name]) => name),
      ),
      manualWeight: actual.every(([, weight]) => weight === 5),
      prompt: text === expectedText,
      receipt: equal(preview.terms, session.run.terms) && equal(preview.hotwords, session.run.hotwords),
      active:
        equal(state.active, words) &&
        equal(
          state.textOnly,
          terms.filter((name) => name.length > 15),
        ) &&
        !state.pending.length &&
        !state.waiting.length,
      firstFrame: blocked.every((value) => !slot.first.includes(value)),
      omissions: equal(state.excluded, plan.excluded),
      allowed: [...blocked, ...upstream].every((value) => !JSON.stringify(start.payload).includes(value)),
      hidden: blocked.every((value) => !JSON.stringify([preview, plan]).includes(value)),
    }
    return {
      id,
      failed: Object.keys(checks).filter((k) => !checks[k]),
      expected: marks(terms),
      first: { units: slot.first.length, digest: hash(slot.first) },
      preview: { words: marks(preview.terms), instant: marks(preview.hotwords), omitted: preview.omitted },
      received: {
        action: action(start),
        prompt: hash(text),
        expected: hash(expectedText),
        words: actual.map(([s, w]) => [s.length, hash(s), Number.isInteger(w) ? w : null]),
      },
    }
  } finally {
    session.cancel()
  }
}

function cycle(id, checks, request, run) {
  return {
    id,
    failed: Object.keys(checks).filter((k) => !checks[k]),
    ...(request && {
      received: {
        action: action(request),
        digest: hash(prompt(request)),
        instant: marks(weights(request).map(([s]) => s)),
      },
    }),
    ...(run && {
      active: marks(run.active),
      textOnly: marks(run.textOnly),
      pending: marks(run.pending),
      removed: run.removed,
    }),
  }
}

const ready = (session, hints) => liveTermState(hints, session.run)
function deskChanges() {
  const rows = []
  let current = '甲站'
  const s = capture(current)
  try {
    s.open()
    for (let i = 0; i < 10; i++) {
      const next = '新站' + index(i)
      const longer = '区'.repeat(14) + index(i)
      const added = [current, next, longer]
      s.update(added.join(','))
      const add = s.seen.at(-1)
      const live = ready(s, added.join(','))
      rows.push(
        cycle(
          'add-' + index(i),
          {
            prompt: prompt(add) === scripted(added),
            text: equal(live.textOnly, [next, longer]),
            hotwords: !weights(add).length && equal(live.active, [current]),
            pending: equal(live.pending, [next]) && !live.waiting.length,
            continuity: s.count().starts === 1 && s.count().tasks === i + 1 && s.count().finishes === 0,
          },
          add,
          live,
        ),
      )
      s.update(next)
      const remove = s.seen.at(-1)
      const waiting = ready(s, next)
      rows.push(
        cycle(
          'remove-' + index(i),
          {
            revoked: !JSON.stringify([remove.payload, waiting]).includes(current) && waiting.removed === 1,
            prompt: prompt(remove) === scripted([next]),
            text: equal(waiting.textOnly, [next]),
            pending: equal(waiting.pending, [next]) && !waiting.waiting.length,
            continuity: s.count().starts === 1 && s.count().tasks === i + 1 && s.count().finishes === 0,
          },
          remove,
          waiting,
        ),
      )
      s.frame(2 * i + 1)
      const accepted = s.switch()
      s.frame(2 * i + 2)
      const opened = s.open()
      const fresh = ready(s, next)
      const command = s.seen.at(-1)
      rows.push(
        cycle(
          'switch-' + index(i),
          {
            changed: accepted && s.count().switches === i + 1 && s.count().tasks === i + 2,
            preserved: opened.first === next,
            newTask:
              command.header.action === 'run-task' &&
              equal(weights(command), [[next, 5]]) &&
              prompt(command) === scripted([next]),
            active:
              equal(fresh.active, [next]) && !fresh.removed && !fresh.pending.length && !fresh.waiting.length,
            continuity:
              s.count().starts === 1 &&
              !s.count().finishes &&
              equal(
                s.frames,
                Array.from({ length: 2 * i + 2 }, (_, j) => j + 1),
              ),
          },
          command,
          fresh,
        ),
      )
      current = next
    }
  } finally {
    s.cancel()
  }
  return rows
}

function outages() {
  const rows = []
  let current = '初始站'
  let s = capture(current)
  try {
    s.open()
    for (let i = 0; i < 10; i++) {
      const selected = '候车站' + index(i)
      s.update(selected)
      s.disconnect()
      rows.push(
        cycle(
          'loss-' + index(i),
          {
            noPaidRetry: s.count().finishes === 1 && s.count().tasks === 1 && s.count().starts === 1,
            lastAllowed: prompt(s.seen.at(-1)) === scripted([selected]),
          },
          s.seen.at(-1),
        ),
      )
      s.cancel()
      // Only a new presenter-initiated capture may restart the paid path.
      current = selected
      s = capture(current)
      const socket = s.open()
      const command = s.seen[0]
      const fresh = ready(s, current)
      rows.push(
        cycle(
          'restart-' + index(i),
          {
            preserved: socket.first === selected,
            active: equal(fresh.active, [selected]) && !fresh.pending.length,
            first: equal(weights(command), [[selected, 5]]) && prompt(command) === scripted([selected]),
          },
          command,
          fresh,
        ),
      )
    }
  } finally {
    s.cancel()
  }
  return rows
}

async function localOutages() {
  const rows = []
  const s = capture('初始本机', true)
  try {
    s.open()
    for (let i = 0; i < 10; i++) {
      s.update('改动前' + index(i))
      s.disconnect()
      const selection = '改动后' + index(i)
      s.update(selection + ',密码待删')
      await wait(5)
      const socket = s.open()
      rows.push(
        cycle('local-reconnect-' + index(i), {
          preserved: socket.first === selection && socket.local === selection,
          continuity: s.count().starts === 1 && !s.count().finishes && s.count().reconnects === i + 1,
          isolated: !s.seen.length,
        }),
      )
    }
  } finally {
    s.cancel()
  }
  return rows
}

function denialDuringSwitch() {
  const session = capture('起点')
  const last = '海港=仅本机,站台'
  try {
    session.open()
    session.update('环岛,西站=不要用于热词')
    const changed = session.seen.at(-1)
    session.frame(1)
    const accepted = session.switch()
    session.update(last)
    session.frame(2)
    const opened = session.open()
    const command = session.seen.at(-1)
    const live = ready(session, last)
    return cycle(
      'denied-while-switching',
      {
        refreshed: prompt(changed) === scripted(['环岛']) && prompt(command) === scripted(['站台']),
        protected:
          opened.first === '站台' &&
          !/海港|仅本机|西站|不要用于热词/u.test(JSON.stringify([changed, command, live])),
        switched: accepted && session.count().switches === 1 && session.count().tasks === 2,
        retained: equal(live.active, ['站台']) && !live.pending.length && live.excluded.length === 1,
        continuity: session.count().starts === 1 && !session.count().finishes && equal(session.frames, [1, 2]),
      },
      command,
      live,
    )
  } finally {
    session.cancel()
  }
}

// A recent public name may fill an empty slot in the live *text*
// prompt. It must not evict a manual choice or change the task hotwords.
function publicContext(size) {
  const choices = Array.from({ length: size }, (_, i) => '选词' + index(i))
  const hints = choices.join(',')
  const expected = choices.slice(0, 24)
  const words = size === 23 ? [...expected, 'CloudDeck'] : expected
  const profile = {
    writer: 'excerpt',
    records: [{ text: 'CloudDeck' }, { text: '无权发送', private: true }],
    outline: [],
  }
  const session = capture(hints)
  try {
    session.open()
    session.update(hints, profile)
    const command = session.seen.at(-1)
    const live = ready(session, hints)
    return cycle(
      'public-context-' + size,
      {
        priority: prompt(command) === scripted(words) + '最近讨论：CloudDeck',
        noNewHotword: action(command) === 'continue-task' && !weights(command).length,
        active: equal(live.active, expected) && !live.waiting.length && !live.pending.length,
        protected: !JSON.stringify(command).includes('无权发送'),
        continuity: session.count().starts === 1 && !session.count().finishes && session.count().tasks === 1,
      },
      command,
      live,
    )
  } finally {
    session.cancel()
  }
}

function duringOpen() {
  const s = capture('开场站')
  try {
    s.open('换乘站')
    const live = ready(s, '换乘站')
    return cycle(
      'during-open',
      {
        fixed: equal(weights(s.seen[0]), [['开场站', 5]]),
        refreshed: prompt(s.seen.at(-1)) === scripted(['换乘站']) && live.removed === 1,
        received: equal(live.textOnly, ['换乘站']) && equal(live.pending, ['换乘站']) && !live.waiting.length,
        continuity: s.count().starts === 1 && s.count().tasks === 1,
      },
      s.seen.at(-1),
      live,
    )
  } finally {
    s.cancel()
  }
}

export async function hintRouting() {
  const initial = scenarios().map(opening)
  const changes = [
    ...deskChanges(),
    ...outages(),
    ...(await localOutages()),
    duringOpen(),
    denialDuringSwitch(),
    ...[23, 24, 25].map(publicContext),
  ]
  const failures = [...initial, ...changes]
    .filter((row) => row.failed.length)
    .map(({ id, failed }) => ({ id, failed }))
  return { version: 3, input: 'synthetic', transport: 'in-memory', initial, changes, failures }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = await hintRouting()
  process.stdout.write(JSON.stringify(report) + '\n')
  if (report.failures.length) process.exitCode = 1
}
