import test from 'node:test'
import assert from 'node:assert/strict'
import { captionChannel, captionDraft } from '../src/fieldVoice.js'

test('混读量级、空间与时间冲突、未完的数量只延后当前草稿尾部', () => {
  for (const [before, tail] of [
    ['仓库里还有', '400百多箱配件'],
    ['安装了', '1600千多的设备'],
    ['总占地大约有', '八十分钟'],
    ['场地面积', '45分钟'],
    ['这片耕地大概有', '六十多分钟。'],
    ['我们打算采购', '8'],
    ['志愿者正在发放', '240'],
  ]) {
    const value = before + tail
    assert.equal(captionDraft(value), before)
    const seen = [], turn = {}
    const channel = captionChannel(null, () => 0)
    channel.configure('measure', true)
    channel.subscribe(e => seen.push(e.text))
    channel.text(value, false, turn)
    channel.text(value, true, turn)
    assert.deepEqual(seen, [before, value])
  }
})

test('不延后完整数量、合法时长、跨逗号的后文或普通商品编号', () => {
  for (const value of [
    '影片长度约有九十分钟', '课程长度45分钟', '到目的地大约有十分钟',
    '测量高度用了三分钟', '另一块地还剩十分钟', '我们在空地坐了五分钟',
    '排练时间大概有四十分钟', '采购了几百多件设备', '采购800台', '投放28张优惠券',
    '展位号为2108', '今日预算1200元', '运送203件货物。', '试种20亩',
    '明细为300百多吨，已请他修正', '总面积大概有30公顷', '40亿元', '2.3万件',
  ]) assert.equal(captionDraft(value), value)
})
