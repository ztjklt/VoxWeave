// Verify the packaged server and its real assets without starting a second GUI or microphone.
import { resolve, join } from 'node:path'
import { readdirSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { verifyApp } from '../../mac-app.mjs'
const binary = process.argv[2]
if (!binary) throw Error('Pass the signed desktop bundle')
verifyApp(binary)
const root = resolve(binary, 'Contents/Resources/app')
for (const file of ['server/funAsr.js', 'server/speech.js', 'server/visualStrategy.js', 'desktop/service.js'])
  assert.ok(readFileSync(file).equals(readFileSync(join(root, file))), file + ' is stale')
const { serveDesktop } = await import(pathToFileURL(join(root, 'desktop/service.js')))
const { url, token, close } = await serveDesktop(join(root, 'site'), { port: 0 })
try {
  const headers = { 'X-Zhiyu-Session': token }
  const index = await fetch(url, { headers })
  assert.equal(index.status, 200)
  const script = readdirSync(join(root, 'site/assets')).find((file) => file.endsWith('.js'))
  const client = await fetch(url + 'assets/' + script, { headers })
  assert.equal(client.status, 200)
  const contents = await client.text()
  assert.equal(/productTest|ZY_APPROVED|observeProduct|sk-proj-[a-zA-Z0-9_-]{25,}/.test(contents), false)
  const status = await fetch(url + 'api/forma/status', {
    headers: { ...headers, origin: new URL(url).origin, 'Content-Type': 'application/json' },
    method: 'POST',
    body: '{}',
  })
  assert.equal(status.status, 200)
  const saved = await status.json()
  console.log('Signature, renderer, local API verified. No test adapter in production renderer.')
  console.log('Configured providers', {
    aliyun: !!saved.aliyun,
    openai: !!saved.openai,
    gemini: !!saved.gemini,
    deepseek: !!saved.deepseek,
    group2: !!saved.modelGroups?.includes('test-group-2'),
  })
} finally {
  close()
}
