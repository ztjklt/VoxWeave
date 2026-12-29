import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { desktopFiles } from './desktop-files.mjs'

// Identify the code actually copied into a package, including local
// uncommitted edits. Do not read git, user settings, recordings or keys.
// This helps a presenter recognise a build. The OS verifies its signature.
export function desktopBuildId(root) {
  const assets = readdirSync(join(root, 'site/assets'), { withFileTypes: true })
    .filter(file => file.isFile() && /\.(?:css|m?js)$/u.test(file.name))
    .map(file => 'site/assets/' + file.name)
  const hash = createHash('sha256')
  // Some isolated trials embed a local rehearsal in index.html. That
  // document and user media must have no influence on the public label.
  for (const file of [...desktopFiles, ...assets].sort()) {
    const data = readFileSync(join(root, file))
    hash.update(file + '\0' + data.length + '\0').update(data)
  }
  return hash.digest('hex').slice(0, 10)
}
