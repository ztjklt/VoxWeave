// Optional, local-only image checks. The application never installs weights.
import { existsSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { speechHomeFor } from './speechHome.js'

export const photoRevision = '6b7c523703ae26e39be4b03774966f8571c7f523'
export const photoFiles = [
  ['tokenizer.json', 2224119, 'f7f3b7af117d467b58374797691a6438d3e6b9e9cef800dfd5dced7f697a90cd'],
  ['text_model_quantized.onnx', 64504507, '73baab855d406190da9faa498cfedf65f15cf309f4cc7385b7b032e6d08e5c3a'],
  ['vision_model_quantized.onnx', 89117001, '583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299'],
]
const root = fileURLToPath(new URL('../', import.meta.url))
export function photoRuntime(home = speechHomeFor(root)) {
  const model = join(home, '.models', 'clip-vit-b32-' + photoRevision.slice(0, 10))
  const executables = process.platform === 'win32' ? ['Scripts/python.exe'] : ['bin/python', 'bin/python3']
  const python = executables.map(name => join(home, '.venv', name)).find(existsSync)
  return { model, python }
}
export function photoModelReady(runtime = photoRuntime()) {
  try {
    return !!runtime.python && photoFiles.every(([file, size]) => {
      const stat = statSync(join(runtime.model, file))
      return stat.isFile() && stat.size === size
    })
  } catch {
    return false
  }
}
