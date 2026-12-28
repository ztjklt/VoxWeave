// Usage from repository root on macOS:
// node scripts/motion/product/run.mjs --live <audio file> [seconds]
// This deliberately makes paid speech and model calls. The optional duration
// limits playback but never speeds up a file or repeats it to fill space.
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, statSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { withProductPlayer } from './build.mjs'
const [mode, file, duration] = process.argv.slice(2)
if (mode !== '--live' || !file) {
  console.error('本项测试会调用付费服务。用法为 node scripts/motion/product/run.mjs --live 音频文件 [秒数]')
  process.exit(2)
}
const input = resolve(file)
if (!statSync(input).isFile()) throw Error('需要本地音频文件')
const meta = JSON.parse(
  execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-protocol_whitelist',
      'file,pipe',
      '-show_entries',
      'format=duration:stream=codec_type',
      '-of',
      'json',
      input,
    ],
    { encoding: 'utf8' },
  ),
)
if (!meta.streams.some((s) => s.codec_type === 'audio') || meta.streams.some((s) => s.codec_type === 'video'))
  throw Error('盲测只接收已经分离的原声')
const seconds = Number(duration ?? Math.ceil(Number(meta.format.duration)))
if (!Number.isFinite(seconds) || seconds <= 0) throw Error('请指定有效的秒数')
process.umask(0o077)
const root = resolve('output/act/zy-run')
mkdirSync(root, { recursive: true })
let out
await withProductPlayer((executable) => {
  out = mkdtempSync(join(root, 'test-'))
  console.log('录制目录', out)
  const run = spawnSync(executable, [], {
    env: { ...process.env, ZY_APPROVED: '1', ZY_SECONDS: String(seconds), ZY_AUDIO: input, ZY_OUTPUT: out },
    stdio: 'ignore',
  })
  if (run.status !== 0) throw Error('测试未完整结束，请检查该目录的 events.ndjson')
})
const report = execFileSync(process.execPath, ['scripts/motion/product/report.mjs', out], {
  encoding: 'utf8',
})
writeFileSync(join(out, 'metrics.json'), report)
const result = JSON.parse(report)
if (!result.complete || result.gaps || result.failed || !result.finals || !result.graph.points)
  throw Error('录制存在丢包、接口异常、缺失上屏或未处理完的定稿，请查看 metrics.json')
console.log('实录已保存', join(out, 'product.mp4'))
