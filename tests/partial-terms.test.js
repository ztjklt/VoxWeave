import assert from 'node:assert/strict'
import test from 'node:test'
import { glossary } from '../src/terms.js'

const recordedTerms = '河涌=河冲/合冲/合葱/河葱/核充/核葱、红树=红素'
const approvedTerms = recordedTerms.replace('核葱', '核葱/核冲')

test('本场允许老树同音字时，需等到林木数量和砍伐语境同时成立', () => {
  const heard = '研究发现其实很多老书都可能会给砍了听可行'
  const { correct } = glossary('老树=老书')
  assert.equal(glossary('老树').correct(heard), heard)
  assert.equal(correct(heard), '研究发现其实很多老树都可能会给砍了听可行')
  assert.equal(correct('沿线三棵老 书被砍倒'), '沿线三棵老树被砍倒')
  for (const text of ['很多老书', '许多老书会被砍价', '一批老书给砍了半价', '书店里很多老书会被砍掉',
    '这些老书是孤本', '很多老书的预算要砍掉', '很多老书可能会给砍', '一批老书记的采访']) {
    assert.equal(correct(text), text)
  }
})

test('同一临时字幕只使用本场明确配置且无歧义的别名', () => {
  const partial = '有五条核冲'
  for (const hints of ['', '河涌、红树', recordedTerms, '河涌=核冲、核充=核冲', '河涌=核冲、核冲']) {
    assert.equal(glossary(hints).correct(partial), partial)
  }
  const book = glossary(approvedTerms)
  assert.equal(book.prompt, '河涌、红树')
  assert.equal(book.correct(partial), '有五条河涌')
  for (const tail of ['基本', '基本给填', '基本给填满', '基本给填满，上面', '被填满了水', '基本给填埋', '没有被填埋'])
    assert.equal(book.correct(partial + tail), '有五条河涌' + tail)
  assert.equal(book.correct('河冲填满'), '河冲填满')
  assert.equal(book.correct('有5条河冲基本给填满，上面'), '有5条河涌基本给填满，上面')
})

test('明确量词和湿地动作可校对分词空格，仅替换别名所占字符', () => {
  const { correct } = glossary(approvedTerms)
  for (const alias of ['河 冲', '合冲', '合 葱', '河葱', '核充', '核葱', '核　冲']) {
    assert.equal(correct('当时有 8 条原生态的' + alias + '，'), '当时有 8 条原生态的河涌，')
  }
  assert.equal(correct('核\t冲基本给填埋'), '河涌基本给填埋')
  assert.equal(correct('两岸的300多亩红 素也会保留下来'), '两岸的300多亩红树也会保留下来')
  for (const part of ['也还', '也还行', '也还好。', '也还在而且我们发现']) {
    assert.equal(correct('沿岸有300多亩的红素' + part), '沿岸有300多亩的红树' + part)
  }
  assert.equal(correct('红素也还行，胆红素也还好'), '红素也还行，胆红素也还好')
  assert.equal(correct('五条核冲、约七百亩的红素给砍了'), '五条河涌、约七百亩的红树给砍了')
  assert.equal(correct('重建后补种红素。'), '重建后补种红树。')
})

test('新字到达后重新判断，专业词、跨行和缺乏语境的片段保留原样', () => {
  const { correct } = glossary(approvedTerms)
  for (const line of [
    '有五条核', '有五条核冲突记录', '有五条核 冲击波数据', '核充电模块', '复核冲突',
    '黄河冲积平原', '两条河冲走了堤岸', '三条河冲刷河床', '这是综合冲洗设备',
    '有五条。核冲', '有五条核\n冲', '红素', '血红素、胆红素和藻红素',
    '湿地采样测定胆红 素', '红素保留时间', '核冲这个术语怎么写', '五条核冲_测试记录',
  ]) assert.equal(correct(line), line)
  const protectedBook = glossary(approvedTerms + '、核冲填埋实验')
  assert.equal(protectedBook.correct('核 冲填埋实验'), '核 冲填埋实验')
  const ordinary = glossary('良渚=梁主')
  assert.equal(ordinary.correct('梁主与梁 主'), '良渚与梁 主')
})
