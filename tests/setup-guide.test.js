import { test } from 'node:test'
import assert from 'node:assert/strict'
import { group2 } from '../src/modelGroup.js'
import { presets, dataFlow, localStatus, setupGuide, animationStatus } from '../server/setupGuide.js'
import { pricingTable } from '../server/usage.js'

const ready = {
  whisper: true,
  speakers: true,
  qwen: true,
  deepseek: true,
  openai: true,
  gemini: true,
  modelGroups: [group2],
}

test('三档预设固定为推荐默认、只在本机与自定义', () => {
  assert.deepEqual(
    presets(ready).map((p) => p.id),
    ['recommended', 'localOnly', 'custom'],
  )
  const custom = presets(ready).find((p) => p.id === 'custom')
  assert.equal(custom.routes, null)
})

test('推荐档仅用 DeepSeek Flash 提炼，只在本机档不出设备且无会议纪要', () => {
  const list = presets(ready)
  const recommended = list.find((p) => p.id === 'recommended').routes
  const localOnly = list.find((p) => p.id === 'localOnly').routes
  assert.equal(recommended.speech, 'whisper-speakers')
  assert.equal(recommended.writer, 'deepseek')
  assert.equal(recommended.minutes, 'deepseek-flash')
  assert.equal(recommended.leavesDevice, undefined)
  assert.equal(localOnly.art, 'local')
  assert.equal(localOnly.minutes, null)
  assert.equal(list.find((p) => p.id === 'localOnly').leavesDevice, false)
})

test('预设随可用能力降级：无本机模型时退回文字输入与原文摘录', () => {
  const bare = presets({})
  const recommended = bare.find((p) => p.id === 'recommended').routes
  const localOnly = bare.find((p) => p.id === 'localOnly').routes
  assert.equal(recommended.speech, 'local')
  assert.equal(recommended.writer, 'excerpt')
  assert.equal(recommended.minutes, null)
  assert.equal(localOnly.writer, 'excerpt')
})

test('数据去向逐项标注是否出设备，且不承诺超出口径的存储行为', () => {
  const flow = dataFlow()
  assert.ok(flow.summary.includes('不上传'))
  assert.ok(flow.items.length >= 6)
  assert.ok(flow.items.every((i) => typeof i.leavesDevice === 'boolean'))
  assert.equal(flow.items.find((i) => i.id === 'whisper').leavesDevice, false)
  assert.equal(flow.items.find((i) => i.id === 'deepseek').leavesDevice, true)
})

test('费用口径含本机零费用、高峰说明与估算免责', () => {
  const price = pricingTable()
  assert.equal(price.models.find((m) => m.id === 'whisper').price, '¥0.00')
  assert.ok(price.peakNote.includes('2 倍'))
  assert.ok(price.caveat.includes('不代表账户余额'))
  assert.ok(price.models.some((m) => m.peak === true))
})

test('Whisper 禁用时给出原因与启用指引，且说明不是程序故障', () => {
  const local = localStatus({ whisper: false, speakers: false, qwen: false })
  assert.equal(local.whisper.label, '未配置（禁用）')
  assert.equal(local.whisper.available, false)
  assert.ok(local.whisper.howToEnable.includes('ZHIYU_SPEECH_HOME'))
  assert.ok(local.whisper.impact.includes('不是程序故障'))
})

test('Whisper 禁用时列出具体缺失项，并说明 Fun-ASR 云端回退', () => {
  const local = localStatus({
    whisper: false,
    whisperCheck: {
      ready: false,
      missing: ['本机 Python 虚拟环境', 'Whisper 模型目录'],
    },
    aliyun: true,
  })
  assert.deepEqual(local.whisper.missing, ['本机 Python 虚拟环境', 'Whisper 模型目录'])
  assert.match(local.whisper.reason, /本机 Python 虚拟环境；Whisper 模型目录/)
  assert.ok(local.whisper.howToEnable.includes('setup-whisper-win.mjs'))
  assert.match(local.whisper.fallback, /Fun-ASR/)
})

test('Whisper 就绪时标记已就绪并保留普通听写不受分人影响', () => {
  const local = localStatus({ whisper: true, speakers: false, qwen: false })
  assert.equal(local.whisper.label, '已就绪')
  assert.equal(local.speakers.available, false)
  assert.ok(local.speakers.impact.includes('不影响普通本机听写'))
})

test('setupGuide 汇总各块、场景词表与动效状态，且不含任何密钥或提示词', () => {
  const guide = setupGuide(ready)
  assert.deepEqual(Object.keys(guide).sort(), [
    'animation',
    'dataFlow',
    'local',
    'presets',
    'pricing',
    'termPresets',
  ])
  assert.ok(guide.termPresets.some((p) => p.id === 'finance' && p.terms.includes('废止')))
  assert.equal(guide.animation.enabled, false)
  const text = JSON.stringify(guide)
  assert.ok(!/api[_-]?key|secret|apikey|password/i.test(text))
})

test('动效状态默认关闭，开启时给出规划模型与公开上下文口径', () => {
  const off = animationStatus(ready)
  assert.equal(off.enabled, false)
  assert.equal(off.label, '未开启')
  assert.ok(off.howToEnable.includes('ZHIYU_ANIMATION=1'))
  assert.ok(off.impact.includes('公开定稿'))
  assert.ok(!off.impact.includes('私有'))

  const on = animationStatus({ ...ready, animation: true })
  assert.equal(on.enabled, true)
  assert.equal(on.model, 'deepseek-flash')
  assert.ok(on.scenes.includes('trend'))
  assert.ok(on.assetSources.some((s) => s.includes('程序化图表')))

  const bare = animationStatus({ animation: true, gemini: true, openai: true })
  assert.equal(bare.model, 'gemini')
  assert.equal(bare.label, '已开启（本地规则 + 可选模型）')
  assert.equal(animationStatus({ animation: true }).model, null)
})

test('费用口径说明动效规划沿用既有模型单价且限流', () => {
  const price = pricingTable()
  assert.match(price.animationNote, /默认关闭/)
  assert.match(price.animationNote, /不另计费/)
  assert.match(price.animationNote, /3 秒/)
})

test('云端转写和纪要逐项披露音频与逐段原文，覆盖全部可选纪要服务', () => {
  const { summary, items } = dataFlow()
  assert.doesNotMatch(summary, /只有公开|不落盘/)
  assert.match(summary, /云端转写.*音频/)
  assert.match(summary, /纪要.*发言人.*原文/)
  for (const id of ['openai', 'gemini', 'aliyun']) {
    assert.match(items.find((item) => item.id === id).sends, /音频/)
  }
  for (const id of ['openai', 'gemini', 'deepseek']) {
    const item = items.find((it) => it.id === id)
    assert.ok(item.leavesDevice)
    assert.match(item.sends, /纪要.*标题.*发言人.*原文/)
  }
})

test('配置密钥不默认授权语音辅助云请求，单独开通后分别告知', () => {
  assert.equal(setupGuide(ready).animation.cloudEnabled, false)
  const enabled = setupGuide({ ...ready, animationAI: true, asrAI: true })
  assert.equal(enabled.animation.cloudEnabled, true)
  assert.match(enabled.dataFlow.summary, /动效规划.*定稿.*同音纠错.*上下文/)
})
