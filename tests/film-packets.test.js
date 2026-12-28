import assert from 'node:assert/strict'
import test from 'node:test'
import { filmPackets } from '../scripts/lecture-replay/film-packets.mjs'

const make = (order, origin = 0) => order.map((frame, i) => ({
  pts_time: (origin + frame / 30).toFixed(6),
  dts_time: (origin + (i - 2) / 30).toFixed(6),
  flags: frame === 0 ? 'K__' : '___',
  data_hash: 'SHA256:' + String(Math.abs(frame)).padStart(64, '0'),
}))

test('母片和片段按显示时间比对，允许 B 帧与负解码时间', () => {
  const from = filmPackets(make([-2, -1, 0, 4, 2, 1, 3, 5], 374), 374, 5 / 30)
  assert.deepEqual(from, filmPackets(make([0, 4, 2, 1, 3]), 0, 5 / 30, true))
  assert.deepEqual(from, make([0, 1, 2, 3, 4]).map(p => p.data_hash))
})

test('切点不独立、预卷、丢帧、重复 PTS 和解码顺序错误均不能通过', () => {
  const check = rows => filmPackets(rows, 0, 3 / 30, true)
  for (const order of [[1, 0, 2], [-1, 0, 1, 2], [0, 1], [0, 1, 1], [0, 1, 2, 3]]) {
    assert.throws(() => check(make(order)))
  }
  const frames = make([0, 2, 1])
  frames[0].flags = '___'
  assert.throws(() => check(frames), /关键帧/)
  frames[0].flags = 'K__'
  frames[2].dts_time = frames[1].dts_time
  assert.throws(() => check(frames), /解码顺序/)
})
