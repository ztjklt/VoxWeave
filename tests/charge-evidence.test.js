import test from 'node:test'
import assert from 'node:assert/strict'
import { checkedOutline } from '../src/engine/claimChecks.js'

function accepts(text, point, label = '日常开销', span = text) {
  const row = { sourceId: 'r1', revision: 1, text, speaker: '甲', recorded: true }
  const outline = [{ label, points: [point], pointSources: [0] }]
  const start = text.indexOf(span)
  assert.ok(start >= 0)
  const result = { outline, audit: { accepted: [{ ref: 0, start, end: start + span.length }] } }
  const live = { records: [row], outline: [], sources: {} }
  return !!checkedOutline(live, [0], result, live.records, outline, new Set()).length
}

test('相同金额不证明同一笔、相同收款人或同一张发票', () => {
  for (const cash of ['三十元', '28元', '18块', '25块钱', '0.8万元']) {
    const a = '摄影收费' + cash, b = '布景收费' + cash
    const text = a + '，' + b + '。'
    assert.ok(accepts(text, b))
    assert.ok(!accepts(text, '录音收费' + cash))
    assert.ok(!accepts(text, '同一笔还有' + b))
    assert.ok(!accepts(text, b, '同一张发票'))
    assert.ok(!accepts('其余支出合并开票。' + text, b, '合并开票', text))
    assert.ok(accepts(a + '，同一笔还有' + b + '。', b, '同一笔'))
    assert.ok(!accepts('预计' + b + '。', b))
  }
})

test('金额短语绑定原项目，否定和明确关系原样保留', () => {
  const text = '航运收费61块，物流收费25块。'
  assert.ok(accepts(text, '航运的61块费用'))
  assert.ok(!accepts(text, '航运的25块费用'))
  const denial = '两者不是同一笔，包装收费19元'
  assert.ok(accepts(denial + '。', denial))
  assert.ok(!accepts(denial + '。', denial, '同一笔'))
  assert.ok(accepts('存货还有12块木板。', '存货还有12块木板'))
})
