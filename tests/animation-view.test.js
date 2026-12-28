import test from 'node:test'
import assert from 'node:assert/strict'
import {
  animationDuration,
  assetCaption,
  frameAt,
  FRAME_MS,
  motionLabels,
  sceneLabels,
} from '../src/animationView.js'

test('frameAt cycles local sequence frames deterministically', () => {
  const asset = { kind: 'frames', src: ['/art/ink-agree0.webp', '/art/ink-agree1.webp', '/art/ink-agree2.webp'] }
  assert.equal(frameAt(asset, 0), '/art/ink-agree0.webp')
  assert.equal(frameAt(asset, FRAME_MS), '/art/ink-agree1.webp')
  assert.equal(frameAt(asset, FRAME_MS * 2), '/art/ink-agree2.webp')
  assert.equal(frameAt(asset, FRAME_MS * 3), '/art/ink-agree0.webp')
  assert.equal(frameAt({ kind: 'sprite', src: '/art/ink-money.webp' }, FRAME_MS * 5), '')
})

test('duration and labels stay inside validated ranges', () => {
  assert.equal(animationDuration({ duration: 2.6 }), 2600)
  assert.equal(animationDuration({ duration: 99 }), 2600)
  assert.equal(animationDuration({}), 2600)
  assert.equal(sceneLabels.trend, '趋势变化')
  assert.equal(motionLabels.rise, '上升')
  assert.equal(assetCaption({ caption: '赞同' }), '赞同')
  assert.equal(assetCaption({ label: '9.3%' }), '9.3%')
})
