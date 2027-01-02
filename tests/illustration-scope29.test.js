import assert from 'node:assert/strict'
import test from 'node:test'
import { fieldIllustrations, objectArt } from '../src/fieldIllustrations.js'
import { pictureFor, livingDetail, illustrateRows } from '../src/motion/album.js'
import { reserveText } from '../src/illustrationLexicon.js'

// Extra synthetic counterexamples after the first revision. Separate from
// the frozen study and the earlier, pre-registered supplemental guard tests.
const card = (label, detail, extra) => ({
  kind: 'note',
  w: 540,
  panel: true,
  id: 'p',
  label,
  detail,
  ...extra,
})
const icon = (...args) => fieldIllustrations([card(...args)]).get('p')
const preview = (text) => livingDetail({ text, serial: 1 }, { text, serial: 1 })
const proposal = (text, word, picture) => {
  const shots = []
  const node = { id: 'p', text, role: 'claim' }
  illustrateRows([node], [node], shots, new Map(), new Map([['p', { word, picture }]]))
  return shots[0]
}

test('日期不能把已取消的交易或未发生的活动变为日历、账页或金额依据', () => {
  for (const s of [
    '周五的转账已取消',
    '周三的扣款计划已经取消',
    '周末不举办书展',
    '周一未开会',
    '读者从来没来过图书馆',
    '原定周六的论坛已取消，改日再讨论',
  ])
    assert.equal(icon(s), undefined, s)
  for (const s of ['周末活动尚未取消', '周三的讲座已取消', '展览周六开幕'])
    assert.equal(icon(s)?.kind, 'calendar', s)
  assert.equal(icon('收到货款后转账15元').money[0].text, '15元')
})

test('没有授权、否认整句与否定谓语不得被改口后的肯定名词、短标签或建议图绕过', () => {
  for (const [s, word, id] of [
    ['我没说这不是一本小说，而是一张照片', '照片', 'camera'],
    ['没有获得授权这不是一本书籍，是一台相机', '相机', 'camera'],
    ['未获得授权这不是一部影片，是一只闹钟', '闹钟', 'clock'],
    ['并未确认这不是一张照片，而是一封信件', '信件', 'mail'],
    ['没发邮件', '邮件', 'mail'],
    ['我从来没来过图书馆', '图书馆', 'book'],
  ]) {
    assert.equal(pictureFor(s), undefined, s)
    assert.equal(preview(s), undefined, s)
    assert.equal(proposal(s, word, id), undefined, s)
    assert.equal(icon(word, s), undefined, s)
  }
  assert.equal(pictureFor('我没去过书店，现在在河畔')?.word, '河畔')
  assert.equal(pictureFor('并非一张海报，而是一台电脑')?.word, '电脑')
})

test('大写数字、前置付款动词与带空白的符号仍属于被否认的数额', () => {
  for (const s of [
    '收据不是人民币壹佰元',
    '发票上并非实付六十元',
    '付款并非 ＄ − ８０ 元',
    '额度不等于负壹万圆',
    '转账不是已付九十元',
    '本次成本并非实付的八十元',
  ]) {
    assert.equal(reserveText(s), true, s)
    assert.equal(pictureFor(s), undefined, s)
    assert.equal(icon(s), undefined, s)
  }
  assert.equal(icon('账单约为百元').money, undefined)
  assert.equal(icon('账单合计八十元').money[0].text, '八十元')
})

test('物件入口不独立接收复核、撤回和私密材料，不消耗整组对应图位', () => {
  for (const flag of [
    'private',
    'speakerReview',
    'provisional',
    'withdrawn',
    'partial',
    'draft',
    'captionCheck',
    'gapReview',
  ]) {
    assert.equal(objectArt(card('已扣款18元', '', { [flag]: true })), undefined, flag)
    assert.equal(icon('展馆有新活动', '', { [flag]: true }), undefined, flag)
  }
  assert.equal(objectArt(card('已扣款18元', '', { final: false })), undefined)
  assert.equal(icon('已扣款18元', '原文“已扣款18元”'), undefined)
})
