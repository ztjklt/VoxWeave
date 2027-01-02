// The album is a self-contained export. Nothing is read from a live meeting.
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { build } from 'vite'

const name = process.argv[2]
if (!name || !/\.html$/i.test(name)) throw new Error('请指定要新建的 .html 文件路径')
const root = fileURLToPath(new URL('..',import.meta.url))
const [bundle] = await build({
  root, configFile:false, envFile:false, publicDir:false, logLevel:'silent', mode:'production',
  define:{ 'process.env.NODE_ENV':'"production"' },
  build:{
    lib:{ entry: resolve(root, 'scripts/pen-album/App.jsx'), formats:['iife'], name:'InkAlbum' },
    write:false, emptyOutDir:false, minify:'esbuild', sourcemap:false, cssCodeSplit:false,
  },
})
const js = bundle.output.find(chunk => chunk.type==='chunk')?.code
const css = bundle.output.find(file=>file.fileName.endsWith('.css'))?.source
if (!js || !css || bundle.output.length!==2) throw new Error('画册应当只包含内联的脚本与样式')
const font = await readFile(resolve(root,'src/fonts/FormaSketch.woff2'),'base64')
const notices = await Promise.all(['src/fonts/OFL.txt','node_modules/react/LICENSE',
  'node_modules/react-dom/LICENSE','node_modules/lucide-react/LICENSE','node_modules/scheduler/LICENSE']
  .map(path=>readFile(resolve(root,path),'utf8')))
const html = `<!doctype html>
<html lang="zh-Hans">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data:; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>织语 · 手绘本</title>
<link rel="icon" href="data:,">
<style>
@font-face { font-family: 'Forma Sketch'; src: url('data:font/woff2;base64,${font}') format('woff2'); font-display: swap }
${css}
</style>
</head>
<body>
<div id="album"></div>
<noscript>需要启用 JavaScript 才能翻阅手绘本。</noscript>
<script>${js.replace(/<\/script/gi,'<\\/script')}</script>
<template id="licenses"><pre>${notices.join('\n').replaceAll('&','&amp;').replaceAll('<','&lt;')}</pre></template>
</body>
</html>\n`
await writeFile(resolve(name),html,{flag:'wx'})
