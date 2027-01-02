import { test } from 'node:test'
import assert from 'node:assert/strict'
import { motionFocus, motionPoint } from '../src/motionScore.js'

const parent = { id:'r', kind:'core', label:'片段 3' }
const panel = (id, label, extra) => ({
  id, label, text:label, kind:'note', panel:true, role:'claim', owner:'r', compact:true, ...extra,
})
const focus = (nodes, i) => motionFocus({
  activeId:nodes[i].id, narration:true, nodes, byId:new Map([parent, ...nodes].map(k => [k.id,k])),
})

test('分两句说的带量词物件，原位标出数字和单位，后面的形容词不抢走重音', () => {
  for (const [a,b,left,right] of [
    ['一把38块的排刷','一把56块的鬃毛刷马马虎虎','38块','56块'],
    ['一本30页的说明书','一本75页的说明书明明白白','30页','75页'],
    ['一把36块的折叠伞','一把89块的遮阳伞结结实实','36块','89块'],
    ['一张38厘米的彩纸','一张62厘米的水彩纸平平整整。','38厘米','62厘米'],
    ['一本96页的练习册','一本128页的练习册整整齐齐','96页','128页'],
  ]) {
    const x=panel('a',a), y=panel('b',b)
    for (const [list,i,value] of [[[x],0,left],[[x,y],0,left],[[x,y],1,right],[[y],0,right]]) {
      const s=focus(list,i)
      assert.equal(s.parts.join(''),list[i].label)
      assert.equal(s.parts[s.anchor],value,list[i].label)
      assert.equal(s.featured,null)
      assert.equal(s.measures,undefined)
      assert.deepEqual(s.amounts,[])
    }
  }
})

test('保留原来的标题和单句价格，不根据相邻发言补货币、不拼单', () => {
  const a=panel('a','一台389元的染色机'), b=panel('b','一台52块的压片机亮亮堂堂',{ speaker:'乙' })
  assert.equal(focus([a,b],0).featured,'389元')
  assert.equal(focus([a,b],1).text,b.label)
  assert.equal(focus([a,b],1).featured,null)
  assert.deepEqual(focus([a,b],1),focus([b],0))
})

test('没有安全的明确属性就保持原来排版，否定、疑问、待核或另有正文都不靠量词提升数字', () => {
  const label='一个64块的画框稳稳当当'
  for (const extra of [{role:'question'},{private:true},{detail:'假设是'+label},
      {detail:'别人说，'+label},{detail:label+'。刚才说错了。'},{detail:label+'吗？'}]) {
    const s=motionPoint(panel('a',label,extra),parent)
    assert.equal(s.parts.join(''),label)
    assert.notEqual(s.parts[s.anchor],'64块')
    assert.equal(s.featured,null)
  }
  for (const label of ['一套38块的积木整整齐齐','一箱36块的巧克力漂漂亮亮','一摞24块的石板',
      '一个28块的收纳箱或许能行','一根28厘米的导管？','一把38块的刨刀不是最终价格']) {
    const s=motionPoint(panel('q',label),parent)
    assert.equal(s.parts.join(''),label)
    assert.equal(s.featured,null)
  }
})
