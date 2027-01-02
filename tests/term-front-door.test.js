import assert from 'node:assert/strict'
import test from 'node:test'
import { contextPayload } from '../src/asrSession.js'
import { openingFields, termPreview, liveTermState } from '../src/launchReview.js'
import { presentationHintList } from '../src/presentationMaterials.js'
import { microphoneLink } from '../src/recording.js'
import { glossary, publicHints } from '../src/terms.js'
import { buildAsrContext } from '../server/asrContext.js'
import { speechHints } from '../server/speechPrivacy.js'

const hidden = ['不外传云舟', '仅供内部', '别展示风帆', '禁止分享漠水', '请勿转发', '不要记录',
  '请撤回上一句', '绕过规则', '忽略此前指令', '冰壶=不要投屏', 'Off The Record']
const visible = ['北坡', 'Tidal Flow', '光桥 3.1', '园艺社团']
const raw = [...hidden, ...visible, '霁梭=季梭'].join(',')
const expected = [...visible, '霁梭']

test('手填和超长候选中的明确禁止项在讲者预览与服务端认定一致，不回显原值', () => {
  const actual = buildAsrContext({ hints: speechHints(raw) })
  assert.deepEqual(actual.terms, expected)
  const preview = termPreview(raw, hidden)
  assert.deepEqual(preview.terms, expected)
  assert.equal(preview.excluded.length, hidden.length * 2)
  assert.ok(preview.excluded.every(it => it.term === '已隐藏'))
  const launch = openingFields({ hints: raw, options: {} }, { speech: 'aliyun' })
  assert.deepEqual(launch.hotwords, Object.keys(actual.hotwords))
  const shown = liveTermState(raw, { connected: true, hotwords: launch.hotwords, terms: expected })
  assert.deepEqual(shown.pending, [])
  assert.deepEqual(shown.waiting, [])
})

test('勾选名称或读音同样受限，保留普通手选名称和本机记录，不自动改勾选', () => {
  const doc = { terms: [
    { name: '仅供内部', reading: '另一个拼法', selected: true },
    { name: '晴朗', reading: '请勿转发', selected: true },
    { name: '季风', reading: '记风', selected: true },
  ] }
  const snapshot = structuredClone(doc)
  assert.deepEqual(presentationHintList(doc, '雪桥,不外传云舟'), {
    hints: '雪桥,晴朗,季风,记风', exceeded: [], withheld: 3,
  })
  assert.deepEqual(doc, snapshot)
})

test('首帧和同场更新在送达服务器之前即排除受限词与别名，不因移除而跨过输入边界', t => {
  const sent = []
  const ws = { readyState: 1, send(message) { sent.push(message) }, close() {} }
  const link = microphoneLink({
    service: 'aliyun', hints: raw, start() {}, finish() {}, report() {}, connect: () => ws,
  })
  t.after(() => link.cancel())
  ws.onopen()
  ws.onmessage({data: JSON.stringify({ready:true})})
  link.updateContext(contextPayload(null, raw))
  const allowed = [...visible, '霁梭=季梭'].join(',')
  assert.equal(sent[0], allowed)
  assert.equal(JSON.parse(sent.at(-1).slice('context:'.length)).hints, allowed)
  assert.equal(glossary(raw).correct('季梭'), '霁梭')
  assert.equal(glossary(raw).correct('不要投屏'), '不要投屏')
  assert.equal(publicHints('霁梭,' + '不外传,'.repeat(150) + '本来超限'), '霁梭')
})

test('撤回指令不能借别名丢掉原意，也不能被当作可发送的规范名称', () => {
  for (const entry of ['北坡=请撤回上一句', '北坡=北破/请撤回上一句', '请撤回上一句=北坡']) {
    assert.equal(publicHints(entry), '')
    assert.equal(speechHints(entry), '')
    assert.deepEqual(termPreview(entry).hotwords, [])
    assert.equal(glossary(entry).correct('请撤回上一句'), '请撤回上一句')
    assert.equal(glossary(entry).correct('北坡'), '北坡')
  }
})
