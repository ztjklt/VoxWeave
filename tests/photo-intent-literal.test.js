import test from 'node:test'
import assert from 'node:assert/strict'
import { createPhotoSearch } from '../server/publicPhotos.js'

const term = 'Aurora Estuary Bridge'
const approved = { subject: term, kind:'place', literal:true, exclude:[] }
test('英文同名实景只让模型判断适用性，图库只用已核对原名',async()=>{
  const seen=[]
  const search=createPhotoSearch(async(env,provider,body)=>{
    seen.push({provider, data:body.data})
    assert.equal(env.retryDraft,false)
    return approved
  })
  const result=await search({},'lecture',term)
  assert.deepEqual(result,{subject:term,kind:'place',query:term,gallery:term,exclude:[],remaining:null})
  assert.deepEqual(await search({},'lecture',term),{...result,cached:true})
  assert.deepEqual(seen,[{provider:'deepseek',data:{term}}])
})
test('不得把空结果、改名、近名、版本、衍生查询或不一致授权变成英文实景',async()=>{
  const bad=[{},null, { ...approved, skip:true },{...approved,literal:false},
    {...approved,subject:'Aurora Bridge'},{...approved,kind:'person'},
    {...approved,query:'Aurora Channel Bridge'},{...approved,gallery:'Aurora Estuary'},
    {...approved,query:'Aurora Estuary Bridge Station',gallery:term,literal:undefined},
    {...approved,literal:'yes'}, {...approved,subject:'Aurora Estuary Bridge Marina'},
    {...approved,literal:undefined,query:'Aurora Coast Bridge'}]
  for(const fake of bad){
    const find=createPhotoSearch(async()=>fake)
    const result=await find({},'literal',term)
    assert.deepEqual(result,{skip:true,remaining:null})
  }
})
test('中文实体保留翻译与地域核对，英文拒答或改拼写仍扣额度',async()=>{
  const answer={subject:'晨曦入海口大桥',kind:'place',query:term,gallery:term,exclude:[]}
  const find=createPhotoSearch(async (e,p,q)=>q.data.term===term?{}:answer)
  assert.deepEqual(await find({},'one',answer.subject,6),{...answer,remaining:5})
  assert.deepEqual(await find({},'one',term,6),{skip:true,remaining:4})
  assert.deepEqual(await find({},'one',term,6),{skip:true,remaining:4,cached:true})
})

test('实景两种语言均明确请求 JSON，示例和用户词分开发送', async () => {
  const captured = []
  const search = createPhotoSearch(async (_env, name, params) => {
    captured.push({ name, ...params })
    return {}
  })
  for (const item of [term, '曦光湾廊桥']) {
    await search({}, 'format', item)
    const { name, prompt, data } = captured.at(-1)
    assert.equal(name, 'deepseek')
    assert.match(prompt, /json/i)
    assert.match(prompt, /\{"subject":/)
    assert.equal(prompt.includes(item), false)
    assert.deepEqual(data, { term: item })
  }
  assert.equal(captured.length, 2)
})
