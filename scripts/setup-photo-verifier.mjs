// Opt-in install from previously acquired, pinned model files. Never invoked
// by the app, a build, or setup of the speech and cloud providers.
import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { photoFiles, photoRevision, photoRuntime } from '../server/photoModel.js'
import { localScores } from '../server/photoVerifier.js'

const args = process.argv.slice(2)
const desktop = args[0] === '--mac'
const [source, ...additional] = args.slice(desktop ? 1 : 0)
if (desktop && process.platform !== 'darwin') throw Error('--mac 仅适用于 macOS 桌面版。')
const { model, python } = desktop
  ? photoRuntime(join(homedir(), 'Library/Application Support/织语/Speech'))
  : photoRuntime()
if (!source || additional.length || source.startsWith('-')) {
  console.log('用法：node scripts/setup-photo-verifier.mjs [--mac] 本机模型目录')
  console.log('--mac 用于安装过本机语音的正式版或试用版，省略时使用本地开发服务。')
  console.log('从固定版本取得 tokenizer.json 与 onnx 下的 text_model_quantized.onnx、vision_model_quantized.onnx。')
  console.log('https://huggingface.co/Xenova/clip-vit-base-patch32/tree/' + photoRevision)
  console.log('本机目录：' + model)
  process.exitCode = source === '--help' ? 0 : 1
} else {
  if (!python) throw Error('需先设置本机语音 Python 环境。')
  const checkRuntime = async folder => {
    // Exercise the same isolated worker and hashes as the running app.
    // The input is a blank test card. No file content is sent over HTTP.
    const pixels = [Buffer.alloc(224 * 224 * 3, 127).toString('base64')]
    const scores = await localScores('Test Card', pixels, null, { model: folder, python })
    if (scores?.length !== 1 || !Number.isFinite(scores[0]?.photo) || !Number.isFinite(scores[0]?.other))
      throw Error('本机核验自检未通过。请检查此语音环境的 numpy、onnxruntime、tokenizers。原模型未改动。')
  }
  const verify = (home, [file, bytes, digest]) => {
    let path = join(home, file)
    if (!existsSync(path) && file.endsWith('.onnx')) path = join(home, 'onnx', file)
    const stat = statSync(path)
    if (!stat.isFile() || stat.size !== bytes ||
      createHash('sha256').update(readFileSync(path)).digest('hex') !== digest)
      throw Error('本机模型校验失败，未修改原文件。' + file)
    return path
  }
  if (existsSync(model)) {
    for (const spec of photoFiles) verify(model, spec)
    await checkRuntime(model)
    console.log('本机核验模型已就绪，三个文件和离线推理均已验证。')
  } else {
    mkdirSync(dirname(model), { recursive: true })
    const temp = mkdtempSync(join(dirname(model), '.clip-'))
    try {
      for (const spec of photoFiles) {
        const path = verify(resolve(source), spec)
        copyFileSync(path, join(temp, basename(path)))
        verify(temp, spec)
      }
      await checkRuntime(temp)
      writeFileSync(join(temp, 'SOURCE.txt'), [
        'Xenova/clip-vit-base-patch32, MIT, OpenAI CLIP',
        'https://huggingface.co/Xenova/clip-vit-base-patch32/tree/' + photoRevision,
        'https://github.com/openai/CLIP/blob/main/LICENSE',
        ...photoFiles.map(([file, , hash]) => hash + '  ' + file),
      ].join('\n') + '\n')
      if (existsSync(model)) throw Error('目的地已存在，原文件已保留。')
      renameSync(temp, model)
      console.log('已安装本机图片核验模型。仅本机使用，不会自动联网更新。')
    } finally {
      rmSync(temp, { recursive: true, force: true })
    }
  }
}
