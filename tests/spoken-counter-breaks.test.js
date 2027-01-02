import test from 'node:test'
import assert from 'node:assert/strict'
import { motionPoint } from '../src/motionScore.js'
import { lineGroups, joinedBreaks } from '../src/motion/wordJoins.js'

test('省略一的量词短语不把单字宾语拆到下一行，原词序与强调索引不变',()=>{
  for (const parts of [
    ['接','了','杯','水，','坐下'],['带着','封','信去','码头'],['挑了','顶','帽','给','弟弟'],
    ['问','了','个','问题。'],['赢了','枚','章。'],['看了','场','戏'],['买','了','两','本','书。'],
    ['她','借','了','一张','票'],['摘了','束','花给','老师'],['取','了','幅','画来','对照'],
  ]) {
    const at=parts.findIndex(w=>/^[一]?[杯封顶个枚场本张束幅]$/u.test(w))
    assert.ok(at>0)
    const groups=lineGroups(parts,6)
    assert.ok(groups.some(g=>g.includes(at)&&g.includes(at+1)),parts.join('|'))
    assert.deepEqual(groups.flat(),parts.map((_,i)=>i))
  }
})

test('真实分词下保留完整量词宾语，强制切分、极窄列和标点优先',()=>{
  for(const label of ['昨晚邻居给我写了封信','我们在楼下买了张票回家','店主给我看了幅画','同事顺便买了本书','老师随口读了首诗']){
    const node={id:'n',role:'claim',kind:'note',w:620,compact:true,panel:true,label}
    const {parts}=motionPoint(node,{label:'',id:'p'})
    const rows=lineGroups(parts,6).map(g=>g.map(i=>parts[i]).join(''))
    assert.equal(rows.join(''),label)
    assert.ok(!rows.some(word=>/[张封幅本首]$/u.test(word)),rows.join('/'))
  }
  for (const parts of [['给了','张，','才'],['买了','本','就'],['上','了','个','新','台阶'],['考虑','了','个','大','项目'],['过了','遍','我们','的','流程'],['你','手中','的','张','老师']]) {
    assert.deepEqual([...joinedBreaks(parts)],[],parts.join(''))
  }
  const parts = ['读了','首','诗。']
  for (const groups of [lineGroups(parts,2),lineGroups(parts,6,2),lineGroups(parts,6,-1,2)])
    assert.deepEqual(groups,[[0],[1],[2]])
})
