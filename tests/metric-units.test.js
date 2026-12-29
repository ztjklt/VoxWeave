import assert from 'node:assert/strict'
import test from 'node:test'
import { fastMetric, metricForPoint } from '../src/engine/metrics.js'

test('a full count unit survives at both ends and in the correction', () => {
  const row = { speaker: '甲', text: '参观客流从128人次降至116人次。' }
  const first = fastMetric(row)
  assert.deepEqual(first?.mark, { kind: 'pair', a: 128, b: 116, unit: '人次' })
  assert.deepEqual(metricForPoint(first.label, first.text)?.mark, first.mark)
  assert.equal(first.deltaLabel, '减少12人次')
  const correction = (unit) => fastMetric({ speaker: '甲', text: '更正为115' + unit }, row, first)
  assert.deepEqual(correction('人次')?.mark, { ...first.mark, b: 115 })
  assert.equal(correction('人'), null)
  assert.equal(correction('次'), null)
})

test('mixed, trailing and contradictory quantities never become an immediate pair', () => {
  const intro = '参观客流从128人次降至'
  for (const suffix of ['116人', '116次', '116人次第3期', '116人次往北', '116人次，新增7人次', '116人次，减少12人']) {
    const text = intro + suffix
    assert.equal(fastMetric({ text }), null, suffix)
    assert.equal(metricForPoint('参观客流', text), null, suffix)
  }
  for (const unit of ['人', '人次', '次', '万人']) {
    assert.equal(fastMetric({ text: '参观人数从24' + unit + '升至40' + unit })?.mark.unit, unit)
  }
})

test('an example or assumption cannot lose its scope through a title or a split', () => {
  for (const cue of ['倘若', '只要', '据称', '有待核实，', '例如', '假设', '暂缓公开，']) {
    const title = cue + '参观客流'
    const change = '从128人次降至116人次'
    assert.equal(fastMetric({ text: title + change }), null, cue)
    assert.equal(fastMetric({ text: change }, { text: title }), null, cue)
    assert.equal(metricForPoint(title, change), null, cue)
    assert.equal(fastMetric({ text: change }, { text: '首场结束。但是' + cue + '下午，参观客流' }), null, cue)
  }
  const actual = fastMetric({ text: '从128人次降至116人次' }, { text: '首场结束。但是到了下午，参观客流' })
  assert.equal(actual?.mark.unit, '人次')
  assert.equal(fastMetric({ text: '不锈钢产量从12吨升至15吨' })?.mark.unit, '吨')
})
