import test from 'node:test'
import assert from 'node:assert/strict'
import { visibleCamera } from './listen-camera.mjs'

const at = (time, x, cover = '') => ({ time, audience: { camera: [x, 0, 1, cover] } })

test('按原声时钟统计两次移动，静止帧与单帧重排不计入移动', () => {
  const motion = visibleCamera([at(0, 1), at(.9, 1), at(1, 2), at(1.1, 3),
    at(1.2, 3), at(2.8, 5), at(3.05, 7)], 'audience', 374)
  assert.equal(motion.segments, 2)
  assert.equal(motion.medianDurationMs, 175)
  assert.equal(motion.medianGapMs, 1700)
  assert.deepEqual(motion.underOneSecond, [])
  assert.equal(motion.moves[0].from, 375000)
})

test('阅读卡遮挡时不把画布复位算作飞行，恢复后单独计数', () => {
  const frames = [at(0, 0), at(.1, 10), at(.15, 100, 'listening'), at(.2, 110),
    at(.25, 120), at(.3, 900, 'pair'), at(.35, 900)]
  const motion = visibleCamera(frames, 'audience')
  assert.equal(motion.segments, 2)
  assert.deepEqual(motion.underOneSecond, [200])
  assert.equal(visibleCamera(frames, 'presenter'), null)
})
