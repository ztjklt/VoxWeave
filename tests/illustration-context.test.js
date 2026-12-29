import assert from 'node:assert/strict'
import test from 'node:test'
import { fieldIllustrations } from '../src/fieldIllustrations.js'
import { objectShape } from '../src/motion/objects.js'
import { directSpeech } from '../src/motion/director.js'
import { pictureFor } from '../src/motion/album.js'
import { motionPoint } from '../src/motionScore.js'

test('口头提到团队和沟通不代表有信件', () => {
  for (const label of ['图书馆由社区团队负责', '同事们交流后决定开会', '现场发言，反馈意见']) {
    assert.notEqual(pictureFor(label)?.picture, 'mail')
  }
  assert.equal(pictureFor('打开信封')?.picture, 'mail')
})

test('逐词绘制保留符号、单位、时刻、复合外文词和中文金额', () => {
  for (const atom of ['−3.75x', '负3.5摄氏度', '－１２．５％', '18:35', '7点15分03秒', '2025-05-17', 'Input_X1.6', 'Mid-Winter', '三十二块钱']) {
    const label = '第一笔记录为' + atom + '，请核对'
    const shot = motionPoint({ kind: 'note', panel: true, label }, { label: '片段 1' })
    assert.equal(shot.parts.join(''), label)
    assert.ok(shot.parts.includes(atom + '，'), atom)
  }
})

const picture = (label, extra) =>
  fieldIllustrations([{ id: 'row', panel: true, kind: 'note', w: 520, label, ...extra }]).get('row')

test('显式关系留给关系线，不能用句子第一个物件代替整层结构', () => {
  for (const text of [
    '先批注，然后再开会',
    '座谈与讨论并列',
    '制造厂的验收与回访同时推进',
    '采购预算包括录音成本',
    '化验比听写更慢',
    '景点客流与单车投放相关',
    '录音是为了留下原始材料',
    '因为发货所以打印运单',
  ]) assert.equal(picture(text), undefined, text)
  assert.equal(picture('志愿者发放问卷').kind, 'checklist')
})

test('意象、延期、同形词及程序术语均不提示已发生的物理动作', () => {
  for (const label of [
    '代码采用倒排索引',
    '表格列里写明版本号',
    '文档里的章节只是一个代号',
    '讨论延期',
    '创意还是比喻',
    '工厂像一座城',
    '编码授权码',
    '切换测试环境',
  ]) assert.equal(picture(label), undefined, label)
})

test('保留可见动作对应的小画，地点和转述建议不能抢占另一对象', () => {
  assert.equal(picture('教学中心给全员发放试管').kind, 'lab')
  assert.equal(picture('工厂员工开始配音').kind, 'mic')
  assert.equal(picture('教室里开会').kind, 'circle')
  assert.equal(picture('意见箱里收集了建议').kind, 'feedback')
  assert.equal(picture('建议收集用户反馈'), undefined)
  assert.equal(picture('收集用户反馈', { detail: '有人建议收集用户反馈' }), undefined)
  assert.equal(picture('工厂举行开放日').landscape, 'work')
})

test('商品后缀有歧义时只画通用标签，有单价和明确归属的印刷品可以作为商品', () => {
  for (const term of ['奖杯', '面包', '证书', '数据包', '机箱', '框架', '说明书', '铺垫'])
    assert.equal(objectShape(term), 'tag', term)
  const rows = ['这张发票。', '第一笔18元。', '一个18元的画册。', '下面展示明信片。']
  const shots = directSpeech(rows.map((text, id) => ({ text, id })))
  assert.equal(shots[2].owner, 0)
  assert.equal(shots[2].items[0].label, '画册')
  assert.equal(shots[3].kind, 'print')
})

test('金额否认、按单位核算和撤权语境均不画账单', () => {
  for (const label of ['收据不是二十元。', '账单并非 12 元。', '单车成本下降。', '这份收据不再公开。'])
    assert.equal(picture(label), undefined, label)
  assert.equal(picture('收据', { detail: '原件不能继续公开' }), undefined)
  assert.equal(picture('采购成本为38元').kind, 'receipt')
})
