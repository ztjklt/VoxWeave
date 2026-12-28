import { copyFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { withPlayer, runLocalPlayer } from '../mac-player.mjs'

await withPlayer(
  { id: 'local.voxweave.rehearsal.canvas', name: '织语画布出片' },
  (target) => {
    for (const name of ['clock.cjs', 'main.cjs'])
      copyFileSync(join('scripts/motion/capture', name), join(target, name))
    writeFileSync(join(target, 'fixture.json'), JSON.stringify(process.cwd()))
    writeFileSync(
      join(target, 'package.json'),
      JSON.stringify({ name: 'zhiyu-film-preview', version: '1.0.0', main: 'main.cjs' }),
    )
  },
  process.argv.includes('--run') ? runLocalPlayer : undefined,
)
