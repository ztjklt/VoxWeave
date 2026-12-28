import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

// Only a flag in the packaged manifest selects the separate trial. A build
// directory name or an environment variable on the user's Mac cannot opt in.
export function desktopEdition(trial) {
  return trial === true
    ? { name: '织语试用版', id: 'studio.zhiyu.canvas.trial', port: 48377, trial: true }
    : { name: '织语', id: 'studio.zhiyu.canvas', port: 48376, trial: false }
}

export function trialTitle(title) {
  const name = desktopEdition(true).name
  if (!title || title === '织语') return name
  if (title.startsWith(name + ' · ')) return title
  if (title.startsWith('织语 · ')) return name + title.slice(2)
  if (title.endsWith(' · 织语')) return title.slice(0, -2) + name
  return title === name || title.endsWith(' · ' + name) ? title : title + ' · ' + name
}

// Chromium's single-instance lock is scoped to userData. Set both paths
// before the lock and before the first defaultSession reference.
export function configureDesktop(app, manifest) {
  const edition = desktopEdition(app.isPackaged && manifest.zhiyuTrial)
  app.setName(edition.name)
  const options = { port: edition.port }
  if (edition.trial) {
    const folder = join(app.getPath('appData'), edition.name)
    mkdirSync(folder, { recursive: true, mode: 0o700 })
    app.setPath('userData', folder)
    app.setPath('sessionData', folder)
    options.trialDir = folder
  }
  // Reuse only the local interpreter and speech model files. A relocated
  // Python virtual environment can point back to a missing interpreter.
  const speechHome = join(
    edition.trial ? join(app.getPath('appData'), '织语') : app.getPath('userData'),
    'Speech',
  )
  return { ...edition, options, speechHome }
}
