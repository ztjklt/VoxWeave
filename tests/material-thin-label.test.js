import test from 'node:test'
import assert from 'node:assert/strict'
import { uncertainLabel } from '../src/materialPrivacy.js'

test('a single uncertain thin stroke is cause for review, never text correction', () => {
  for (const label of ['Private', 'CONFIDENTIAL', 'InternalOnly']) {
    for (const m of label.matchAll(/[il]/giu)) {
      const prefix = label.slice(0, m.index), suffix = label.slice(m.index + 1)
      for (const mark of ['', '1', '|']) {
        const line = '印样: ' + prefix + mark + suffix + ' copy.'
        assert.equal(uncertainLabel(line, 45), true)
        assert.equal(uncertainLabel(line, 91), false)
      }
    }
  }
  for (const word of ['primate', 'pirate', 'privileged', 'confident', 'confidentiality', 'PR I V', 'private'])
    assert.equal(uncertainLabel(word, 15), false)
})
