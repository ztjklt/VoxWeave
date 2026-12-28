import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

test('wetland-only embeds the local MP3 and writes only the wetland preview', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'wetland-export-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const fixture = (name) => join(root, name)
  const project = (name) => fileURLToPath(new URL('../' + name, import.meta.url))
  for (const dir of ['dist/assets', 'scripts', 'previews']) await mkdir(fixture(dir), { recursive: true })
  for (const dir of ['src', 'node_modules']) await symlink(project(dir), fixture(dir))
  await symlink(project('public/art'), fixture('dist/art'))
  await copyFile(project('scripts/standalone.mjs'), fixture('scripts/standalone.mjs'))
  // Exercise the packager with a tiny fixture instead of building the app.
  const media = ['muse.png', 'lake.png', 'interview.mp3', 'book-fair.mp3', 'wetland-story.mp3', 'celebrate.gif']
  await writeFile(fixture('dist/assets/app.js'), JSON.stringify(media.map((name) => '/art/' + name)))
  await writeFile(fixture('dist/assets/test.woff2'), 'fixture')
  await writeFile(fixture('dist/assets/app.css'), '@font-face{src:url(/assets/test.woff2)}')
  await writeFile(fixture('dist/index.html'), [
    '<!doctype html><html lang="zh-CN"><head>',
    '<link rel="stylesheet" href="/assets/app.css">',
    '<script type="module" src="/assets/app.js"></script>',
    '</head><body></body></html>',
  ].join('\n'))
  await writeFile(fixture('previews/书展现场·跟随发言.html'), 'existing preview')

  execFileSync(process.execPath, [fixture('scripts/standalone.mjs'), '--wetland-only'])
  const html = await readFile(fixture('previews/随讲场景/湿地试讲.html'), 'utf8')
  const audio = await readFile(project('public/art/wetland-story.mp3'))
  assert.match(html, /<html data-start="wetland" /)
  assert.ok(html.includes('data:audio/mpeg;base64,' + audio.toString('base64')))
  assert.ok(!html.includes('/art/') && !html.includes('/assets/'))
  assert.equal(await readFile(fixture('previews/书展现场·跟随发言.html'), 'utf8'), 'existing preview')
  assert.deepEqual((await readdir(fixture('previews'))).sort(), ['书展现场·跟随发言.html', '随讲场景'])
  assert.ok(!(await readdir(root)).includes('Forma.html'))
})
