import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { build } from 'vite'
import { createCanvas } from '@napi-rs/canvas'

test('packaged OCR worker recognizes local text with no network or JavaScript evaluation', async () => {
  const output = await build({
    configFile: false,
    envFile: false,
    publicDir: false,
    logLevel: 'error',
    build: {
      write: false,
      rollupOptions: { input: 'src/presentationOcr.js', preserveEntrySignatures: 'strict' },
    },
  })
  const worker = output.output.find((o) => /^assets\/presentationOcrWorker-[\w-]+\.js$/u.test(o.fileName))
  assert.ok(worker)
  assert.ok(!output.output.some((o) => o.fileName.endsWith('.gz') || o.fileName.endsWith('.wasm')))
  const source = worker.source.toString()
  const canvas = createCanvas(1000, 220)
  const paint = canvas.getContext('2d')
  paint.fillStyle = 'white'
  paint.fillRect(0, 0, 1000, 220)
  paint.fillStyle = 'black'
  paint.font = '78px sans-serif'
  paint.fillText('2026 120 365', 50, 130)
  const resized = createCanvas(750, 165)
  resized.getContext('2d').drawImage(canvas, 0, 0, 750, 165)
  const png = [canvas, resized].map((c) => new Uint8Array(c.toBuffer('image/png')))
  let result
  const denied = () => {
    throw Error('no network')
  }
  const context = {
    importScripts: denied,
    location: { href: 'file://local' },
    postMessage: (x) => (result = x),
    performance,
    TextDecoder,
    TextEncoder,
    setTimeout,
    clearTimeout,
    atob,
    btoa,
    crypto,
    console,
    fetch: denied,
  }
  context.self = context
  vm.runInNewContext(source, context, { contextCodeGeneration: { strings: false, wasm: true } })
  await context.onmessage({ data: png })
  assert.ok(result.text?.replace(/\s+/gu, '').includes('2026120365'), JSON.stringify(result))
  assert.ok(result.confidence >= 0 && result.confidence <= 100)
})

test('desktop grants WebAssembly only to the packaged OCR worker; its network access is disabled', async (t) => {
  const { serveDesktop } = await import('../desktop/service.js')
  const { mkdir, mkdtemp, rm, writeFile } = await import('node:fs/promises')
  const { join } = await import('node:path')
  const { tmpdir } = await import('node:os')
  const folder = await mkdtemp(join(tmpdir(), 'zhiyu-ocr-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  await mkdir(join(folder, 'assets'))
  const paths = ['index.html', 'assets/other.js', 'assets/presentationOcrWorker-sAs82.js']
  for (const path of paths) await writeFile(join(folder, path), 'test')
  const server = await serveDesktop(folder, { port: 0, test: true })
  t.after(server.close)
  for (const path of paths) {
    const response = await fetch(server.url + (path === 'index.html' ? '' : path), {
      headers: { 'X-Zhiyu-Session': server.token },
    })
    assert.equal(response.status, 200)
    const policy = response.headers.get('content-security-policy')
    assert.ok(!policy.includes("'unsafe-eval'"))
    assert.equal(policy.includes("'wasm-unsafe-eval'"), path === paths[2])
    if (path === paths[2]) assert.match(policy, /connect-src 'none'/u)
    await response.text()
  }
})
