// Read only Git's index. Never echo matched lines, credentials, or sensitive file names.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const maxBytes = 10 * 1024 * 1024
const git = (...args) =>
  execFileSync('git', args, { maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] })
const fields = (...args) =>
  git(...args)
    .toString('utf8')
    .split('\0')
    .slice(0, -1)

// Include force-added files. Use the staged rules even if the working tree has changed.
function ignoredInIndex() {
  const dir = mkdtempSync(join(tmpdir(), 'voxweave-check-'))
  try {
    const file = join(dir, 'rules')
    writeFileSync(file, git('cat-file', 'blob', ':.gitignore'), { mode: 0o600 })
    return new Set(fields('ls-files', '-ci', '-z', '--exclude-from=' + file))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const signals = [
  [
    '本机资料路径',
    /(?:[\p{L}\p{N}_-]\.noindex[\\/]|[\\/](?:Users|home)[\\/][^\\/\s]+[\\/](?:Documents|Downloads|Desktop|Library|AppData)[\\/])/iu,
  ],
  ['部署控制台链接', /\brailway\.com\/project\/[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}\b/iu],
  [
    '服务密钥或令牌',
    /(?:sk-[\w-]{20,}|AIza[\w-]{32,}|gh[pousr]_[\w]{24,}|github_pat_[\w]{24,}|AKIA[A-Z0-9]{16})/u,
  ],
  ['私钥', /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/u],
  [
    '疑似明文凭据',
    /(?:\b[\w-]*(?:api[_-]?key|password|passwd|secret|access[_-]?token|refresh[_-]?token))["']?\s*[:=]\s*["'][^"'\s]{6,}["']|\bBearer +[\w.~-]{20,}|https?:\/\/[^\s/:]+:[^@\s/]+@/iu,
  ],
  [
    '疑似配置凭据',
    /^\s*(?:export\s+)?(?:[\w-]+[_-])?(?:api[_-]?key|password|passwd|token|secret|access[_-]?token|refresh[_-]?token)\s*[:=]\s*[a-z0-9_./+-]{6,}\s*$/imu,
  ],
  ['手机号', /(?<![a-zA-Z0-9.])(?:\+?86[ -]?)?1[3-9]\d[ -]?\d{4}[ -]?\d{4}(?![a-zA-Z0-9])/u],
  ['身份证号', /(?<!\d)[1-9]\d{5}(?:19|20)\d{2}[01]\d[0-3]\d\d{3}[\dxX](?!\d)/u],
  ['学号', /(?:学号|student[ _-]?(?:id|number))[^\n\d]{0,16}[a-z]{0,3}\d{5,}/iu],
]

function checkText(path, text) {
  if (path === '.env.example') {
    for (const line of text.split(/\r?\n/)) {
      if (/^\s*(?:export\s+)?[\w-]*(?:KEY|TOKEN|SECRET|PASS(?:WORD)?|WORKSPACE)\s*=\s*\S/iu.test(line))
        return '环境模板必须留空凭据'
    }
  }
  const normalized = text.normalize('NFKC').replace(/[\u200b-\u200f]/gu, '')
  return signals.find(([, re]) => re.test(normalized))?.[0]
}

function main() {
  const entries = fields(
    'diff',
    '--cached',
    '--raw',
    '-z',
    '--no-abbrev',
    '--no-renames',
    '--diff-filter=ACMT',
  )
  const ignored = ignoredInIndex()
  let blocked = 0
  let binary = 0
  for (let i = 0; i < entries.length; i += 2) {
    const [, mode, , oid] = entries[i].split(' ')
    const path = entries[i + 1]
    let reason
    if (ignored.has(path)) reason = '属于本机保留范围'
    else if (checkText(path, path)) reason = '文件名含敏感信息'
    else if (!mode.startsWith('100')) reason = '链接或子模块需单独核对'
    else if (Number(git('cat-file', '-s', oid)) >= maxBytes) reason = '单文件达到 10 MiB'
    else {
      const bytes = git('cat-file', 'blob', oid)
      if (bytes.includes(0)) binary++
      else reason = checkText(path, bytes.toString('utf8'))
    }
    if (reason) {
      blocked++
      console.error('暂存文件 #' + (i / 2 + 1) + ' · ' + reason)
    }
  }
  console.log(
    '检查暂存文件 ' +
      entries.length / 2 +
      ' 份，命中 ' +
      blocked +
      ' 份，二进制待人工核对 ' +
      binary +
      ' 份。',
  )
  if (blocked) {
    console.error(
      '用 git diff --cached --name-only --no-renames --diff-filter=ACMT 按序定位，清理后重新暂存。',
    )
    process.exitCode = 1
  }
}

try {
  main()
} catch {
  console.error('无法读取暂存区或暂存的 .gitignore，检查未完成。')
  process.exitCode = 2
}
