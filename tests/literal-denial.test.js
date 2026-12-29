import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldDraft } from '../server/fieldDraft.js'
import { supportedNumbers } from '../server/providers.js'

function review(source,label,opts={}) {
  const quote=opts.quote??source.replace(/。$/u,'')
  const text=opts.text??quote
  const row={ref:0,text:source,...opts.row}
  const points=[{ref:0,text,quote},...(opts.extra??[])]
  return fieldDraft(
    {label,points,events:opts.events,proposals:opts.proposals},
    {turns:[row,...(opts.others??[])],topicIndex:[]},supportedNumbers,opts.repair,
  )
}

test('同一句的直接否定不能被错误的肯定标题连同正文丢掉',()=>{
  for (const [source,title] of [
    ['展馆改造并未批准。','批准改造'],
    ['航线申请还没有通过。','申请通过'],
    ['供应商从未承诺。','供应商承诺'],
    ['参会人员尚未同意。','参会人员同意'],
    ['最后的议案暂未定案。','议案定案'],
  ]) for (const quote of [source,source.slice(0,-1)]) {
    const text=source.slice(0,-1)
    const d=review(source,title,{text,quote})
    assert.deepEqual(d.branches,[{label:'发言要点',points:[text]}],source)
    assert.deepEqual(d.audit.accepted,[{ref:0,start:0,end:quote.length}])
    assert.deepEqual(d.audit.rejected,[])
  }
})

test('不救改写、引文不符、多轮、补提、带关系、多人待核或非公开来源',()=>{
  const source='线路调整没有通过。', title='调整通过'
  const fail=opts=>assert.deepEqual(review(source,title,opts).branches,[])
  for(const flag of ['private','partial','withdrawn','speakerReview','draft'])fail({row:{[flag]:true}})
  fail({row:{final:false}})
  fail({quote:'调整没有通过'})
  fail({text:'线路调整通过'})
  fail({text:'线路调整尚未通过'})
  fail({text:'线路调整没有通过',quote:'线路没有通过'})
  fail({extra:[{ref:0,text:'无关',quote:'无关'}]})
  fail({others:[{ref:1,text:'雨停了。'}]})
  fail({repair:{ref:0,start:0,end:source.length}})
  fail({events:[{ref:0}]})
  fail({proposals:[{ref:0}]})
  for(const row of [
    '保密，线路调整没有通过。','线路调整没有通过，下一次再审。','线路调整没有通过？',
    '有人说线路调整没有通过。','据说线路调整没有通过。','如果线路调整没有通过。',
    '线路调整没有通过。线路调整没有通过。','编号123456的线路调整没有通过。',
  ]) assert.deepEqual(review(row,title).branches,[],row)
})

test('原有可信名词或完整原话仍然按原标记发布',()=>{
  for(const [source,label] of [
    ['展馆改造并未批准。','展馆改造'],
    ['部分通道已经恢复。','部分通道'],
    ['供应商从未承诺。','供应商从未承诺'],
  ]) assert.deepEqual(review(source,label).branches,[{label,points:[source.slice(0,-1)]}])
})
