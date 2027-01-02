import test from 'node:test'
import assert from 'node:assert/strict'
import { focusedOriginal, posterShortcut } from '../src/engine/posterControl.js'
import { createHintScope } from '../src/engine/hintScope.js'
import { microphoneLink } from '../src/recording.js'
import { posterContext } from '../src/posterVeto.js'
import { presentationCue } from '../src/presentation.js'
import { releaseRecommendations } from '../src/presentationGrant.js'
import { presentationHints } from '../src/presentationMaterials.js'

const card = { id: 'a', title: '木版套色示意图', keywords: '', visibility: 'auto', src: 'data:image/png;base64,QQ==' }

test('先点明获准原图再引述，朗读提示只保护下一句，不能替代身份或权限', () => {
  const start = '请大家打开' + card.title
  const line = start + '，接下来我要复述一段原话。'
  assert.equal(presentationCue(line, [card]), card)
  assert.equal(posterContext(line), 'quote')
  for (const tail of ['下面引用她的一句话。', '我们来模拟一下。', '接下来我会模仿他的语气。', '他按稿子念道。'])
    assert.equal(posterContext(start + '。' + tail), 'quote', tail)
  assert.equal(posterContext(start + '。刚才的原文已读完。'), undefined)
  for (const previous of ['我来念一段原文', '原句如下：', '如果允许', '请先不要'])
    assert.equal(presentationCue(line, [card], previous), null, previous)
  for (const tail of ['上一句话是台词', '这是我念的原文', '我没让你展示', '要等主持人通知', '如果获准再说',
    '稍后再放：我来读两句', '先别放：我来念一句原话', '未经许可：我来读一段原文', '可以吗？'])
    assert.equal(presentationCue(start + '，' + tail, [card]), null, tail)
  for (const patch of [{ visibility: 'private' }, { excluded: true }, { quickGranted: true }, { region: {} }])
    assert.equal(presentationCue(line, [{ ...card, ...patch }]), null)
  assert.equal(presentationCue(line, [card, { ...card, id: 'b', title: '未校版' }]), null)
})

test('手动暂停只针对讲者当前看见的同一原图，不继承过期画面或改变撤图记录', () => {
  const point = { id: 'p', poster: true, image: card.src }
  const graph = p => ({ activeId: p.id, revision: 3, branches: [{ groups: [{ items: [p] }] }] })
  const session = Object.freeze({ id: 'take' })
  const projection = { sessionId: session.id, graph: graph(point), posterSources: [card.src] }
  const art = { sessionId: session.id, focusId: point.id, revision: 3, visible: [{ pointId: point.id }] }
  assert.ok(focusedOriginal(session, projection, graph(point), art))
  for (const change of [{ posterPartial: true }, { image: 'other' }, { id: 'p2' }, { poster: false }])
    assert.equal(focusedOriginal(session, projection, graph({ ...point, ...change }), art), false)
  for (const change of [{ visible: [] }, { revision: 2 }, { sessionId: 'other' }])
    assert.equal(focusedOriginal(session, projection, graph(point), { ...art, ...change }), false)
  assert.equal(focusedOriginal(session, { ...projection, failed: true }, graph(point), art), false)
  assert.equal(session.posterHolds, undefined)
})

test('快捷键分类隔离暂停与撤下，忽略输入框、组合输入、重复和非可信事件', () => {
  // Pure predicate only. No DOM event is dispatched or presenter action invoked.
  const key = { code: 'KeyB', isTrusted: true, altKey: true, shiftKey: true }
  assert.equal(posterShortcut(key), 'pause')
  assert.equal(posterShortcut({ ...key, code: 'KeyH' }), 'remove')
  for (const patch of [{ isTrusted: false }, { repeat: true }, { defaultPrevented: true }, { isComposing: true },
    { keyCode: 229 }, { altKey: false }, { metaKey: true }, { ctrlKey: true }, { getModifierState: () => true },
    { composedPath: () => [{ isContentEditable: true }] }, { target: { matches: () => true } }])
    assert.equal(posterShortcut({ ...key, ...patch }), undefined)
})

test('撤一键授权后保留手选，旧读音不得从提纲、最近定稿或重开资料中回到文字提示', () => {
  const manual = '叶脉计'
  const doc = { cards: [card, { ...card, id: 'b', quickGranted: true }],
    terms: [{ name: '沙丘仪', reading: '沙秋仪', quickGranted: true, selected: true },
      { name: '温标', selected: true }] }
  const guard = createHintScope(presentationHints(doc, manual))
  const clean = releaseRecommendations(doc)
  const hints = presentationHints(clean, manual)
  assert.equal(clean.cards[0], card)
  assert.equal(clean.cards[1].visibility, 'private')
  assert.equal(hints, '叶脉计,温标')
  assert.ok(guard.update(hints))
  const before = { hints, recent: [{ text: '沙 秋 仪' }, { text: '叶脉计' }],
    outline: [{ label: '沙丘仪', points: ['规格'] }, { label: '温标', points: ['沙\u200b丘仪', { text: '沙秋仪' }, '校正'] }] }
  for (const scope of [guard, createHintScope(hints, clean.terms)])
    assert.deepEqual(scope.filter(before), { hints, recent: [{ text: '叶脉计' }],
      outline: [{ label: '温标', points: ['校正'] }] })
  guard.update(hints + ',沙丘仪')
  assert.equal(guard.filter(before).outline.length, 2)
  assert.equal(guard.filter(before).recent.length, 1)
  assert.equal(before.recent.length, 2)
})

test('撤权包持续失败时停止发送，不开第二条连接，收尾时只清除旧权限', () => {
  for (const draining of [false, true]) {
    const sent = [], errors = []
    let attempts = 0
    const ws = { readyState: 1, close() { this.readyState = 3 }, send(value) {
      if (String(value).startsWith('context:') && !draining) { attempts++; throw Error('closed') }
      sent.push(value)
    } }
    const link = microphoneLink({ service: 'aliyun', hints: '旧词', start() {}, report() {},
      finish: reason => errors.push(reason), connect: () => ws })
    try {
      ws.onopen()
      ws.onmessage({ data: '{"ready":true}' })
      if (draining) link.stop()
      link.updateContext({ hints: '新词', recent: [{ text: '旧词' }] })
      if (draining) assert.equal(sent.at(-1), 'context:{"hints":""}')
      else {
        assert.equal(attempts, 2)
        assert.match(errors[0], /已停止收音/)
        assert.equal(ws.readyState, 3)
      }
    } finally { link.cancel() }
  }
})
