import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  DUEL_CATALOGUE,
  DUEL_ADVANTAGES,
  duelById,
  duelBackdrop,
} from '../src/duelArt.js'

test('all 11 comparison backdrops are real whitelisted local files', () => {
  assert.equal(DUEL_CATALOGUE.length, 11)
  for (const item of DUEL_CATALOGUE) {
    assert.match(item.src, /^\/art\/duel\/[a-z0-9-]+\.png$/)
    assert.ok(item.caption && item.kind && item.side)
    const file = resolve('public', item.src.slice(1))
    assert.ok(existsSync(file), `${item.id} -> ${file} must exist`)
    assert.ok(readFileSync(file).length > 1000)
    assert.equal(duelById(item.id).src, item.src)
    if (item.kind === 'standoff') assert.ok(item.heads?.primary && item.heads?.other)
    else assert.ok(item.head && item.note)
  }
})

test('each side has three literal advantage shots plus one flaw and one victory', () => {
  for (const side of ['primary', 'other']) {
    assert.equal(DUEL_ADVANTAGES[side].length, 3)
    for (const id of DUEL_ADVANTAGES[side]) {
      const item = duelById(id)
      assert.equal(item.kind, 'advantage')
      assert.equal(item.side, side)
    }
    assert.equal(duelBackdrop({ kind: 'advantage', side, advantageIndex: 0 }).id, DUEL_ADVANTAGES[side][0])
    assert.equal(duelBackdrop({ kind: 'advantage', side, advantageIndex: 1 }).id, DUEL_ADVANTAGES[side][1])
    assert.equal(duelBackdrop({ kind: 'advantage', side, advantageIndex: 2 }).id, DUEL_ADVANTAGES[side][2])
    assert.equal(duelBackdrop({ kind: 'flaw', side }).id, side + '-flaw')
    assert.equal(duelBackdrop({ kind: 'victory', side }).id, side + '-victory')
  }
  assert.equal(duelBackdrop({ kind: 'standoff' }).id, 'standoff')
})

test('note anchors match the blank area or hand position of each shot', () => {
  assert.equal(duelById('other-flaw').note.left, 4, 'other flaw sits in the left blank area')
  assert.equal(duelById('primary-flaw').note.left, 70, 'primary flaw sits in the right blank area')
  assert.equal(duelById('other-advantage-1').note.left, 34, 'between the two outstretched hands')
  assert.equal(duelById('other-advantage-2').note.top, 8, 'upper-left corner')
  assert.equal(duelById('other-advantage-3').note.left, 62, 'right side over the pressed hands')
  assert.equal(duelById('primary-advantage-1').note.top, 62, 'by the lower hands')
  assert.equal(duelById('primary-advantage-2').note.left, 4, 'above the raised left fist')
  assert.equal(duelById('primary-advantage-3').note.left, 4, 'upper-left blank area')
})
