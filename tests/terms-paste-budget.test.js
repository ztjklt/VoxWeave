import test from 'node:test'
import assert from 'node:assert/strict'
import { pasteHints, parseTermFile, importHintReport, mergeHintReport, mergeHints } from '../src/termPresets.js'
import { termPreview } from '../src/launchReview.js'
import { contextPayload } from '../src/asrSession.js'
import { speechHints } from '../server/speechPrivacy.js'
import { buildAsrContext } from '../server/asrContext.js'

test('600 字的第一个完整词条不需要开头逗号，读音和写法保持完整', () => {
  for (const length of [599,600,601]) {
    const entry = '云图=' + '云'.repeat(length-3)
    const expected = length <= 600 ? entry : ''
    const result = importHintReport('', '术语\r\n'+entry)
    assert.equal(mergeHints('', entry), expected)
    assert.equal(parseTermFile(entry), expected)
    assert.deepEqual(result, { hints: expected, added: +!!expected, skipped: +!expected })
    const local = termPreview(result.hints)
    const outbound = buildAsrContext({hints:speechHints(contextPayload(null,result.hints).hints)})
    assert.deepEqual(local.hotwords, expected?['云图']:[])
    assert.deepEqual(Object.keys(outbound.hotwords), local.hotwords)
    assert.equal(outbound.funContext.includes('云云'),false)
  }
})

test('文件先去重再和手填表合并，不能提前丢弃文件靠后的可容纳项', () => {
  const longer = '光度计=' + '计'.repeat(594)
  const report = importHintReport('光度计=光路计','术语\n' + longer + '\n星象仪\n光度计')
  assert.deepEqual(report,{hints:'光度计=光路计,星象仪',added:1,skipped:0})
  assert.deepEqual(mergeHintReport('手填', '手填,山崖,不完整项,壁画',8), {hints:'手填,山崖,壁画',added:2,skipped:1})
})

test('粘贴多行词和读法按行分开，保留原有两侧和选区', () => {
  const old = '上游,中游,下游'
  const both = '溪谷=溪谷地,High Tide,咸潮'
  const result = pasteHints(old,3,5,'\uFEFF溪谷=溪谷地\r\nHigh Tide\t咸潮')
  assert.deepEqual(result,{hints:'上游,'+both+',下游',cursor:3+both.length})
  assert.equal(pasteHints('红绿',1,1,'黄').hints,'红黄绿')
  assert.deepEqual(termPreview(result.hints).hotwords,['上游','溪谷','High Tide','咸潮','下游'])
  assert.deepEqual(pasteHints(old,3,5,'   '),{hints:old})
})

test('粘贴超过剩余空间时绝不把截掉一半的专名或别名发出去，提示也不泄漏原文', () => {
  const prefix = '海浪=' + '浪'.repeat(590) + ','
  assert.equal(prefix.length,594)
  const result = pasteHints(prefix,prefix.length,prefix.length,'潮汐表\n新风力仪=仅内部')
  assert.equal(result.hints, prefix+'潮汐表')
  assert.match(result.warning,/末尾 1 项/)
  assert.doesNotMatch(result.warning,/潮汐|新风|内部/)
  const output = contextPayload(null,result.hints).hints
  assert.deepEqual(termPreview(output).terms,['海浪','潮汐表'])
  for (const [start,end] of [[2,3],[0,0],[594,594]]) {
    const impossible = pasteHints(prefix,start,end,'西侧潮位观测浮标')
    assert.equal(impossible.hints,prefix)
    assert.match(impossible.warning,/未变/)
  }
  const enough = pasteHints(prefix,594,594,'潮位观测浮标')
  assert.equal(enough.hints.length,600)
  assert.equal(enough.warning,undefined)
})
