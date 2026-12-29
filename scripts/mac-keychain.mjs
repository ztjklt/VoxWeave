import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { keychainService } from '../server/credentials.js'

// The distribution uses the same stable Node-API ABI as @napi-rs/keyring.
// Compile a read-only helper for exactly one edition, never a CLI with key output.
export function buildKeychainAddon(output, trial) {
  const headers = join(dirname(dirname(process.execPath)), 'include', 'node')
  if (!existsSync(join(headers, 'node_api.h'))) throw Error('请安装含 Node-API 头文件的 Node.js')
  execFileSync('/usr/bin/xcrun', [
    'clang', '-bundle', '-undefined', 'dynamic_lookup', '-fvisibility=hidden', '-O2',
    '-Wall', '-Werror', '-Wno-deprecated-declarations', '-DNAPI_VERSION=8',
    '-DZHIYU_TRIAL=' + Number(trial), '-DZHIYU_SERVICE_NAME="' + keychainService(trial) + '"',
    '-I', headers, '-framework', 'Security', 'desktop/keychain.c', '-o', output,
  ], { stdio: 'inherit' })
}
