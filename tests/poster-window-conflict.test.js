import assert from 'node:assert/strict'
import { test as unit } from 'node:test'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { snapshotFor } from '../src/engine/storage.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { clockLabel } from '../src/listen.js'
import { stageView } from '../src/editorial.js'
import { activePresentation } from '../src/presentation.js'
import { correctionPatch, correctionUndo } from '../src/corrections.js'
import { identifyTopics } from '../src/topicFlow.js'
import { versionRestricted } from '../src/archiveSafety.js'
import { archiveAccess, canvasData, loadSession, restoreVersion, saveSession, saveVersion,
  startArchive } from '../src/sessions.js'

// Minimal serial transaction double. All calls below go through sessions.js.
// No filesystem data, disk IndexedDB, device, service or browser is involved.
const stores = Object.fromEntries(['sessions','versions','snapshots'].map(k=>[k,new Map()]))
const launch = action => {
  const request = {}
  queueMicrotask(() => { request.result = action(); request.onsuccess() })
  return request
}
function transaction(names, mode) {
  const local = structuredClone(stores)
  let count = 0, closed = false
  const tx = {
    abort() {
      if (!closed) { closed = true; queueMicrotask(() => tx.onabort()) }
    },
    objectStore(name) {
      assert.ok(names.includes(name))
      const table = local[name]
      const write = (value, key = value.id) => {
        assert.equal(mode, 'readwrite')
        table.set(key, structuredClone(value))
      }
      return {
        get(key) {
          count++
          return launch(() => {
            count--
            queueMicrotask(finish)
            return structuredClone(table.get(key))
          })
        },
        put: write,
        add(value, key = value.id) {
          assert.ok(!table.has(key))
          write(value, key)
        },
      }
    },
  }
  function finish() {
    if (closed || count) return
    closed = true
    if (mode === 'readwrite') for (const name of names) stores[name]=local[name]
    tx.oncomplete()
  }
  queueMicrotask(finish)
  return tx
}
const locks = [], messages = []
let beforeLock
const localWindow = {
  navigator:{locks:{
    async request(name,options,commit) {
      assert.equal(options.mode,'exclusive')
      locks.push(name)
      if (beforeLock) {
        const action=beforeLock
        beforeLock=undefined
        await action()
      }
      return commit()
    },
    async query(){return {pending:[]}},
  }},
  BroadcastChannel:class {
    constructor(name){this.name=name}
    postMessage(message){messages.push([this.name,message])}
    close(){}
  },
}
const test = (name,run) => unit(name,async t=>{
  assert.ok(!globalThis.window&&!globalThis.indexedDB)
  const db={transaction}
  globalThis.indexedDB={open:()=>launch(()=>db)}
  globalThis.window=localWindow
  t.after(()=>{
    db.onclose?.()
    delete globalThis.indexedDB
    delete globalThis.window
  })
  await run(t)
})

const art = ['瓷土分布图','烘房剖视图'].map((title,i)=>({
  id:'card-'+i,title,keywords:'',visibility:'auto',
  src:'data:image/png;base64,'+Buffer.from('synthetic'+i).toString('base64'),
}))
const [green,purple] = art.map(c=>c.src)
const stop = '这张图先不要展示。'
const neutral = '下一个阶段讨论环境的湿度。'
function project(data,shadow){
  const topics=data.outline.map(b=>({id:b.topicId,label:b.label}))
  if(!shadow){
    shadow=createShadow(data.id)
    shadow.sync(data.records,topics,{restoring:true,snapshot:data.engineV2})
  }
  const projection=projectStage(stageView(data),shadow,{presentationCards:activePresentation(data.desk)?.cards})
  assert.ok(!projection.failed)
  const images=projection.graph.branches.flatMap(b=>b.groups.flatMap(g=>g.items))
    .filter(n=>n.poster).map(n=>n.image)
  return {shadow,projection,images,topics}
}
function append(data,text,extra={},begin=data.records.length*2,end=begin+1){
  const {shadow,topics}=project(data)
  const i=data.records.length
  const row={text,recorded:true,speaker:'甲',at:clockLabel(begin),to:clockLabel(end),...extra}
  const records=[...data.records,row]
  shadow.sync(records,topics,{begin,end})
  const next=recordedExcerpt(data,row,i,shadow.rows)
  const patch=!next.outline||next.reason||next.revisit?{}:{outline:next.outline,sources:next.sources}
  const live={...data,...patch,records}
  const {projection}=project(live,shadow)
  live.engineV2=snapshotFor(live,shadow,[],[],projection)
  delete live.fieldBookmark
  return live
}
async function baseline(second='请看烘房剖视图。'){
  for(const store of Object.values(stores)) store.clear()
  locks.length=messages.length=0
  beforeLock=undefined
  const data=canvasData({id:'test-scene',title:'陶瓷制造',speech:'whisper',writer:'excerpt',theme:'ink',
    autoArt:false,outline:[],records:[],sources:{},desk:{presentation:{version:2,outline:'',terms:[],sections:[],cards:art}}})
  const a=startArchive(data)
  const two=append(append(data,'大家看瓷土分布图。'),second)
  assert.deepEqual(project(two).images.sort(),[green,purple].sort())
  const version=await saveVersion(two,'原来的两张图',a)
  const old=await loadSession(data.id)
  assert.ok(old.engineV2&&!old.needsReview)
  const b=startArchive(old,true)
  const latest=()=>loadSession(data.id)
  const next=append(two,stop)
  assert.deepEqual(project(next).images,[green])
  return {two,next,old,a,b,latest,version}
}
const overview = data => ({...data,hints:'',manualHints:'',
  fieldBookmark:{schema:1,id:data.id,source:data.engineV2.checksum,points:[['t1',0,0,0,1]],view:{fit:true}}})
const changedVisibility = (old,visibility) => ({...old,desk:{...old.desk,
  presentation:{...old.desk.presentation,cards:old.desk.presentation.cards.map((c,i)=>i?{...c,visibility}:c)}}})

test('另一窗口只看全图，撤图不分叉，写入先遮罩，旧版本不能带回原图',async()=>{
  const {old,next,a,b,latest,version}=await baseline()
  await saveSession(overview(old),b)
  assert.ok((await latest()).fieldBookmark)
  assert.equal(await archiveAccess(a),'')
  const receipt=await saveSession(next,a)
  assert.equal(receipt.fork,false)
  assert.equal(stores.sessions.size,1)
  assert.deepEqual(project(await latest()).images,[green])
  assert.equal(await archiveAccess(b),'restricted')
  assert.deepEqual(locks,['zhiyu-archive-write/'+old.id])
  await assert.rejects(restoreVersion(old.id,version.id),/冲突/)
})
test('新发言是真冲突，两份保留，原档也遮罩旧图，其他页和发言均在',async()=>{
  const {old,next,a,b,latest,version}=await baseline()
  const edited=append(old,neutral)
  await saveSession(edited,b)
  const receipt=await saveSession(next,a)
  assert.ok(receipt.fork)
  assert.equal(stores.sessions.size,2)
  const main=await latest()
  assert.deepEqual(main.records,edited.records)
  assert.deepEqual(project(main).images,[green])
  assert.deepEqual(main.desk.presentation.cards[0],old.desk.presentation.cards[0])
  assert.equal(main.desk.presentation.cards[1].src,purple)
  assert.deepEqual(main.desk.presentation.cards,old.desk.presentation.cards)
  assert.deepEqual(main.posterHolds,[[art[1].id,old.engineV2.serial]])
  assert.doesNotMatch(JSON.stringify([main.records,project(main).projection.graph]),/posterHolds|archiveMaterialRevision/)
  assert.deepEqual(project(await loadSession(receipt.id)).images,[green])
  assert.equal(await archiveAccess(b),'restricted')
  assert.deepEqual(locks,['zhiyu-archive-write/'+old.id])
  assert.ok(messages.some(([name,event])=>name.endsWith('/'+old.id)&&event==='check'))
  await assert.rejects(restoreVersion(old.id,version.id),/冲突/)
  await assert.rejects(saveSession(edited,b),/公开范围/)
  assert.equal((await saveVersion(edited,'旧窗本机稿',b)).reviewOnly,true)
  assert.deepEqual(project(await latest()).images,[green])
})
test('同图片在新授权周期再次获准，旧分支不得代替用户改变权限',async()=>{
  const {old,next,a,b,latest}=await baseline()
  await saveSession(changedVisibility(old,'private'),b)
  await saveSession(changedVisibility(old,'auto'),b)
  await assert.rejects(saveSession(next,a),/核对/)
  assert.equal(a.archiveIssue,'restricted')
  assert.deepEqual((await latest()).desk.presentation.cards,old.desk.presentation.cards)
  assert.equal(stores.sessions.size,1)
})
test('普通并行编辑和未确定的语句仍然分档，未经许可不可触动原档',async()=>{
  const {old,two,a,b,latest}=await baseline()
  const edited={...overview(old),manualHints:'瓷土',hints:'瓷土'}
  await saveSession(edited,b)
  const receipt=await saveSession(append(two,'可以不展示这张图吗？'),a)
  assert.equal(receipt.fork,true)
  assert.equal((await latest()).manualHints,'瓷土')
  assert.deepEqual((await latest()).desk.presentation.cards,old.desk.presentation.cards)
  assert.equal(locks.length,0)
})
test('未能获得排他锁，两方均不落盘，不推进游标',async()=>{
  const {old,next,a,b,latest}=await baseline()
  const edited=append(old,neutral)
  await saveSession(edited,b)
  const cursor=a.token
  beforeLock=()=>{throw Error('拒绝排他锁')}
  await assert.rejects(saveSession(next,a),/拒绝排他锁/)
  assert.equal(a.token,cursor)
  assert.equal(stores.sessions.size,1)
  assert.deepEqual((await latest()).records,edited.records)
  assert.deepEqual((await latest()).desk.presentation.cards,old.desk.presentation.cards)
})

async function heldOriginal(second){
  const fixture=await baseline(second)
  await saveSession(append(fixture.old,neutral),fixture.b)
  await saveSession(fixture.next,fixture.a)
  const held=await fixture.latest()
  assert.deepEqual(project(held).images,[green])
  return {...fixture,held,c:startArchive(held,true)}
}
function edited(data,shadow,patch,split=-1){
  const live = {...data,...patch,outline:identifyTopics(patch.outline,data.outline)}
  shadow.sync(live.records,[],{split})
  shadow.sync(live.records,data.outline.map(b=>({id:b.topicId,label:b.label})))
  const frame=project(live,shadow)
  live.engineV2=snapshotFor(live,shadow,[],[],frame.projection)
  assert.ok(!live.needsReview)
  return {live,images:frame.images}
}
test('已分档后校对成两位发言人，后半段依然是原来的发言，旧禁显不得消失',async()=>{
  const second='请看烘房剖视图。'
  const {held,c,latest}=await heldOriginal('好的。'+second)
  const {shadow}=project(held)
  const undo=correctionUndo(held)
  const patch=correctionPatch(held,{index:1,text:'好的。',speaker:'乙',nextSpeaker:'甲',second})
  const after=edited(held,shadow,patch,1)
  await saveSession(after.live,c)
  const loaded=await latest()
  assert.deepEqual([after.images,project(loaded).images],[[green],[green]])
  assert.ok(!loaded.needsReview && loaded.engineV2)
  assert.deepEqual(loaded.engineV2.posterSplits,[[2,2]])
  assert.doesNotMatch(JSON.stringify([loaded.records,project(loaded).projection.graph,shadow.report()]),/posterSplits|posterLinks|posterOrigin/)
  assert.deepEqual(project(append(loaded,second)).images.sort(),[green,purple].sort())
  const back=edited(after.live,shadow,undo)
  assert.deepEqual(back.images,[green])
  assert.equal(back.live.engineV2.posterSplits,undefined)
  await saveSession(back.live,c)
  assert.deepEqual(project(await latest()).images,[green])
})
test('重复拆分、改尾句和撤销后只拦原页，明确换图仍显示，损坏的父来源需核对',async()=>{
  const request='请看烘房剖视图。'
  const {held,c,latest}=await heldOriginal('好的。继续。'+request)
  const split=edited(held,project(held).shadow,
    correctionPatch(held,{index:1,text:'好的。',speaker:'乙',nextSpeaker:'甲',second:'继续。'+request}),1)
  await saveSession(split.live,c)
  const item=await latest()
  const {shadow}=project(item)
  const twice=edited(item,shadow,
    correctionPatch(item,{index:2,text:'继续。',speaker:'丙',nextSpeaker:'甲',second:request}),2)
  assert.deepEqual(twice.images,[green])
  assert.deepEqual(twice.live.engineV2.posterSplits,[[2,2],[3,2]])
  const undo=correctionUndo(twice.live)
  const changed=edited(twice.live,shadow,
    correctionPatch(twice.live,{index:3,text:'大家看烘房剖视图！',speaker:'甲'}))
  assert.deepEqual(changed.images,[green])
  const restored=edited(changed.live,shadow,undo)
  await saveSession(restored.live,c)
  const kept=await latest()
  assert.deepEqual(project(kept).images,[green])
  const invalid=structuredClone(kept)
  invalid.engineV2.posterSplits[1][1]=9
  assert.ok(canvasData(invalid).needsReview)
  const replacement='data:image/png;base64,'+Buffer.from('new-public-source').toString('base64')
  const cards=kept.desk.presentation.cards.map((card,i)=>i?{...card,src:replacement}:card)
  await saveSession({...kept,desk:{...kept.desk,presentation:{...kept.desk.presentation,cards}}},c)
  assert.deepEqual(project(await latest()).images.sort(),[green,replacement].sort())
})
test('旧的发言拆开也不能遮住并发新发言中明确重提的同一页',async()=>{
  const request='请看烘房剖视图。'
  const {a,b,old,next,latest}=await baseline('好的。'+request)
  await saveSession(append(append(old,neutral),request),b)
  await saveSession(next,a)
  const main=await latest()
  const after=edited(main,project(main).shadow,
    correctionPatch(main,{index:1,text:'好的。',speaker:'乙',nextSpeaker:'甲',second:request}),1)
  assert.deepEqual(after.images.sort(),[green,purple].sort())
  assert.deepEqual(project(append(after.live,stop)).images,[green])
})
test('已分档的旧图禁显不遮盖后来由讲者手动安放的配图',async()=>{
  const request='请看烘房剖视图。'
  const {held,c,latest}=await heldOriginal('好的。'+request)
  const {live}=edited(held,project(held).shadow,
    correctionPatch(held,{index:1,text:'好的。',speaker:'乙',nextSpeaker:'甲',second:request}),1)
  const item=live.outline.find(b=>live.sources[b.label]?.includes(2))
  assert.ok(item)
  const chosen='data:image/png;base64,'+Buffer.from('chosen-without-cue').toString('base64')
  const photo={src:chosen,automatic:false,anchor:item.points[item.pointSources.indexOf(2)]}
  assert.ok(photo.anchor?.includes('烘房剖视图'))
  await saveSession({...live,photos:{[item.label]:photo}},c)
  const stored=await latest()
  const {projection,images}=project(stored)
  assert.deepEqual(images,[green])
  assert.deepEqual(stored.photos[item.label],photo)
  assert.ok(projection.graph.branches.flatMap(b=>b.groups.flatMap(g=>g.items))
    .some(p=>p.image===chosen&&!p.poster))
})
test('仍能自动指向 A 时，明确手选 A 的新配图保持在原锚点，B 的旧禁显不变',async()=>{
  const {held,c,latest}=await heldOriginal()
  const stale=startArchive(held,true)
  const item=held.outline.find(b=>held.sources[b.label]?.includes(0))
  const anchor=item.points[item.pointSources.indexOf(0)]
  assert.ok(anchor.includes('瓷土分布图'))
  const chosen='data:image/png;base64,'+Buffer.from('user-selected').toString('base64')
  const replacement={src:chosen,automatic:false,anchor}
  const changed={...held,photos:{[item.label]:replacement}}
  const priorLocks=locks.length
  await saveSession(changed,c)
  const stored=await latest()
  assert.deepEqual(stored.posterHolds,held.posterHolds)
  for(const data of [changed,stored]){
    const {projection,images}=project(data)
    const items=projection.graph.branches.flatMap(b=>b.groups.flatMap(g=>g.items))
    assert.deepEqual(items.filter(p=>p.image).map(p=>[p.text,p.image]),[[anchor,chosen]])
    assert.deepEqual(images,[])
    assert.doesNotMatch(JSON.stringify(projection.graph),/manualImage|posterOrigin|posterHolds/)
  }
  assert.equal(await archiveAccess(stale),'restricted')
  assert.deepEqual(locks.slice(priorLocks),['zhiyu-archive-write/'+held.id])
  const deferred={...changed,needsReview:true}
  assert.ok(!JSON.stringify(project(deferred).projection.graph).includes(chosen))
  const privatePick={...changed,photos:{[item.label]:{...replacement,checking:true}}}
  assert.ok(!JSON.stringify(project(privatePick).projection.graph).includes(chosen))
  assert.deepEqual(project(privatePick).images,[green])
  assert.equal(versionRestricted(privatePick,stored,{live:true}),true)
})
test('在另一条已撤页面的原句安放手选图，A 仍在时不误拦原查看窗口',async()=>{
  const {held,c,latest}=await heldOriginal()
  const stale=startArchive(held,true)
  const item=held.outline.find(b=>held.sources[b.label]?.includes(1))
  const anchor=item.points[item.pointSources.indexOf(1)]
  assert.ok(anchor.includes('烘房剖视图'))
  const chosen='data:image/png;base64,'+Buffer.from('new-approved-image').toString('base64')
  const data={...held,photos:{[item.label]:{src:chosen,automatic:false,anchor}}}
  await saveSession(data,c)
  const frame=project(await latest())
  assert.deepEqual(frame.images,[green])
  assert.ok(JSON.stringify(frame.projection.graph).includes(chosen))
  assert.equal(await archiveAccess(stale),'')
})
test('同一位置的自动补图、自动生图或未指明来源的照片不能冒充手选',async()=>{
  const {held}=await heldOriginal()
  const item=held.outline.find(b=>held.sources[b.label]?.includes(0))
  const anchor=item.points[item.pointSources.indexOf(0)]
  const {shadow}=project(held)
  const src='data:image/png;base64,'+Buffer.from('generated').toString('base64')
  const presentationCards=activePresentation(held.desk).cards
  for(const flags of [{automatic:true},{automatic:true,generatedBy:'gemini'},{}]){
    // Exercise the prepared stage boundary directly. No generator runs.
    const input={...stageView(held),photos:{[item.label]:{src,anchor,...flags}}}
    const frame=projectStage(input,shadow,{presentationCards})
    const items=frame.graph.branches.flatMap(b=>b.groups.flatMap(g=>g.items))
    assert.deepEqual(items.filter(p=>p.image).map(p=>[p.poster,p.image]),[[true,green]])
  }
})
for(const start of [6.499,6.500,6.501]){
  test('先分档，跨越追问后撤图，仅真正相邻的旧图应撤下 '+start,async()=>{
    const {old,two,a,b,latest}=await baseline()
    await saveSession(append(old,neutral),b)
    const focus=append(two,'请看这张图的左下角。',{},start,7.2)
    const receipt=await saveSession(focus,a)
    assert.ok(receipt.fork)
    const after=append(focus,stop,{},7.5,8.3)
    await saveSession(after,a)
    const expected=start<=6.5?[green]:[green,purple].sort()
    assert.deepEqual(project(await latest()).images.sort(),expected)
    assert.deepEqual(project(await loadSession(receipt.id)).images.sort(),expected)
    assert.equal(stores.sessions.size,2)
    assert.equal(await archiveAccess(b),start<=6.5?'restricted':'')
  })
}
test('撤图后新句明确重提同一页可重新显示，不能复活旧发言或旧版本',async()=>{
  const {held,c,latest,version}=await heldOriginal()
  const next=append(held,'请看烘房剖视图。')
  assert.deepEqual(project(next).images.sort(),[green,purple].sort())
  await saveSession(next,c)
  assert.deepEqual(project(await latest()).images.sort(),[green,purple].sort())
  await assert.rejects(restoreVersion(held.id,version.id),/冲突/)
  await saveSession(append(next,stop),c)
  assert.deepEqual(project(await latest()).images,[green])
})
test('新资料被亲自授权后，同一张卡片编号不继承旧图限制',async()=>{
  const {held,c,latest}=await heldOriginal()
  const replacement='data:image/png;base64,'+Buffer.from('replacement').toString('base64')
  const cards=held.desk.presentation.cards.map((card,i)=>i?{...card,src:replacement}:card)
  await saveSession({...held,desk:{...held.desk,presentation:{...held.desk.presentation,cards}}},c)
  assert.deepEqual(project(await latest()).images.sort(),[green,replacement].sort())
  assert.equal((await latest()).posterHolds,undefined)
})
test('后续保存丢失私有禁显字段也不能自动清空原档的同源限制',async()=>{
  const {held,c,latest}=await heldOriginal()
  const {posterHolds,...ordinary}=append(held,'接下来请确认本月的产量。')
  await saveSession(ordinary,c)
  assert.deepEqual((await latest()).posterHolds,posterHolds)
  assert.deepEqual(project(await latest()).images,[green])
})
test('排他等待中重新授权时复查，不能用第一次检查覆盖新授权',async()=>{
  const {old,next,a,b,latest}=await baseline()
  const changed=append(old,neutral)
  await saveSession(changed,b)
  beforeLock=async()=>{
    await saveSession(changedVisibility(changed,'private'),b)
    await saveSession(changedVisibility(changed,'auto'),b)
  }
  await assert.rejects(saveSession(next,a),/核对/)
  assert.equal(a.archiveIssue,'restricted')
  assert.equal(stores.sessions.size,1)
  assert.deepEqual((await latest()).records,changed.records)
  assert.equal((await latest()).posterHolds,undefined)
})
test('同场视图变更后先追问再撤图，不因追问先分叉而漏掉旧档',async()=>{
  const {old,a,b,latest,two}=await baseline()
  await saveSession(overview(old),b)
  const question=append(two,'请看这张图的左下角。')
  await saveSession(question,a)
  await saveSession(append(question,stop),a)
  assert.equal(stores.sessions.size,1)
  assert.deepEqual(project(await latest()).images,[green])
  assert.equal(await archiveAccess(b),'restricted')
})
test('并发编辑已先分叉，讲者稍后同一追问再撤图，原稿不得遗留旧原件',async()=>{
  const {old,a,b,latest,two}=await baseline()
  await saveSession(append(old,neutral),b)
  const question=append(two,'请看这张图的左下角。')
  const receipt=await saveSession(question,a)
  assert.ok(receipt.fork)
  await saveSession(append(question,stop),a)
  assert.equal(stores.sessions.size,2)
  assert.deepEqual(project(await latest()).images,[green])
  assert.equal(await archiveAccess(b),'restricted')
})
test('并发时本机进入待核，加上一句非公开否定，不可代替撤图误伤对侧两张原件',async()=>{
  const {old,two,a,b,latest}=await baseline()
  await saveSession(append(old,neutral),b)
  const held={...append(two,stop,{private:true}),needsReview:true}
  await assert.rejects(saveSession(held,a),/核对/)
  assert.equal(a.archiveIssue,'restricted')
  assert.equal((await latest()).posterHolds,undefined)
  assert.deepEqual(project(await latest()).images.sort(),[green,purple].sort())
})
test('旧档针对同一图片先撤权限再重授，旧禁显不能影响用户主动的新选择',async()=>{
  const {held,c,latest}=await heldOriginal()
  await saveSession(changedVisibility(held,'private'),c)
  await saveSession(changedVisibility(held,'auto'),c)
  assert.equal((await latest()).posterHolds,undefined)
  assert.deepEqual(project(await latest()).images.sort(),[green,purple].sort())
})
test('另一窗口已在新发言重新提图，只挡原来的来源',async()=>{
  const {old,next,a,b,latest}=await baseline()
  const changed=append(append(old,neutral),'请看烘房剖视图。')
  await saveSession(changed,b)
  const receipt=await saveSession(next,a)
  assert.ok(receipt.fork)
  const main=await latest()
  assert.deepEqual(main.posterHolds,[[art[1].id,old.engineV2.serial]])
  assert.deepEqual(project(main).images.sort(),[green,purple].sort())
  assert.equal(await archiveAccess(b),'restricted')
})
test('已经分档后第二把锁没拿到，不能只保护一边',async()=>{
  const {old,a,b,latest,two}=await baseline()
  await saveSession(append(old,neutral),b)
  const question=append(two,'请看这张图的左下角。')
  const receipt=await saveSession(question,a)
  assert.ok(receipt.fork)
  beforeLock=()=>{beforeLock=()=>{throw Error('第二档尚未遮罩')}}
  await assert.rejects(saveSession(append(question,stop),a),/第二档尚未遮罩/)
  assert.equal((await latest()).posterHolds,undefined)
  assert.deepEqual((await loadSession(receipt.id)).records,question.records)
  assert.deepEqual(locks,['zhiyu-archive-write/'+old.id,'zhiyu-archive-write/'+receipt.id].sort())
})
test('新开原档或副本不会继承上次打开时的跨档联系',async()=>{
  const {old,a,b,latest,two}=await baseline()
  await saveSession(append(old,neutral),b)
  const {id}=await saveSession(append(two,'请看这张图的左下角。'),a)
  const opened=await loadSession(id)
  const c=startArchive(opened,true)
  assert.equal(c.forkPrefix,undefined)
  await saveSession(append(opened,stop),c)
  assert.equal((await latest()).posterHolds,undefined)
  assert.deepEqual(project(await latest()).images.sort(),[green,purple].sort())
  assert.deepEqual(project(await loadSession(id)).images,[green])
})
test('没有跨窗口锁时不能在未能遮罩前修改对侧，当前分支提示核对',async()=>{
  const {old,next,a,b,latest}=await baseline()
  await saveSession(append(old,neutral),b)
  globalThis.window={...localWindow,navigator:{}}
  await assert.rejects(saveSession(next,a),/核对/)
  assert.equal(a.archiveIssue,'restricted')
  assert.equal((await latest()).posterHolds,undefined)
  assert.equal(stores.sessions.size,1)
})
test('旧档已限制一个原件，再撤另一页并修改指令，连续保存仍保留两处限制',async()=>{
  const {held,c,latest}=await heldOriginal()
  const withStop=append(append(held,'请看瓷土分布图。'),stop)
  await saveSession(withStop,c)
  const prior=await latest()
  const {shadow,images}=project(prior)
  assert.deepEqual(images,[])
  const patch=correctionPatch(prior,{index:prior.records.length-1,text:'讲完这段了。',speaker:'甲'})
  const after=edited(prior,shadow,patch)
  assert.deepEqual(after.images,[])
  await saveSession(after.live,c)
  const stored=await latest()
  assert.deepEqual(project(stored).images,[])
  assert.equal(stored.posterHolds.length,2)
  assert.deepEqual(project(append(stored,'请看瓷土分布图。')).images,[green])
})
