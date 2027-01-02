import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createPreviewLane } from '../server/previewLane.js'
import { speechHomeFor } from '../server/speechHome.js'

const root = process.cwd()
const trial = join(root, 'trial')
const local = join(trial, 'Speech', 'preview-model')
const shared = join(speechHomeFor(root), 'preview-model')

// Observe the selected path without starting a process or touching either home.
function selected(trialDir, absent = []) {
  const stop = new Error('intercepted')
  let path
  try {
    createPreviewLane('mock', root, (_python, args) => {
      assert.deepEqual(args.slice(0, 3), ['-I', '-B', join(root, 'server', 'preview_asr.py')])
      path = args[3]
      throw stop
    }, { trialDir, present: f => !absent.includes(f) })
  } catch (e) {
    if (e !== stop) throw e
  }
  return path
}

test('edition-private previews do not change the regular recognizer or its model path', () => {
  assert.equal(selected(trial), local)
  assert.equal(selected(undefined), shared)
  assert.equal(selected(trial, [local]), shared)
  assert.equal(selected('relative'), undefined)
  assert.equal(selected({}), undefined)
})

test('a partial install cannot start a mixed preview worker', () => {
  for (const file of ['tokens.txt', 'model.int8.onnx']) {
    assert.equal(selected(trial, [join(local, file)]), undefined)
    assert.equal(selected(trial, [local, join(shared, file)]), undefined)
  }
})
