import { pausedBudget, versionBudget } from './liveBudget.js'
import { archiveChanged, protectArchive } from './archiveSignal.js'
import { archiveLocks } from './archiveFence.js'
import { changedVeto, disputedPosters, speakerReview, versionRestricted } from './archiveSafety.js'
import { safeReel } from './reel.js'
import { topicRules } from './emphasis.js'
import { safeHistory, sceneModes } from './playbook.js'
import { pollFrame } from './polls.js'
import { readSnapshot } from './engine/storage.js'
import { readFieldBookmark, rebindFieldBookmark } from './fieldBookmark.js'
import { maxCards, retainedPosterHolds, safePresentation } from './presentation.js'
// Upgrade in place. A version's small, searchable metadata lives separately
// so listing versions never has to deserialize all the embedded artwork.
let db
function open() {
  if (db) return db
  const ready = new Promise((resolve, reject) => {
    const r = indexedDB.open('forma-interviews', 2)
    r.onupgradeneeded = (e) => {
      if (e.oldVersion < 1) r.result.createObjectStore('sessions', { keyPath: 'id' })
      if (e.oldVersion < 2) {
        const index = r.result.createObjectStore('versions', { keyPath: 'id' })
        index.createIndex('canvas', 'canvas')
        r.result.createObjectStore('snapshots')
      }
    }
    r.onblocked = () => reject(archiveError('请关闭其他旧版织语窗口，再点重试。'))
    r.onsuccess = () => {
      const data = r.result
      if (db !== ready) return data.close()
      data.onversionchange = () => {
        data.close()
        if (db === ready) db = null
      }
      data.onclose = () => {
        if (db === ready) db = null
      }
      resolve(data)
    }
    r.onerror = () => reject(r.error)
  })
  db = ready
  ready.catch(() => {
    if (db === ready) db = null
  })
  return ready
}
const allStores = ['sessions', 'versions', 'snapshots']
// Finish only at transaction commit. A failed version write must roll
// back both the index entry and any change to the working canvas.
async function transaction(mode, names, fn) {
  const data = await open()
  return new Promise((resolve, reject) => {
    const tx = data.transaction(names, mode)
    let result, failure
    tx.oncomplete = () => resolve(result)
    tx.onabort = () => reject(failure || tx.error || Error('保存已中断'))
    const run = (action) => {
      try {
        action()
      } catch (e) {
        failure = e
        tx.abort()
      }
    }
    const read = (request, callback) => {
      request.onsuccess = () => run(() => callback(request.result))
    }
    const stores = Object.fromEntries(names.map((name) => [name, tx.objectStore(name)]))
    run(() =>
      fn(stores, read, (value) => {
        result = value
      }),
    )
  })
}
const archiveError = (message) => Object.assign(Error(message), { name: 'ArchiveError' })
// This marker belongs to a stored working row, not the database version,
// engine snapshot or portable backup. Unmarked rows predate the marker.
const workingFormat = 1
const unsupportedWork = row => row != null && Object.hasOwn(row, 'workingFormat') &&
  row.workingFormat !== workingFormat
function requireKnownWork(row) {
  if (unsupportedWork(row))
    throw archiveError('工作档格式与本版不兼容。请在画布库点「本机核对」，用保存它的版本继续编辑。')
}
function checkCopyTitle(name, source) {
  if (name.normalize('NFKC').trim() === source.title.normalize('NFKC').trim())
    throw archiveError('请给旧版编辑副本取一个与原画布不同的名称。')
}
export function archiveMessage(error) {
  if (error?.name === 'ArchiveError') return error.message
  if (error?.name === 'QuotaExceededError') return '本机存储空间不足。请先释放空间，再重试。'
  return '无法访问本机存储。请检查可用空间和存储权限后重试。'
}
// Private speaker material lives with a local canvas, outside of the live
// transcript. Never serialize pairing links, pending slides or connections.
export function deskData(value) {
  const presentation = safePresentation(value?.presentation)
  const rules = topicRules(value?.topicRules)
  const history = safeHistory(value?.history)
  const reel = safeReel(value?.reel, history)
  const poll = value?.poll
  const stars = Array.isArray(value?.stars) ? [...new Set(value.stars.filter(Number.isInteger))] : []
  return {
    ...(presentation && { presentation }),
    ...(presentation && value.presentationOff === true && { presentationOff: true }),
    ...(Object.hasOwn(sceneModes, value?.sceneMode) ? { sceneMode: value.sceneMode } : {}),
    ...(value?.hideNames === true ? { hideNames: true } : {}),
    ...(rules.length ? { topicRules: rules } : {}),
    ...(stars.length ? { stars } : {}),
    ...(reel ? { reel } : {}),
    ...(history.length ? { history } : {}),
    ...(poll?.kind === 'poll' && Array.isArray(poll.options)
      ? { poll: { kind: 'poll', id: poll.id, source: '现场投票', ...pollFrame(poll), shown: !!poll.shown } }
      : {}),
    notes: typeof value?.notes === 'string' ? value.notes : '',
    ideas: Array.isArray(value?.ideas)
      ? value.ideas
          .filter((idea) => typeof idea?.id === 'string' && typeof idea.text === 'string')
          .map(({ id, text, shown, curated, group }) => ({
            ...(typeof group === 'string' && group.trim()
              ? { group: Array.from(group.trim()).slice(0, 8).join('') }
              : {}),
            id,
            text,
            shown: !!shown,
            ...(curated ? { curated: true } : {}),
          }))
      : [],
  }
}
const fields = [
  'id',
  'updated',
  'title',
  'subtitle',
  'hints',
  'manualHints',
  'spokenEdits',
  'theme',
  'speech',
  'writer',
  'review',
  'sceneMode',
  'outline',
  'overview',
  'rejectedGroups',
  'semanticEvents',
  'acceptedEvents',
  'dismissedEvents',
  'artHistory',
  'records',
  'reviews',
  'summaryReview',
  'archiveRef',
  'restoredFrom',
  'interruptedDrafts',
  'elapsed',
  'speakerHighWater',
  'draft',
  'edit',
  'corrected',
  'needsReview',
  'pendingBatches',
  'sources',
  'aiReport',
  'positions',
  'page',
  'motionSession',
  'autoArt',
  // Store existing pictures and consumed attempts. The live permission to
  // send new subjects (artLimit and artGrant) never survives closing a canvas.
  'artJobs',
  'photoJobs',
  'photos',
  'cover',
  'coverSource',
  'library',
  'citations',
  'reactions',
  'emphasis',
  'previewRoute',
]
const validString = (s) => typeof s === 'string'
export function canvasData(entry) {
  if (
    !entry ||
    !validString(entry.id) ||
    !entry.id ||
    !validString(entry.title) ||
    !Array.isArray(entry.outline) ||
    !entry.outline.every(
      (row) => validString(row?.label) && Array.isArray(row.points) && row.points.every(validString),
    ) ||
    !Array.isArray(entry.records) ||
    !entry.records.every((row) => validString(row?.text)) ||
    (entry.pendingBatches != null &&
      (!Array.isArray(entry.pendingBatches) ||
        !entry.pendingBatches.every(
          (batch) =>
            Array.isArray(batch) &&
            batch.every((i) => Number.isInteger(i) && i >= 0 && i < entry.records.length),
        )))
  )
    throw archiveError('这份画布的内容不完整，无法打开。可以尝试其他版本。')
  // A stored canvas is inert. Never restore "recordNow", file handles,
  // device credentials or a request to auto-open a live presenter window.
  const data = Object.fromEntries(
    fields.filter((key) => Object.hasOwn(entry, key)).map((key) => [key, entry[key]]),
  )
  data.saving = true
  data.desk = deskData(entry.desk)
  // If validation discarded the source, its combined hint string cannot
  // become a legacy manual list. Keep only separately recorded choices.
  if (!data.desk.presentation && (entry.desk?.presentation != null || entry.desk?.presentationOff === true)) {
    data.manualHints = validString(data.manualHints) ? data.manualHints : ''
    data.hints = data.manualHints
  }
  if (data.writer === 'deepseek' && entry.writingBudget !== undefined)
    data.writingBudget = pausedBudget(entry.writingBudget)
  data.page = Number.isInteger(entry.page)
    ? Math.max(0, Math.min(entry.page, Math.ceil(data.outline.length / 4) - 1))
    : 0
  if (!validString(data.speech)) data.speech = 'local'
  if (!validString(data.writer)) data.writer = 'local'
  if (data.semanticEvents)
    data.semanticEvents = Array.isArray(data.semanticEvents)
      ? data.semanticEvents.filter((e) => validString(e?.evidence) && Array.isArray(e.labels)).slice(-300)
      : []
  for (const key of ['acceptedEvents', 'dismissedEvents']) {
    if (data[key]) data[key] = Array.isArray(data[key]) ? data[key].filter(validString).slice(-300) : []
  }
  if (data.artHistory)
    data.artHistory = Array.isArray(data.artHistory)
      ? data.artHistory.filter((e) => validString(e?.id) && validString(e.topic)).slice(-256)
      : []
  // A held request never survives a reload, but a paid attempt still counts.
  if (data.photoJobs) {
    data.photoJobs = Array.isArray(data.photoJobs) ? data.photoJobs.filter(j=>
      validString(j?.key) && validString(j.slot) &&
      (!j.src || (validString(j.src) && /^data:image\/(?:png|jpeg);base64,/.test(j.src) &&
        /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/u.test(j.source) &&
        /^(?:CC0(?: 1\.0)?|Public domain)$/iu.test(j.license)))
    ).map(j=>j.candidate
      ? { key:j.key, slot:j.slot, theme:j.theme, pending:false }
      : {...j,pending:false}) : []
  }
  if (data.artJobs) {
    data.artJobs = Array.isArray(data.artJobs)
      ? data.artJobs.filter(
          (job) =>
            validString(job?.key) &&
            validString(job.theme) &&
            (!job.src || (validString(job.src) && /^data:image\/(?:webp|png|jpeg);base64,/.test(job.src))),
        ).map(j=>j.slot?{...j,pending:false}:j)
      : []
  }
  if (
    data.library &&
    (!Array.isArray(data.library) ||
      !data.library.every((asset) => asset && Array.isArray(asset.tags) && asset.tags.every(validString)))
  )
    throw archiveError('这份画布的素材库不完整，可以尝试其他版本。')
  if (entry.engineV2 != null) {
    const snapshot = readSnapshot(data, entry.engineV2)
    if (snapshot) data.engineV2 = snapshot
    else data.needsReview = true
  }
  // A local conflict holds only older requests for a specific page.
  // The source boundary cannot be transferred to a different recording.
  if (entry.posterHolds !== undefined) {
    const holds = entry.posterHolds
    if (!Array.isArray(holds) || holds.length > maxCards || !data.engineV2 ||
        holds.some(h => !Array.isArray(h) || h.length !== 2 || !validString(h[0]) ||
          !Number.isSafeInteger(h[1]) || h[1] <= 0 || h[1] > data.engineV2.serial) ||
        new Set(holds.map(h => h[0])).size !== holds.length) {
      data.needsReview = true
    } else {
      const retained = holds.filter(([id]) =>
        data.desk.presentation?.cards.some(c => c.id === id && c.visibility === 'auto'))
      if (retained.length) data.posterHolds = retained
    }
  }
  const bookmark = readFieldBookmark(data, entry.fieldBookmark)
  if (bookmark) data.fieldBookmark = bookmark
  // This only requires filtering on restore. It cannot enable a new engine,
  // publish anything, or grant permission to call an external service.
  if (entry.guardSources === true || entry.engineV2 != null) data.guardSources = true
  return data
}

export function archiveName(value, limit = 42) {
  const name = validString(value) && value.trim()
  if (!name || /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(name) || Array.from(name).length > limit)
    throw archiveError('请输入 1 至 ' + limit + ' 个字，不能包含换行或控制字符。')
  return name
}

function summary({ id, title, updated, outline, records, desk, restoredFrom }) {
  return {
    id,
    title: validString(title) ? title : '未命名画布',
    restoredFrom: validString(restoredFrom) ? restoredFrom : '',
    updated: Number(updated) || 0,
    topics: Array.isArray(outline) ? outline.length : 0,
    lines: Array.isArray(records) ? records.length : 0,
    screens: Array.isArray(desk?.history) ? desk.history.length : 0,
    ...(desk?.presentation && !desk.presentationOff && { prepared: true }),
    labels: Array.isArray(outline) ? outline.map((row) => row?.label).filter(validString) : [],
  }
}
const latestFirst = (a, b) => b.updated - a.updated
// This cursor is local to a read of the speaker's database. A copy, backup,
// public frame or untrusted file cannot supply an optimistic-write token.
// A legacy writer drops the token, even if it saves in the same millisecond.
const head = Symbol('local archive head')
const token = (row) => row?.[head]?.token ?? (validString(row?.archiveRevision) ? row.archiveRevision : null)
const materialRevision = row => row?.[head]?.materials ??
  (validString(row?.archiveMaterialRevision) ? row.archiveMaterialRevision : token(row))
// The very first write can race two legacy saves with equal timestamps.
// Compare just that pre-token read, without serializing embedded images or
// retaining the speaker's raw document in library summaries and exports.
const legacyReads = new WeakMap()
function sameStoredValue(a, b, depth = 0) {
  if (Object.is(a, b)) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || depth > 100 ||
      Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length &&
    keys.every(key => Object.hasOwn(b, key) && sameStoredValue(a[key], b[key], depth + 1))
}
function legacyChanged(row, expected) {
  const initial = legacyReads.get(expected?.[head])
  return !!initial && !sameStoredValue(initial, row)
}
// Only the camera and timestamp can differ. An opening can initialize
// previously absent blank hints, but even a single real hint is an edit.
function cameraOnly(before, current, incoming) {
  if (!before.engineV2 || !incoming.engineV2 || before.records.length >= incoming.records.length ||
      !incoming.records.slice(before.records.length).every(r => r.recorded && !r.imported && !r.replayed) ||
      !sameStoredValue(before.records, incoming.records.slice(0, before.records.length)) ||
      !sameStoredValue(before.desk.presentation, incoming.desk.presentation)) return false
  if (!current.fieldBookmark || sameStoredValue(before.fieldBookmark,current.fieldBookmark)) return false
  const content = ({fieldBookmark, updated, hints = '', manualHints = '', ...data}) =>
    ({ ...data, hints, manualHints })
  return sameStoredValue(content(canvasData(before)), content(current))
}
export function incompleteArchive(row, data) {
  if (row?.[head]?.incomplete) return true
  return !!data && !!(
    (row.engineV2 != null && !data.engineV2) ||
    (row.engineV2?.collections && !data.engineV2?.collections) ||
    (row.fieldBookmark != null && !data.fieldBookmark) ||
    (row.writingBudget != null && (!data.writingBudget || (data.writingBudget.invalid && !row.writingBudget.invalid))) ||
    (row.desk?.presentation != null && !data.desk.presentation) ||
    ['photoJobs', 'artJobs'].some(key => row[key] != null &&
      (!Array.isArray(row[key]) || data[key]?.length !== row[key].length))
  )
}
function readWorkingCopy(row) {
  const data = canvasData(row)
  data[head] = { token: token(row), materials: materialRevision(row),
    incomplete: unsupportedWork(row) || incompleteArchive(row, data) }
  if (!token(row)) legacyReads.set(data[head], row)
  return data
}
function checkCanvas(row, expected) {
  if (expected && (!row || row.id !== expected.id || (Number(row.updated) || 0) !== expected.updated ||
      token(row) !== token(expected) || legacyChanged(row, expected)))
    throw archiveError('画布已变更。请刷新画布库后再确认。')
}

// Each open window owns its own committed revision. Keep the live session id
// stable for the mic, pending requests and their quotas even when the local
// working copy has to fork. A failed transaction must not advance the cursor.
export function startArchive(entry, existing = false, desk = entry.desk) {
  return {
    source: entry.id,
    opening: existing ? entry : null,
    observed: existing ? { ...entry, desk: desk || {} } : null,
    bookmark: existing ? entry.fieldBookmark : undefined,
    id: entry.id,
    updated: existing ? Number(entry.updated) || 0 : null,
    token: existing ? token(entry) : null,
    materials: existing ? entry?.[head]?.materials : null,
    preserve: existing && incompleteArchive(entry),
    tail: Promise.resolve(),
  }
}

function displayRestricted(before, current) {
  return versionRestricted(before, current, { live: true }) || before.title !== current.title ||
    !!(before.subtitle && before.subtitle !== current.subtitle)
}

function needsCover(previous, data) {
  if (!previous || !archiveLocks(globalThis.window)) return false
  try {
    // Our own rows have already passed canvasData. Avoid decoding the
    // engine snapshot again on every note, gesture and transcript append.
    const before = previous.workingFormat === workingFormat ? previous : readWorkingCopy(previous)
    return displayRestricted(before, data)
  } catch {
    return true
  }
}

// A null result means that the transaction finished without changing any
// store. Repeat all head and conflict checks under exclusive access and
// advance the local cursor before readers can re-acquire their shares.
async function writeWorkingRow(id, attempt, finish, related) {
  const result = await attempt(false)
  if (result !== null) return finish(result)
  const commit = async () => finish(await attempt(true))
  if (!related || related === id) return protectArchive(id, commit)
  // Nested acquisitions use a single order. Neither underlying row has
  // been written yet. Re-read both rows under both exclusive reservations.
  const [first, second] = [id, related].sort()
  return protectArchive(first, () => protectArchive(second, commit))
}

// A notification is not a verdict. Only this origin's own stored
// working row can withdraw an active publication. Never merge its content.
export async function archiveAccess(cursor) {
  const before = cursor.observed
  if (!before) return ''
  return transaction('readonly', ['sessions'], ({ sessions }, read, done) => {
    read(sessions.get(cursor.id), row => {
      if (!row) return done('deleted')
      try {
        const current = readWorkingCopy(row)
        if (incompleteArchive(current)) return done('incomplete')
        if (displayRestricted(before, current)) return done('restricted')
        done('')
      } catch {
        done('incomplete')
      }
    })
  })
}

function retireArchive(cursor, reason) {
  if (!cursor?.observed || cursor.archiveIssue) return
  cursor.archiveIssue = reason
  queueMicrotask(() => cursor.recheckArchive?.())
}

function persist(entry, cursor, named, label) {
  const write = async () => {
    if (cursor && entry.id !== cursor.source) throw archiveError('画布已切换，请重新存档。')
    requireKnownWork(entry)
    const name = named ? archiveName(label) : null
    const editingTitle = named && cursor?.backupSource && cursor.editingTitle !== undefined
      ? archiveName(cursor.editingTitle, 11) : null
    if (editingTitle) checkCopyTitle(editingTitle, cursor.backupSource)
    const data = canvasData(entry)
    if (cursor?.observed?.posterHolds || data.posterHolds) {
      // An edit may have retired another reference since the last write.
      // Keep both cutoffs, subject to the same source and grant checks.
      const holds = new Map(cursor?.observed?.posterHolds)
      for (const [id, end] of data.posterHolds || []) holds.set(id, Math.max(holds.get(id) || 0, end))
      const remaining = retainedPosterHolds([...holds],
        cursor?.observed?.desk.presentation || data.desk.presentation, data.desk.presentation)
      if (remaining) data.posterHolds = remaining
      else delete data.posterHolds
    }
    const target = cursor?.id ?? data.id
    const prefix = cursor?.forkPrefix && changedVeto(cursor.observed, data, entry) ? cursor.forkPrefix : undefined
    const attempt = covered => transaction('readwrite', named ? allStores : ['sessions'], (stores, read, done) => {
      const { sessions, versions, snapshots } = stores
      // Recheck the local source of a restored file in this same transaction.
      // Do not substitute later content for the exact bytes the speaker chose.
      if (cursor?.backupSource) {
        read(sessions.get(cursor.backupSource.id), source => {
          if (source) {
            const current = readWorkingCopy(source)
            if (incompleteArchive(current) || versionRestricted(cursor.backupSource, current))
              throw archiveError('备份与本机的更正、配图或公开范围不一致。请保留原文件，点「本机核对」查看。')
            // Another window may have renamed the original during encryption.
            if (editingTitle) checkCopyTitle(editingTitle, current)
            keepAttempts(data, current)
          }
          writeRow()
        })
      } else writeRow()
      function writeRow() {
        read(sessions.get(target), previous => {
          if (prefix) read(sessions.get(cursor.source), original => writeAfter(previous,original))
          else writeAfter(previous)
        })
      }
      function writeAfter(previous, original) {
        const last = previous ? Number(previous.updated) || 0 : null
        const changed = !!cursor && (last !== cursor.updated || token(previous) !== cursor.token ||
          legacyChanged(previous, cursor.observed))
        if (changed && !previous) retireArchive(cursor, 'deleted')
        if (changed && !previous && !named)
          throw archiveError('原画布已被删除，自动保存已停止。可点「存档」另存副本。')
        // A stale window may still hold a retracted statement or a picture
        // just removed elsewhere. Its speaker can retain a named local draft,
        // but this must not become an ordinarily openable fork.
        const current = changed && previous && cursor.observed && readWorkingCopy(previous)
        let reviewOnly = current && (incompleteArchive(current) || displayRestricted(cursor.observed, current))
        if (reviewOnly) retireArchive(cursor, incompleteArchive(current) ? 'incomplete' : 'restricted')
        if (reviewOnly && !named)
          throw archiveError('另一窗口已更正内容或收紧公开范围。已停止自动保存。点「存档」可保留本机核对稿。')
        // Recheck inside the actual write transaction, even for callers
        // without a cursor. A local review draft never replaces this row.
        if (!reviewOnly) requireKnownWork(previous)
        // If this reader had to drop unsupported data, leave the original
        // untouched. Deliberately switching to the legacy engine also forks.
        const preserve = !!cursor && (cursor.preserve || (!!previous?.engineV2 && !data.engineV2))
        let separate = !reviewOnly && (changed || preserve)
        let protectedOriginal
        if ((prefix || (separate && current)) && !reviewOnly && !preserve && !editingTitle && !cursor.backupSource) {
          const source = prefix ? original : previous
          const grant = prefix?.materials ?? cursor.materials
          const sameGrant = grant && grant === materialRevision(source)
          let holds
          try {
            const latest = prefix ? readWorkingCopy(source) : current
            holds = (prefix && changed) || incompleteArchive(latest) ? null :
              disputedPosters(cursor.observed, data, latest, prefix, entry)
          } catch { holds = null }
          if (holds === null || (holds.length && (!sameGrant || !archiveLocks(globalThis.window)))) {
            // Do not use a stale branch to mute a new approval, even if the
            // user chose the same bytes and the same card id a second time.
            retireArchive(cursor, 'restricted')
            if (!named) throw archiveError('无法安全确认另一窗口的原图状态，已暂停展示。请回到画布库核对。')
            reviewOnly = true
            separate = false
          } else if (!prefix && sameGrant && cameraOnly(cursor.observed, current, data)) separate = false
          else if (holds.length) {
            const next = new Map(source.posterHolds)
            for (const [id, bound] of holds) next.set(id, Math.max(next.get(id) || 0, bound))
            protectedOriginal = { ...source, posterHolds: [...next] }
          }
        }
        // Only an in-place loss of rights needs a second transaction. Do
        // not stage any row or snapshot until the readers are covered.
        if (!covered && !editingTitle && !reviewOnly &&
            (protectedOriginal || (!separate && needsCover(previous, data))))
          return done(null)
        const id = separate ? crypto.randomUUID() : target
        const updated = Math.max(Date.now(), (last || 0) + 1)
        const fork = id !== entry.id
        const archiveRevision = crypto.randomUUID()
        const from = preserve ? '兼容副本' : separate ? '另一窗口的编辑' : previous?.restoredFrom
        const materials = data.desk.presentation && !separate && previous && token(previous) &&
          data.desk.presentationOff === previous.desk?.presentationOff &&
          sameStoredValue(data.desk.presentation, previous.desk?.presentation)
          ? materialRevision(previous) : archiveRevision
        const row = { ...data, id, updated, archiveRevision, workingFormat, ...(fork && { restoredFrom: from }),
          ...(data.desk.presentation && materials !== archiveRevision && { archiveMaterialRevision: materials }) }
        if (protectedOriginal) sessions.put({ ...protectedOriginal,
          updated: Math.max(updated, (Number(protectedOriginal.updated) || 0) + 1),
          archiveRevision: crypto.randomUUID(), archiveMaterialRevision: materialRevision(protectedOriginal) })
        if (fork) rebindFieldBookmark(row, data)
        // A legacy library may show only the common title. Name just the
        // new working row, keeping the exact pre-edit title in its snapshot.
        if (editingTitle && !reviewOnly) sessions.add({ ...row, title: editingTitle })
        else if (separate) sessions.add(row)
        else if (!reviewOnly) sessions.put(row)
        const info = named ? { ...summary(row), id: crypto.randomUUID(), canvas: id, name,
          ...(reviewOnly && { reviewOnly: true }) } : null
        if (info) {
          versions.add(info)
          // Older builds ignore reviewOnly. A private draft must not have the
          // shape (especially the root id) of a restorable canvas in any build.
          snapshots.add(reviewOnly ? { speakerDraft: row } : row, info.id)
        }
        done({ id, updated, info, fork, preserve, archiveRevision, materials,
          ...(protectedOriginal && { protectedId: protectedOriginal.id }) })
      }
    })
    function finish(result) {
      if (cursor && !result.info?.reviewOnly) {
        // Keep only the common recording boundary during this opening.
        // Never persist a link between workspaces or follow a new grant.
        if (result.fork && cursor.id === cursor.source && cursor.materials &&
            !result.preserve && !cursor.backupSource && cursor.observed?.engineV2 &&
            data.desk.presentation && sameStoredValue(cursor.observed.desk.presentation, data.desk.presentation))
          cursor.forkPrefix = { count: cursor.observed.records.length,
            serial: cursor.observed.engineV2.serial, materials: cursor.materials }
        else if (result.materials !== cursor.materials) delete cursor.forkPrefix
        cursor.observed = editingTitle ? { ...data, title: editingTitle } : data
        cursor.opening = null
        cursor.id = result.id
        cursor.updated = result.updated
        cursor.token = result.archiveRevision
        cursor.materials = result.materials
        cursor.preserve = false
        cursor.bookmark = data.fieldBookmark
      }
      if (result.protectedId) archiveChanged(result.protectedId, cursor)
      if (!result.info?.reviewOnly) archiveChanged(result.id, cursor)
      const { materials, protectedId, ...receipt } = result
      return named ? result.info : receipt
    }
    return writeWorkingRow(target, attempt, finish, prefix && cursor.source)
  }
  if (!cursor) return write()
  const request = cursor.tail.then(write)
  cursor.tail = request.catch(() => {})
  return request
}
export const saveSession = (entry, cursor) => persist(entry, cursor, false)
export const saveVersion = (entry, label, cursor) => persist(entry, cursor, true, label)

// Restrict large canvases to the duration of one cursor step. Only headings
// and counts, never notes or full transcripts, are needed by the drawer.
export const listLibrary = () =>
  transaction('readonly', ['sessions', 'versions'], ({ sessions, versions }, read, done) => {
    const rows = [],
      groups = new Map()
    read(versions.getAll(), (list) => {
      for (const item of list.sort(latestFirst)) {
        if (!groups.has(item.canvas)) groups.set(item.canvas, [])
        groups.get(item.canvas).push(item)
      }
    })
    read(sessions.openCursor(), (cursor) => {
      if (!cursor) return
      rows.push({ ...summary(cursor.value), archiveRevision: token(cursor.value),
        ...(unsupportedWork(cursor.value) && { workReadOnly: true }) })
      cursor.continue()
    })
    done({ rows, groups })
  }).then(({ rows, groups }) =>
    rows.sort(latestFirst).map((row) => ({ ...row, versions: groups.get(row.id) || [] })),
  )

export const listSessions = () =>
  transaction('readonly', ['sessions'], ({ sessions }, read, done) => {
    read(sessions.getAll(), (list) => done(list.sort(latestFirst).map(readWorkingCopy)))
  })
export const loadSession = (id, expected) =>
  transaction('readonly', ['sessions'], ({ sessions }, read, done) => {
    read(sessions.get(id), (item) => {
      checkCanvas(item, expected)
      requireKnownWork(item)
      done(readWorkingCopy(item))
    })
  })
// Explicit local review only. Never pass the partial row to the editor.
export const reviewWorkingCopy = (id, expected) =>
  transaction('readonly', ['sessions'], ({ sessions }, read, done) => {
    read(sessions.get(id), (item) => {
      checkCanvas(item, expected)
      if (!unsupportedWork(item)) throw archiveError('工作档已变更，请刷新画布库。')
      done(speakerReview(canvasData(item)))
    })
  })
export const listVersions = (canvas) =>
  transaction('readonly', ['versions'], ({ versions }, read, done) => {
    read(versions.index('canvas').getAll(canvas), (rows) => done(rows.sort(latestFirst)))
  })

function checkVersion(row, canvas, expected) {
  if (!row || row.canvas !== canvas) throw archiveError('这个版本已不存在，请刷新画布库。')
  if (expected && (row.id !== expected.id || row.name !== expected.name || row.updated !== expected.updated))
    throw archiveError('存档已变更。请刷新画布库后再确认。')
}

// Restoring a named version rolls the content back, not the number of
// attempts. Never copy later subjects, images, permissions or pending jobs.
function keepAttempts(copy, current) {
  if (copy.writer === 'deepseek') {
    const budget = versionBudget(copy.writingBudget, current.writingBudget)
    if (budget) copy.writingBudget = budget
  }
  for (const key of ['artJobs', 'photoJobs']) {
    const later = current[key]
    if (!Array.isArray(later) || later.length <= (copy[key]?.length || 0)) continue
    const jobs = [...(copy[key] || [])]
    while (jobs.length < later.length) {
      jobs.push({ key: 'spent-' + jobs.length, theme: '', slot: '', pending: false, countOnly: true })
    }
    copy[key] = jobs
  }
}

function readVersion({ versions, snapshots }, read, canvas, id, expected, found) {
  read(versions.get(id), (row) => {
    checkVersion(row, canvas, expected)
    read(snapshots.get(id), (snapshot) => {
      const source = row.reviewOnly ? snapshot?.speakerDraft : snapshot
      if (source?.id !== canvas) throw archiveError('这个版本的数据不完整，原画布未更改。')
      found(readWorkingCopy(source), row)
    })
  })
}

export const reviewVersion = (canvas, id, expected) =>
  transaction('readonly', ['versions', 'snapshots'], (stores, read, done) => {
    readVersion(stores, read, canvas, id, expected, data => done(speakerReview(data)))
  })

export const restoreVersion = (canvas, id, expected) =>
  transaction('readwrite', allStores, (stores, read, done) => {
    readVersion(stores, read, canvas, id, expected, (data, row) => {
      read(stores.sessions.get(canvas), (working) => {
        if (!working) throw archiveError('原画布已不存在，请刷新画布库。')
        if (row.reviewOnly) throw archiveError('这一版仅供本机核对，不能恢复上屏。')
        const current = readWorkingCopy(working)
        if (incompleteArchive(data) || incompleteArchive(current))
          throw archiveError('无法完整核对两版的数据。请保留原件，可点「本机核对」查看原文。')
        if (versionRestricted(data, current))
          throw archiveError('此存档与当前发言、配图或公开范围有冲突。请点「本机核对」查看旧内容，当前画布未改动。')
        // Work in a new canvas. Autosave can never overwrite the source.
        const copy = {
          ...data,
          id: crypto.randomUUID(),
          workingFormat,
          restoredFrom: row.name,
          updated: Date.now(),
          archiveRevision: crypto.randomUUID(),
        }
        delete copy[head]
        keepAttempts(copy, current)
        rebindFieldBookmark(copy, data)
        stores.sessions.add(copy)
        done(readWorkingCopy(copy))
      })
    })
  })
export const renameSession = (id, label, expected) => {
  const attempt = covered => transaction('readwrite', ['sessions'], ({ sessions }, read, done) => {
    read(sessions.get(id), (row) => {
      if (!row) throw archiveError('画布已不存在，请刷新画布库。')
      checkCanvas(row, expected)
      requireKnownWork(row)
      const title = archiveName(label, 11)
      if (!covered && title !== row.title && archiveLocks(globalThis.window)) return done(null)
      const { restoredFrom, ...item } = row
      sessions.put({
        ...item, title, archiveRevision: crypto.randomUUID(),
        updated: Math.max(Date.now(), (Number(item.updated) || 0) + 1),
      })
    })
  })
  return writeWorkingRow(id, attempt, () => archiveChanged(id))
}
export const renameVersion = (canvas, id, label, expected) =>
  transaction('readwrite', ['versions'], ({ versions }, read) => {
    read(versions.get(id), (row) => {
      checkVersion(row, canvas, expected)
      versions.put({ ...row, name: archiveName(label) })
    })
  })
export const removeVersion = (canvas, id, expected) =>
  transaction('readwrite', ['versions', 'snapshots'], ({ versions, snapshots }, read) => {
    read(versions.get(id), (row) => {
      checkVersion(row, canvas, expected)
      versions.delete(id)
      snapshots.delete(id)
    })
  })

export const removeSession = (id, expected) =>
  protectArchive(id, () => transaction('readwrite', allStores, ({ sessions, versions, snapshots }, read) => {
    read(sessions.get(id), (row) => {
      checkCanvas(row, expected)
      read(versions.index('canvas').getAll(id), (entries) => {
        if (expected) {
          if (entries.length !== expected.versions.length)
            throw archiveError('存档已变更。请刷新画布库后再确认删除。')
          const byId = new Map(entries.map(version => [version.id, version]))
          for (const version of expected.versions) checkVersion(byId.get(version.id), id, version)
        }
        for (const version of entries) {
          versions.delete(version.id)
          snapshots.delete(version.id)
        }
        sessions.delete(id)
      })
    })
  }).then(() => archiveChanged(id)))

export const fileName = (name) => name.replace(/[\\/:*?"<>|]/g, '-')
export function downloadFile(name, blob) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName(name)
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 8000)
}
