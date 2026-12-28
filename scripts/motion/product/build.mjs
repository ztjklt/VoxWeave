import { build } from 'vite'
import { copyFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { withPlayer } from '../mac-player.mjs'

// Instrument only this private build, never the installed app.
export async function withProductPlayer(use, second = false) {
  await withPlayer(
    {
      id: second ? 'local.zhiyu.test.speech' : 'local.zhiyu.test.product',
      name: second ? '织语分句复测' : '织语现场测试',
      background: true,
    },
    async (target) => {
      const here = resolve('scripts/motion/product')
      writeFileSync(
        join(target, 'package.json'),
        JSON.stringify({ name: 'zhiyu-product-test', version: '1.0.0', main: 'main.cjs' }),
      )
      await build({
        configFile: false,
        mode: 'desktop',
        root: process.cwd(),
        plugins: [
          {
            name: 'observe-live-product',
            enforce: 'pre',
            transform(code, id) {
              if (id !== resolve('src/App.jsx')) return
              const needle = '  function startCanvas(data) {'
              if (code.split(needle).length !== 2) throw new Error('Check App.jsx test hook')
              return (
                "import { observeProduct } from '../scripts/motion/product/probe.js'\n" +
                code.replace(
                  needle,
                  '  React.useLayoutEffect(() => { observeProduct({startCanvas,studio,canvasGraph,voice,captionsOn,suspended,planned,setStage,applyVisuals}) })\n' +
                    needle,
                )
              )
            },
          },
        ],
        build: { outDir: join(target, 'site'), emptyOutDir: true, assetsInlineLimit: 4096 },
      })
      for (const file of ['main.cjs', 'preload.cjs']) copyFileSync(join(here, file), join(target, file))
      writeFileSync(
        join(target, 'fixture.json'),
        JSON.stringify({ base: process.cwd(), node: process.execPath }),
      )
    },
    use,
  )
}

if (import.meta.main) await withProductPlayer(undefined, process.argv.includes('--second'))
