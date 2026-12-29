import test from 'node:test'
import assert from 'node:assert/strict'
import { liveBudget, liveAvailability, pausedBudget, reserveLive, usedLive, liveKinds, liveLimits } from '../src/liveBudget.js'
import { canvasData } from '../src/sessions.js'
import { liveDeepOutline } from '../server/providers.js'
import { mockCredential } from './fixtures/privacy.js'

for (const ceiling of liveLimits) test('all live lanes share one ceiling ' + ceiling, () => {
  let current = liveBudget(ceiling)
  const base = current
  for (let i = 0; i < (ceiling || 300); i++) {
    const { used, blocked, warning } = liveAvailability(current)
    assert.equal(used, i)
    assert.equal(blocked, false)
    assert.equal(warning, !!ceiling && i >= ceiling - 5)
    current = reserveLive(current, liveKinds[i % 4])
    assert.ok(current)
  }
  assert.equal(usedLive(base), 0)
  assert.equal(liveAvailability(current).blocked, !!ceiling)
  for (const key of liveKinds) assert.equal(!!reserveLive(current,key), !ceiling)
  assert.equal(reserveLive(current,'irrelevant'), null)
  assert.equal(reserveLive({...current, paused:true},'outline'), null)
  const view = canvasData({id:'first', title:'场次', speech:'aliyun',writer:'deepseek', outline:[], records:[], writingBudget: current})
  assert.equal(view.writingBudget.paused,true)
  assert.equal(reserveLive(view.writingBudget,'outline'),null)
  assert.equal(usedLive(view.writingBudget),usedLive(current))
  assert.equal(liveAvailability(liveBudget(25)).remaining, 25)
})
test('corrupt counters cannot reopen a paid lane', () => {
  for (const data of [null,{}, {limit:4}, {...liveBudget(25),counts:{outline:-1}},
    {...liveBudget(25),counts:{...liveBudget().counts,repair:31}}, {...liveBudget(25),invalid:true}]) {
    const saved = pausedBudget(data)
    assert.ok(saved.invalid && saved.paused)
    assert.equal(reserveLive({...saved,paused:false},'outline'),null)
  }
})
test('a reserved live request makes one upstream attempt on 429 and never leaks the internal quota marker',async t=>{
  let attempts = 0
  t.mock.method(globalThis, 'fetch', async (url,init)=>{
    assert.equal(url,'https://api.deepseek.com/chat/completions')
    assert.ok(!init.body.includes('singleAttempt'))
    attempts++
    return Response.json({error:{message:'rate limited'}},{status:429,headers:{'retry-after':'0.1'}})
  })
  const result = await liveDeepOutline({ DEEPSEEK_API_KEY: mockCredential() },
    { title:'交通',text:'行人可以从天桥通行。',previous:[],singleAttempt:true })
  assert.equal(attempts,1)
  assert.ok(result.warning)
})
