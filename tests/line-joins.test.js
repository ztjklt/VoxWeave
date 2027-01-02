import test from 'node:test'
import assert from 'node:assert/strict'
import { joinedBreaks, lineGroups } from '../src/motion/wordJoins.js'
import { lettering } from '../src/motion/spread.js'

test('常见身份、短名词和量词不在词尾换行，句号跟随原字', () => {
  const parts=['小朋友','向','消防','员','递来','两','个','小','纸盒。']
  const groups=lineGroups(parts,6)
  assert.deepEqual(groups,[[0],[1],[2,3],[4],[5,6],[7,8]])
  assert.equal(groups.flat().map(i=>parts[i]).join(''),parts.join(''))
  assert.deepEqual([...joinedBreaks(['同','一','条','街道','的','办事','人员'])],[1,2,6])
  assert.deepEqual([...joinedBreaks(['同','一个','教室','里','有','三','位','研究','员。'])],[1,6,8])
})

test('窄行、转折、成对短句和标点保留单独词位，不改变重音顺序', () => {
  const parts = ['两','位','航天','员','谈','火箭。']
  for (const groups of [lineGroups(parts,2), lineGroups(parts,10,3), lineGroups(parts,10,-1,3)]) {
    assert.deepEqual(groups, [[0,1],[2],[3],[4],[5]])
  }
  assert.equal(joinedBreaks(['我','说，','两','。','位','老师，','生','病','了']).size,0)
  assert.deepEqual(lineGroups([],4),[])
  const mixed = ['A1','😀','座','24.5','公斤','，','员']
  assert.deepEqual(lineGroups(mixed,6).flat(),mixed.map((_,i)=>i))
})

test('画布排版保留强调位置和逐字原文，剩余空间足够时避免将短复合词切开', () => {
  const g={measureText(){ return {width:parseInt(this.font?.split(' ')[1],10)||20} }}
  for(const text of ['我请教练员参加比赛','今晚音乐厅门口见','我们请研究员来解答']) {
    const rows=lettering(g,text,'请',110,250,20)
    assert.ok(rows.length)
    const lines=rows.map(r=>r.letters.map(l=>l.ch).join(''))
    assert.equal(lines.join(''),text)
    assert.ok(lines.every(line=>!/^([员厅])/u.test(line)))
    assert.equal(rows.flatMap(r=>r.letters).filter(l=>l.hot).map(l=>l.ch).join(''),text.includes('请')?'请':'')
  }
})
