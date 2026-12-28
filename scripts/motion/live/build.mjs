import { build } from 'vite'
import { copyFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { withPlayer, runLocalPlayer } from '../mac-player.mjs'

const second = process.argv.includes('--second')
const run = process.argv.includes('--run')
if (run) mkdirSync('output/liveart', { recursive: true })
await withPlayer(
  {
    id: second ? 'local.zhiyu.live.verify' : 'local.zhiyu.live.audit',
    name: second ? '本机投影复测' : '本机画布采样',
  },
  async (target) => {
    const here = resolve('scripts/motion/live')
    writeFileSync(
      join(target, 'package.json'),
      JSON.stringify({ name: 'zhiyu-live-check', version: '1.0.0', main: 'main.cjs' }),
    )
    await build({
      configFile: false,
      base: './',
      root: here,
      publicDir: false,
      build: { outDir: join(target, 'stage'), emptyOutDir: true, assetsInlineLimit: 4096 },
    })
    for (const file of ['main.cjs', 'bridge.cjs']) copyFileSync(join(here, file), join(target, file))
    writeFileSync(
      join(target, 'fixture.json'),
      JSON.stringify({ base: process.cwd(), node: process.execPath }),
    )
  },
  run ? runLocalPlayer : undefined,
)
