// A portable copy is private to the presenter. Keep this path separate from
// public posters, transcripts, document ingestion and all network adapters.
import { canvasData, incompleteArchive, saveSession, saveVersion, startArchive } from './sessions.js'
import { rebindFieldBookmark } from './fieldBookmark.js'
import { reopenMaterials } from './presentationScope.js'

const utf8 = new TextEncoder()
const prefix = utf8.encode('ZYCV1\r\n')
const overhead = prefix.length + 16 + 12 + 16
const sizeLimit = 96 * 1024 * 1024
const fail = (message) => Object.assign(new Error(message), { name: 'ArchiveError' })

function checkPassphrase(secret) {
  if (typeof secret !== 'string' || !secret.trim() || secret.length > 1024)
    throw fail('请输入备份口令。')
  if (!globalThis.crypto?.subtle)
    throw fail('本环境不能处理加密备份，请在桌面版或安全连接中操作。')
}

async function derive(secret, salt, usage) {
  const bytes = utf8.encode(secret)
  try {
    const seed = await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveKey'])
    return await crypto.subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 },
      seed,
      { name: 'AES-GCM', length: 256 },
      false,
      [usage],
    )
  } finally {
    bytes.fill(0)
  }
}

function passiveCopy(entry) {
  const data = canvasData(entry)
  if (incompleteArchive(entry, data))
    throw fail('原档含本版无法完整读取的数据。请保留原件，用原版备份，或先在本版存档为兼容副本。')
  const opened = reopenMaterials(data.desk, data)
  if (opened.hints !== undefined) {
    data.desk = opened.desk
    data.hints = opened.hints
    data.manualHints = opened.manualHints
  }
  // Keep already rendered artwork. Generating new drawings needs a new grant.
  data.autoArt = false
  return data
}

export async function canvasBackup(entry, secret) {
  checkPassphrase(secret)
  const plain = utf8.encode(JSON.stringify(passiveCopy(entry)))
  try {
    if (plain.length > sizeLimit) throw fail('画布超过 96 MB。请先保留本机存档，或在副本中减少图片。')
    const salt = crypto.getRandomValues(new Uint8Array(16))
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const key = await derive(secret, salt, 'encrypt')
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: prefix }, key, plain)
    return new Blob([prefix, salt, iv, data], { type: 'application/octet-stream' })
  } finally {
    plain.fill(0)
  }
}

async function openFile(file, secret) {
  checkPassphrase(secret)
  const wrong = () => fail('无法打开这份备份。请核对文件和口令，现有画布未更改。')
  if (!(file instanceof Blob) || file.size <= overhead || file.size > sizeLimit + overhead) throw wrong()
  const data = new Uint8Array(await file.arrayBuffer())
  const offset = prefix.length
  if (!prefix.every((v, i) => data[i] === v)) throw wrong()
  const salt = data.subarray(offset, offset + 16)
  const iv = data.subarray(offset + 16, offset + 28)
  const key = await derive(secret, salt, 'decrypt')
  let plain
  try {
    plain = new Uint8Array(await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: prefix }, key, data.subarray(offset + 28),
    ))
    const entry = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plain))
    const copy = passiveCopy(entry)
    delete copy.updated
    return copy
  } catch {
    throw wrong()
  } finally {
    plain?.fill(0)
  }
}

function independentCopy(source) {
  return rebindFieldBookmark({ ...source, id: crypto.randomUUID(), restoredFrom: '本机加密备份' }, source)
}

export async function readCanvasBackup(file, secret) {
  return independentCopy(await openFile(file, secret))
}

// Copy the exact exported bytes. The source id is used only by the local
// write transaction to check for later withdrawals and paid attempts.
export async function saveEditingCopy(file, secret, editingTitle) {
  const backupSource = await openFile(file, secret)
  const copy = independentCopy(backupSource)
  copy.restoredFrom = '旧版编辑副本'
  // Both programs understand named versions. Their snapshots are immutable
  // even when the older program rewrites and truncates the working row.
  const saved = await saveVersion(copy, '旧版编辑前', { ...startArchive(copy), backupSource, editingTitle })
  return saved.canvas
}

export async function importCanvasBackup(file, secret) {
  const backupSource = await openFile(file, secret)
  const copy = independentCopy(backupSource)
  const saved = await saveSession(copy, { ...startArchive(copy), backupSource })
  return saved.id
}
