import assert from 'node:assert/strict'
import test from 'node:test'
import { nameLineBreak } from '../src/namingOrigin.js'
import { correctionPatch, correctionUndo } from '../src/corrections.js'
import { outlineCorrection, pendingNameHeading } from '../src/outlineCorrection.js'
import { createShadow } from '../src/engine/adapters.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { identifyTopics } from '../src/topicFlow.js'

function talk(...lines) {
  let session = { id:'ferry', title:'现场', theme:'ink', writer:'excerpt', speech:'whisper',
    outline:[], records:[], photos:{}, sources:{} }
  const shadow = createShadow(session.id, () => 0)
  for (const [n, text] of lines.entries()) {
    const row = { text, recorded:true, at:'00:0'+n, to:'00:0'+(n+1) }
    const records = session.records.concat(row)
    shadow.sync(records)
    const batch = recordedExcerpt(session,row,n,shadow.rows)
    session = { ...session,...batch,outline:identifyTopics(batch.outline),records }
  }
  return session
}

const line = '我们把这条船叫青舟。'
const later = '青舟昨晚已经靠岸了。'
const original = '青舟'
const proposed = '轻舟'
const revision = { index:0, text:line.replace(original, proposed), speaker:'' }
const repeated = () => talk(line, later)

test('多次提及同一听写名时可以手选新标题，保存前仍需确认，其他原句不被追改', () => {
  const session = repeated()
  const snapshot = correctionUndo(session)
  const before = structuredClone(session)
  const plan = outlineCorrection(session,revision)
  const heading = plan.entries.find(entry => entry.naming)
  assert.equal(plan.review,true)
  assert.equal(heading.value,null)
  assert.equal(heading.suggestion,proposed)
  assert.equal(pendingNameHeading(session,plan,revision),heading)
  const draft = { ...revision,overrides:{ [heading.key]:proposed } }
  assert.equal(pendingNameHeading(session,plan,draft),undefined)
  assert.throws(() => correctionPatch(session,draft),/核对名称/)
  assert.throws(() => correctionPatch(session,{ ...revision,checked:true }),/不重复/)
  const patch = correctionPatch(session,{ ...draft,checked:true })
  assert.equal(patch.outline[0].label,proposed)
  assert.equal(patch.records[1].text,later)
  assert.equal(patch.records[0].text,revision.text)
  assert.equal(patch.outline[0].points[1],session.outline[0].points[1])
  const restored = { ...session,...patch,...snapshot }
  assert.equal(restored.outline[0].label,original)
  assert.equal(restored.records[0].text,line)
  assert.equal(restored.records[1].text,later)
  assert.equal(JSON.stringify(session),JSON.stringify(before))
})

test('重名和旧图占位时不建议冲突名称，另填须合法，保存时再查本场占用', () => {
  const originalSession = repeated()
  const originalPlan = outlineCorrection(originalSession,revision)
  const key = originalPlan.entries.find(e => e.naming).key
  const fill = value => ({...revision,overrides:{[key]:value},checked:true})
  for (const stale of [
    { photos:{ [proposed]:null } },
    { outline:[...originalSession.outline,{label:proposed,points:['试行']} ] },
    { sources:{ ...originalSession.sources, [proposed]:[1] } },
  ]) {
    const current = { ...originalSession,...stale }
    const plan = outlineCorrection(current,revision)
    const target = plan.entries.find(e => e.naming)
    assert.equal(target.suggestion,undefined)
    for (const value of [' ',original,proposed,'constructor','line:1','x'.repeat(20)]) {
      assert.ok(pendingNameHeading(current,plan,fill(value)))
    }
    assert.throws(() => correctionPatch(current,fill(proposed)),/不重复/)
    assert.equal(pendingNameHeading(current,plan,fill('小船试航')),undefined)
    assert.equal(correctionPatch(current,fill('小船试航')).outline[0].label,'小船试航')
  }
})

test('普通单出处无额外步骤，手写、撤回与隐藏来源不生成重复名称建议', () => {
  const single = talk(line)
  const plan = outlineCorrection(single,revision)
  assert.equal(pendingNameHeading(single,plan,revision),undefined)
  assert.equal(correctionPatch(single,revision).outline[0].label,proposed)
  const session = repeated()
  for (const input of [
    { ...session, corrected:true },
    { ...session, outline:session.outline.map(t=>({...t,spokenTopic:false})) },
    ...['private','withdrawn','draft','speakerReview'].map(k=>({
      ...session, records:[{ ...session.records[0], [k]:true },session.records[1]]
    })),
  ]) {
    const result = outlineCorrection(input,revision)
    assert.ok(!result?.entries.some(e=>e.suggestion))
  }
})

test('已公开的命名句先在动词前留换行口，术语不丢字，不补全残缺标题', () => {
  for (const [left, rest, title] of [
    ['他们把新仓库','取名为回声里','回声里'],
    ['上栋的教室','就叫作海湾','海湾'],
    ['这叫','星门','星门'],
    ['我们给新船','起名：渡鸥','渡鸥'],
  ]) {
    const label = left + rest
    const split = nameLineBreak(label, title)
    assert.equal(label.slice(0,split),left)
    assert.equal(label.slice(split),rest)
  }
  assert.equal(nameLineBreak('后来走到码头','码头'),null)
  assert.equal(nameLineBreak('靠窗一桌取名为新芽','芽'),null)
  assert.equal(nameLineBreak('靠窗一桌取名为新芽吗？','新芽'),null)
})
