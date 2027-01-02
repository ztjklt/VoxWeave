import assert from 'node:assert/strict'
import test from 'node:test'
import { motionPoint } from '../src/motionScore.js'

function phrase(label,chapter = '片段 5',extra = {}) {
  const r=motionPoint({id:'n',owner:'b',kind:'note',panel:true,role:'claim',label,...extra},
    {label:chapter,kind:'core',id:'b'})
  assert.equal(r.parts.join(''),label)
  return {parts:r.parts,accent:(r.parts[r.anchor]||'').replace(/[，。！]$/u,'')}
}

test('a calendar lead does not take the emphasis from the change or the thing that changed',()=>{
  for(const [text,focus] of [
    ['本周已经恢复通行了。',/^(恢复|通行)$/u],
    ['最近体能下降了。',/^(体能|下降)$/u],
    ['上周完成交接了。',/^(完成|交接)$/u],
    ['周末才知道我们获奖了。',/^获奖$/u],
    ['上个月展览开幕了。',/^(展览|开幕)$/u],
    ['本周提高了18%。',/^18%$/u],
    ['我们今天完成了一份新的调查。',/^调查$/u],
  ]) assert.match(phrase(text).accent,focus,text)
})

test('keep spoken dates that are the point, marked nouns, reversals and questions',()=>{
  assert.equal(phrase('从上周改到本周。').accent,'本周')
  assert.equal(phrase('我们下周见。').accent,'下周')
  assert.equal(phrase('最近。').accent,'最近')
  assert.equal(phrase('本周已经恢复通行了。','本周').accent,'本周')
  assert.equal(phrase('本周发现了新水壶。','片段 1',{compact:true,penKey:'kettle',penWord:'水壶'}).accent,'水壶')
  for(const q of ['本周提高了18%吗？','据说上周就已经恢复了。','可能下个月再开。','没有增加八十人。'])
    assert.equal(phrase(q).accent,'',q)
})

test('keep each measured token including prefix and unit as a whole in the animated line',()=>{
  for(const unit of ['三十张','八条','十二公斤','36.8℃','50毫米','3.5 千克','240 毫升','60厘米','25 次','2.5％',
    '六辆','四座','十二分钟','负三摄氏度','−12.5℃','15公里','二十三页','零点五吨','六套','32°C','4.8 GB']){
    const v=phrase('读数为'+unit+'。')
    assert.ok(v.parts.includes(unit+'。'),unit+' in '+v.parts.join('|'))
  }
})

test('a model series stays unaccented next to a real measurement',()=>{
  for(const [s,w] of [['型号 X20，重 12.5 千克。','12.5 千克'],['型号 B31 交付了三十辆。','三十辆'],
    ['读数 28℃，版本 v8.3。','28℃'],['编号 L5，耗时56毫秒。','56毫秒']])
    assert.equal(phrase(s).accent,w,s)
})
