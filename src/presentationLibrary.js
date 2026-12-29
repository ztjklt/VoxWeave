import { releaseRecommendations } from './presentationGrant.js'
import { safePresentation } from './presentation.js'

// Independent of canvases and favourites. Listing the names must not decode
// every original, and a new meeting must never automatically load a document.
function access(mode, action) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('zhiyu-presentations', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('documents')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      try {
        const tx = db.transaction('documents', mode)
        const result = action(tx.objectStore('documents'))
        tx.oncomplete = () => resolve(result.result)
        tx.onabort = () => reject(tx.error)
      } catch (e) {
        reject(e)
      } finally {
        db.close()
      }
    }
  })
}

export const presentationNames = () => access('readonly', (store) => store.getAllKeys())
export async function loadPresentation(name) {
  const doc = safePresentation(await access('readonly', (store) => store.get(name)))
  if (!doc) throw Error('备用文档不存在或已损坏')
  return releaseRecommendations(doc)
}
export async function savePresentation(name, value, replace = false) {
  const doc = releaseRecommendations(safePresentation(value))
  if (!doc || !name.trim() || name.length > 60) throw Error('请检查文档名称和图片格式')
  return access('readwrite', (store) => (replace ? store.put(doc, name) : store.add(doc, name)))
}
export const deletePresentation = (name) => access('readwrite', (store) => store.delete(name))
