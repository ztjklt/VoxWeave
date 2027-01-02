import test from 'node:test'
import assert from 'node:assert/strict'
import { joinedBreaks, lineGroups } from '../src/motion/wordJoins.js'

test('动补短语后单独成词的了，跟随原来动作和原来的尾标点',()=>{
  for (const [action,end] of [
    ['修好','了'], ['拧紧','了。'], ['记住','了，'], ['放稳','了！'],
    ['收拾完','了'], ['看清','了？'], ['备齐','了'], ['睡着','了'],
    ['叠满','了'], ['赶到','了'], ['擦净','了'], ['煮熟','了'],
    ['藏在','了'], ['放在','了。'], ['走进','了'], ['取出','了'],
    ['交给','了'], ['搬回','了'], ['推开','了，'], ['收起','了'],
  ]) {
    const words=['早上','已经',action,end,'接着','聊']
    const copy=[...words]
    const groups=lineGroups(words,6)
    assert.ok(joinedBreaks(words).has(3),words.join('|'))
    assert.ok(groups.some(g=>g.includes(2)&&g.includes(3)))
    assert.deepEqual(groups.flat(),[0,1,2,3,4,5])
    assert.deepEqual(words,copy)
  }
})

test('跨标点、词内的了、非动补短语不强连，明确的断句和极窄栏优先',()=>{
  for (const words of [
    ['修好，','了','一桩心事'], ['写完','了解','报告'], ['题目','了。'],
    ['回答','了','吗？'], ['原文','了，','这段话'], ['考虑','了','个','办法'],
    ['准备好','了','解','详情'], ['看完','了','结','手续'],
    ['买','了','张','票'], ['完成后','了','事'], ['A1','了'], ['好','了'],
    ['现在','了'], ['正在','了'], ['一起','了'], ['一下','了。'],
  ]) assert.ok(!joinedBreaks(words).has(1),words.join('|'))
  const words=['结果','确认好','了。']
  assert.deepEqual(lineGroups(words,5),[[0],[1,2]])
  for(const groups of [lineGroups(words,4),lineGroups(words,6,2),lineGroups(words,6,-1,2)])
    assert.deepEqual(groups,[[0],[1],[2]])
})
