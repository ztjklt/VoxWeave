import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { usageFile } from '../server/usage.js'
import { desktopEdition } from '../desktop/edition.js'
const product = desktopEdition(process.argv.includes('--trial'))
const path = product.trial ? join(dirname(dirname(usageFile)), product.name, 'usage-v1.json') : usageFile
try {
  const r = JSON.parse(readFileSync(path, 'utf8'))
  console.log(product.name + ' 本机累计，自 ' + r.started + ' 起。金额为估算，未计价部分以服务商账单为准。')
  for (const [key, name] of Object.entries({ deepseek: 'DeepSeek', openai: 'GPT', gemini: 'Gemini', aliyun: '百炼' })) {
    const s = r.providers[key]
    if (!s && key === 'aliyun') continue
    console.log(
      name,
      s.calls +
        ' 次，其中失败 ' +
        s.failed +
        ' 次，已知 ' +
        s.tokens +
        ' token，' +
        s.images +
        ' 张位图，' +
        s.seconds.toFixed(1) +
        ' 秒音频，估算 ' +
        (['deepseek', 'aliyun'].includes(key) ? '¥' : '$') +
        s.cost.toFixed(6) +
        '，另有 ' +
        s.unpriced +
        (key === 'aliyun' ? ' 次待核，已发送 ' + s.sentSeconds.toFixed(1) + ' 秒，自 ' + s.since + ' 计' : ' 次未计价'),
    )
  }
} catch {
  console.log('未找到可核实的本机用量，不能推定为零。')
  process.exitCode = 1
}
