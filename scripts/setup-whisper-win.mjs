// One-shot Windows setup for the local Whisper environment used by file import
// and offline live transcription. Run: node scripts/setup-whisper-win.mjs
// Installs dependencies in the user's Speech venv and reuses complete model files.
import { speechHomeFor } from '../server/speechHome.js'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const home = speechHomeFor(root, process.env, process.platform, true)
const venv = join(home, '.venv')
const python = join(venv, 'Scripts', 'python.exe')
const modelDir = process.env.FORMA_ASR_PATH || join(home, '.models', 'whisper')
const model = 'mobiuslabsgmbh/faster-whisper-large-v3-turbo'
const required = ['model.bin', 'tokenizer.json', 'config.json']

function run(cmd, args, label) {
  console.log('\n> ' + label)
  const res = spawnSync(cmd, args, { stdio: 'inherit' })
  if (res.error || res.status !== 0) throw Error(label + ' 失败')
}

if (process.platform !== 'win32') throw Error('此脚本仅用于 Windows；macOS 请使用现有 .venv 或模型缓存。')
if (!existsSync(python)) {
  const base = process.env.ZHIYU_PYTHON || 'py'
  const launcher = /(?:^|[\\/])py(?:\.exe)?$/i.test(base) ? ['-3'] : []
  const probe = spawnSync(base, [...launcher, '--version'], { encoding: 'utf8' })
  if (probe.status !== 0)
    throw Error('未找到 Python 3，请先安装 Python 3.10+ 并勾选 Add to PATH，或设置 ZHIYU_PYTHON。')
  console.log('使用解释器：' + probe.stdout.trim())
  run(base, [...launcher, '-m', 'venv', venv], '创建本机虚拟环境 .venv')
}
run(
  python,
  [
    '-m',
    'pip',
    'install',
    '--disable-pip-version-check',
    'faster-whisper',
    'huggingface_hub',
    'opencc-python-reimplemented',
    'sherpa-onnx',
  ],
  '安装 faster-whisper 与中文依赖',
)

mkdirSync(modelDir, { recursive: true })
if (!required.every((f) => existsSync(join(modelDir, f)))) {
  run(
    python,
    [
      '-c',
      'from huggingface_hub import snapshot_download; snapshot_download(' +
        JSON.stringify(model) +
        ', local_dir=' +
        JSON.stringify(modelDir) +
        ', allow_patterns=["model.bin","tokenizer.json","config.json","vocabulary.json","preprocessor_config.json"])',
    ],
    '下载 Whisper large-v3-turbo 模型（约 1.6 GB，需可访问 Hugging Face）',
  )
}
if (!required.every((f) => existsSync(join(modelDir, f))))
  throw Error('模型文件不完整，请手动下载 ' + model + ' 到 ' + modelDir)
console.log('\n本机 Whisper 环境已就绪：' + python + '\n模型目录：' + modelDir)
console.log('重启「织语.exe」后，「本机听写」与「导入录音」即可使用。')
console.log(
  '若无法访问 Hugging Face，可设置 HF_ENDPOINT=https://hf-mirror.com 后重跑本脚本，或设置 FORMA_ASR_PATH 指向已有模型目录。',
)
