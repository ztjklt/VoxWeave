import { join } from 'node:path'
import { existsSync } from 'node:fs'

// On Windows the one-click installer and the packaged app share the same
// per-user environment. Development can still use a checkout's own venv.
export function speechHomeFor(root, env = process.env, platform = process.platform, setup = false) {
  if (env.ZHIYU_SPEECH_HOME) return env.ZHIYU_SPEECH_HOME
  if (platform !== 'win32' || !env.APPDATA) return root
  if (!setup && existsSync(join(root, '.venv', 'Scripts', 'python.exe'))) return root
  return join(env.APPDATA, '织语', 'Speech')
}
