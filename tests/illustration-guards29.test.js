import assert from 'node:assert/strict'
import test from 'node:test'
import { fieldIllustrations, objectArt, bookOpening } from '../src/fieldIllustrations.js'
import { reserveText } from '../src/illustrationLexicon.js'
import { layoutField } from '../src/fieldLayout.js'
import { plates } from '../src/inkArt.js'
import { illustrateRows, livingDetail } from '../src/motion/album.js'
import { stagePerformances } from '../src/motion/score.js'
import { frozen, pictures } from './fixtures/motion-audit29.js'

// New synthetic guard cases only. No additions to the original 120, no
// normalization of the expected answer by production code.
const note = (label, detail = '', extra = {}) => ({
  id: 'mark',
  kind: 'note',
  panel: true,
  w: 560,
  label,
  detail,
  owner: 'topic',
  ...extra,
})
const staticArt = (...args) => fieldIllustrations([note(...args)]).get('mark')
const point = (text, patch) => ({ id: 'p', role: 'claim', text, ...patch })
function map(item, publish = true) {
  const graph = {
    engineVersion: 2,
    theme: 'ink',
    sceneMode: 'talk',
    narrated: true,
    activeId: item.id,
    branches: [{ id: 'b', label: '片段 1', groups: [{ id: 'g', label: '', items: [item] }] }],
  }
  if (publish) stagePerformances(graph)
  const copy = structuredClone(graph)
  const compact = layoutField(graph, { simpleMotion: true }).byId.get(item.id)
  const full = layoutField(graph, { simpleMotion: false }).byId.get(item.id)
  assert.deepEqual(graph, copy)
  return { compact, full }
}
const snapshot = (label, word, picture) => ({
  id: 'p',
  owner: 'p',
  kind: 'spread',
  phrase: label,
  source: label,
  word,
  picture,
  action: 'introduce',
  items: [],
})
const live = (text) => livingDetail({ text, serial: 12 }, { text, serial: 12 })
const blocked = [
  ['转述同事的话，发通知书', '发通知书'],
  ['图书馆开放的消息未经证实'],
  ['据传周日开幕'],
  ['她说店里已扣款九元'],
  ['这是一句引文「收款38元」', '收款38元'],
  ['开始时收到的转账并不属实'],
  ['并未收到这笔转账', '收到这笔转账'],
  ['没有扣款，后来也没付款'],
  ['尚未支付28元'],
  ['我不打算展示这张账单', '这张账单'],
  ['报价没有核实，先留着收据', '收据'],
  ['讲座已取消，今天不做训练'],
  ['原定周三开展的活动已经取消，稍后另行通知'],
  ['网传周五的音乐会停办'],
  ['听说有人骑车去书店'],
  ['居民并非在地铁站等车'],
  ['不要向外展示这份文件夹', '文件夹'],
  ['引用老师的话“要到工厂”', '工厂'],
  ['若批准再上传硬盘文件'],
  ['“按下计时器”是一句提示'],
  ['我不是在阅读教材'],
  ['这只是传言，不可确认是否到账'],
  ['书展这个词的含义'],
  ['别再给大家展示会场图', '会场图'],
]
const denials = [
  '不是一元，是六元的预算',
  '付款并非一百元，而是五十元',
  '账单不是３８元',
  '不是一万元的费用',
  '这笔支出不等于￥12',
  '信用卡扣款不是－５元',
  '收据并非负三元',
  '收据不是一块钱，是两块钱',
  '发票并非 1.2 万元',
  '小票不是一张三十元的票，而是一张照片',
  '不是一张百元的代金券，是一本小说',
  '这份账单不是一张订单，是两张订单',
  '不是一本账单，而是三百元的支出',
  '这笔付款不是一封邮件里的数额，而是72元',
  '收据不是一\u200b万元',
  '收款不等于 ＋ ２８ 元',
  '账单并非一 千元，而是九百元',
]
const positives = [
  ['今天收到了通知书', 'mailbox'],
  ['刚从书店出来', 'book'],
  ['周二举办讲座', 'calendar'],
  ['讲座已取消。', 'calendar'],
  ['下午有一场化学实验', 'lab'],
  ['在教室开会', 'circle'],
  ['我在听证会发表看法', 'meeting'],
  ['工厂车间正在转型', 'work'],
  ['成功转账26元', 'receipt'],
  ['电子钱包已经开通', 'wallet'],
  ['现场演示查不到旧档案', 'search'],
  ['摄像机对准了舞台', 'film'],
  ['反馈表里收到了建议', 'feedback'],
  ['我在书店买了《付款八元》', 'book'],
  ['正在播放《周五那笔交易》这部电影', 'film'],
  ['提交了《门票扣款》这份研究报告', 'report'],
]

test('07c 原数据和全部分母保留，静态负例、动态错配与简洁漏图归零', (t) => {
  frozen()
  const result = pictures()
  t.diagnostic(
    JSON.stringify({
      compact: result.compact,
      static: result.staticNegatives,
      anyStatic: result.staticPositiveCount,
    }),
  )
  assert.deepEqual(result.compact.errors, [])
  assert.equal(result.compact.correct, 60)
  assert.deepEqual(result.staticNegatives, [])
  assert.deepEqual(result.compactFallback, [])
  assert.equal(result.staticPositiveCount, 17)
})

test('新增独立合成负例必须在物件和题材回退之前拦截，详细语境不能被截短标签绕过', (t) => {
  const wrong = []
  for (const [i, [detail, text = detail]] of blocked.entries()) {
    const item = note(text, detail)
    const copy = structuredClone(item)
    const obj = objectArt(item)
    const art = fieldIllustrations([item]).get(item.id)
    if (obj || art) wrong.push([i + 1, obj?.kind, art?.kind || art?.landscape])
    assert.deepEqual(item, copy)
  }
  t.diagnostic(JSON.stringify({ blocked: blocked.length, wrong }))
  assert.deepEqual(wrong, [])
})

test('否定数额、单位与多项数量不能被“一＋量词”的修正放行', (t) => {
  const wrong = []
  for (const [i, label] of denials.entries()) {
    const shots = []
    illustrateRows([point(label)], [point(label)], shots, new Map())
    if (!reserveText(label) || staticArt(label) || shots.length || live(label))
      wrong.push([i + 1, reserveText(label), staticArt(label)?.kind, shots[0]?.picture, live(label)?.picture])
  }
  t.diagnostic(JSON.stringify({ denials: denials.length, wrong }))
  assert.deepEqual(wrong, [])
})

test('明确肯定的实物在详细和简洁均可选，不能用旧物、仅否认、待定或问句复用过期图', (t) => {
  const pairs = [
    ['这不是一台电脑，而是一架相机', 'camera', '电脑', 'engine'],
    ['我看到的并非一张照片，而是一封邮件', 'mail', '照片', 'camera'],
    ['不是一册小说，是一支麦克风', 'sound', '小说', 'book'],
    ['并非一台服务器，而是一只闹钟', 'clock', '服务器', 'cloud'],
  ]
  const wrong = []
  for (const [i, [text, expected, oldWord, oldArt]] of pairs.entries()) {
    const { compact, full } = map(point(text))
    const stale = map(point(text, { performance: snapshot(text, oldWord, oldArt) }), false).compact
    if (
      compact.performance?.picture !== expected ||
      full.performance?.picture !== expected ||
      stale.performance
    )
      wrong.push([i + 1, compact.performance?.picture, full.performance?.picture, stale.performance?.picture])
    assert.equal(compact.label, text)
  }
  t.diagnostic(JSON.stringify({ affirmative: pairs.length, wrong }))
  assert.deepEqual(wrong, [])
  for (const [text, detail] of [
    ['我没拿出那封邮件'],
    ['这不是一本小说'],
    ['不是一台电脑，而是一本小说吗？'],
    ['他引用“说到一本小说”'],
    ['这是一本小说', '据说这是一本小说'],
    ['这是一本小说', '这不是一本小说'],
    ['这是一本小说', '这段不上屏，这是一本小说'],
    ['这是一本小说', '如果这是一本小说，就展示它'],
    ['这是一本小说', '这是一本小说，数值并非11元'],
  ]) {
    const word = text.includes('邮件') ? '邮件' : '小说'
    const shot = snapshot(text, word, word === '邮件' ? 'mail' : 'book')
    assert.equal(
      map(point(text, { detail, performance: shot }), false).compact.performance,
      undefined,
      detail || text,
    )
  }
})

test('有证据的场景、金额和单独的明确取消保留，书名内部不能产生金额', (t) => {
  const wrong = []
  for (const [i, [label, kind]] of positives.entries()) {
    const result = staticArt(label)
    if ((result?.kind || result?.landscape) !== kind) wrong.push([i + 1, result?.kind || result?.landscape])
  }
  t.diagnostic(JSON.stringify({ positives: positives.length, wrong }))
  assert.deepEqual(wrong, [])
  assert.deepEqual(staticArt('我已付款 28.50元').money, [{ start: 5, text: '28.50元' }])
  assert.deepEqual(staticArt('《转账七元》这本书的发票是15元').money, [{ start: 13, text: '15元' }])
  assert.equal(staticArt('账单上大约是15元').money, undefined)
  assert.equal(staticArt('周末活动已取消').cancelled, '已取消')
  assert.equal(staticArt('周末活动尚未取消').cancelled, '')
  assert.equal(staticArt('周末活动已经恢复').cancelled, '')
  assert.equal(staticArt('讲座已取消', '传言讲座已取消'), undefined)
})

test('自动素材和封面也要服从原话，作者给图不被替换；被拒绝的图不消耗下个有效位置', () => {
  assert.equal(bookOpening({ opening: true, label: '据说举办书展' }), false)
  assert.equal(bookOpening({ opening: true, label: '春季书展' }), true)
  const label = '书展本周开始',
    detail = '有人说书展本周开始'
  const photo = point(label, { detail, image: plates.lake, autoPhoto: true })
  assert.equal(map(photo).compact.image, undefined)
  assert.equal(map({ ...photo, autoPhoto: false }).compact.image, plates.lake)
  const items = [note('发通知书', '只是引用“发通知书”'), note('收到通知书', '', { id: 'next' })]
  assert.deepEqual([...fieldIllustrations(items).keys()], ['next'])
})
