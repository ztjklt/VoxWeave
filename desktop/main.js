import { app, BrowserWindow, Menu, dialog, session, shell, systemPreferences, screen } from 'electron'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import observeDisplay from './display.cjs'
import { menus } from './menu.js'
import { configureDesktop, trialTitle } from './edition.js'

const isMac = process.platform === 'darwin'
const root = app.getAppPath()
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const edition = configureDesktop(app, manifest)
const buildCode = /^[a-f0-9]{10}$/u.test(manifest.zhiyuBuild) ? manifest.zhiyuBuild : ''
let service, studio, audience
const external = new Set([
  'help.aliyun.com',
  'platform.deepseek.com',
  'aistudio.google.com',
  'platform.openai.com',
  'commons.wikimedia.org',
])
function showStudio() {
  if (!studio || studio.isDestroyed()) return createStudio()
  if (studio.isMinimized()) studio.restore()
  studio.show()
  studio.focus()
}
function protect(contents, initialProjection) {
  if (edition.trial) {
    const window = BrowserWindow.fromWebContents(contents)
    window.on('page-title-updated', (event, title) => {
      event.preventDefault()
      window.setTitle(trialTitle(title))
    })
  }
  contents.on('will-navigate', (event, url) => {
    if (initialProjection && (event.url || url) === initialProjection) {
      initialProjection = null
      return
    }
    event.preventDefault()
  })
  contents.on('will-attach-webview', (event) => event.preventDefault())
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
}
function createStudio() {
  const area = screen.getPrimaryDisplay().workAreaSize
  studio = new BrowserWindow({
    title: edition.name,
    show: false,
    width: Math.min(area.width, 1440),
    height: Math.min(area.height, 906),
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#f7f1e7',
    titleBarStyle: isMac ? 'hidden' : 'default',
    ...(isMac ? { trafficLightPosition: { x: 18, y: 24 } } : {}),
    webPreferences: {
      preload: join(root, 'desktop/preload.cjs'),
      additionalArguments: [
        '--zhiyu-build=' + [edition.trial ? 'trial' : 'desktop', app.getVersion(), buildCode].join('/'),
      ],
      sandbox: true,
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false,
    },
  })
  studio.once('ready-to-show', () => studio.show())
  studio.on('closed', () => {
    studio = null
    if (audience && !audience.isDestroyed()) audience.destroy()
  })
  const contents = studio.webContents
  protect(contents)
  observeDisplay(studio, screen, service.url)
  contents.on('will-prevent-unload', (event) => {
    if (
      dialog.showMessageBoxSync(studio, {
        type: 'warning',
        buttons: ['继续编辑', '关闭画布'],
        defaultId: 0,
        cancelId: 0,
        message: '收音或编辑尚未完成',
        detail: '现在关闭会丢失尚未保存的内容。',
      }) === 1
    )
      event.preventDefault()
  })
  contents.setWindowOpenHandler(({ url }) => {
    const next = new URL(url)
    if (
      next.protocol === 'https:' &&
      external.has(next.hostname) &&
      !next.port &&
      !next.username &&
      !next.password
    ) {
      shell.openExternal(next.href).catch(() => {})
    }
    if (!url.startsWith(service.url + '#project-') || !/^#project-[a-z0-9]+$/.test(next.hash))
      return { action: 'deny' }
    const current = screen.getDisplayMatching(studio.getBounds())
    const other = screen.getAllDisplays().find((d) => d.id !== current.id)
    const bounds = other
      ? other.workArea
      : { width: Math.min(1280, area.width), height: Math.min(760, area.height) }
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        ...bounds,
        title: edition.name + ' · 投影',
        backgroundColor: '#f7f1e7',
        titleBarStyle: 'default',
        webPreferences: {
          preload: join(root, 'desktop/display-preload.cjs'),
          contextIsolation: true,
          sandbox: true,
          nodeIntegration: false,
          backgroundThrottling: false,
        },
      },
    }
  })
  contents.on('did-create-window', (child, details) => {
    audience = child
    protect(child.webContents, details.url)
    observeDisplay(child, screen, details.url)
    child.on('closed', () => {
      if (audience === child) audience = null
    })
  })
  studio.loadURL(service.url)
}
function installSession() {
  const ses = session.defaultSession
  const origin = new URL(service.url).origin
  ses.webRequest.onBeforeSendHeaders((details, next) => {
    if ((details.url === service.url + 'api/forma/stage-keys' ||
          details.url === service.url + 'api/forma/credentials') &&
        (!studio || studio.isDestroyed() || details.webContentsId !== studio.webContents.id))
      return next({ cancel: true })
    if (details.url.startsWith(service.url) || details.url.startsWith(service.url.replace('http:', 'ws:'))) {
      details.requestHeaders['X-Zhiyu-Session'] = service.token
    }
    next({ requestHeaders: details.requestHeaders })
  })
  const trusted = (web, permission) =>
    web && web === studio?.webContents && web.getURL().startsWith(service.url) && permission === 'media'
  // Both app windows may present their own canvas. Keep the microphone
  // permission separate and restricted to the presenter.
  const canPresent = (web) =>
    !!web &&
    (web === studio?.webContents || web === audience?.webContents) &&
    web.getURL().startsWith(service.url)
  ses.setPermissionCheckHandler(
    (web, permission, from, details) =>
      from === origin &&
      (permission === 'fullscreen'
        ? canPresent(web)
        : !!(trusted(web, permission) && details.mediaType === 'audio')),
  )
  ses.setPermissionRequestHandler((web, permission, reply, details) => {
    if (permission === 'fullscreen') return reply(!!details.isMainFrame && canPresent(web))
    if (!trusted(web, permission) || !details.isMainFrame || details.mediaTypes?.join() !== 'audio')
      return reply(false)
    // macOS needs an explicit TCC prompt; Windows grants media via the normal
    // Electron permission flow, so accept here and let the OS handle consent.
    if (isMac) systemPreferences.askForMediaAccess('microphone').then(reply, () => reply(false))
    else reply(true)
  })
}
async function start() {
  if (isMac || !process.env.ZHIYU_SPEECH_HOME) process.env.ZHIYU_SPEECH_HOME = edition.speechHome
  const { serveDesktop } = await import('./service.js')
  service = await serveDesktop(join(root, 'site'), { ...edition.options, prepareKeys: isMac && app.isPackaged })
  installSession()
  Menu.setApplicationMenu(
    Menu.buildFromTemplate(
      menus((id) => {
        if (studio && !studio.isDestroyed()) studio.webContents.send('studio-command', id)
      }, edition.name),
    ),
  )
  app.setAboutPanelOptions({
    applicationName: edition.name + ' · VoxWeave',
    applicationVersion: app.getVersion(),
    ...(buildCode && { version: buildCode }),
    copyright: '声音织成画布。',
  })
  createStudio()
  app.on('activate', showStudio)
  app.on('second-instance', showStudio)
}
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app
    .whenReady()
    .then(start)
    .catch((error) => {
      dialog.showErrorBox(
        edition.name + '无法启动',
        error.code === 'EADDRINUSE'
          ? '本机端口 ' + edition.port + ' 已被占用，请关闭占用该端口的程序后重试。'
          : '应用组件无法载入，请重新安装。',
      )
      console.error('Startup failed', error.code || error.name)
      app.quit()
    })
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', () => service?.close())
}
