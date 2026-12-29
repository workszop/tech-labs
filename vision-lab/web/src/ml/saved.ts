// Deletes saved models straight from the database TensorFlow.js keeps them in. No TensorFlow code is
// needed for that, so deleting also works when its download fails.
const DB = 'tensorflowjs', STORES = ['models_store', 'model_info_store']
/** Models of this lab. Other apps on the same address may keep theirs in the same database. */
export const MODEL_PREFIX = 'rybex-vl-'

/** Rejects when something could not be deleted. */
export async function deleteSavedModels(which: (slot: string) => boolean = () => true): Promise<void> {
  const db = await new Promise<IDBDatabase | null>((resolve, reject) => {
    const rq = indexedDB.open(DB)
    let isNew = false
    // no database, so no models: do not leave an empty one behind, TensorFlow.js could not use it
    rq.onupgradeneeded = () => { isNew = true; rq.transaction!.abort() }
    rq.onsuccess = () => resolve(rq.result)
    rq.onerror = () => { if (isNew) resolve(null); else reject(rq.error) }
  })
  if (!db) return
  try {
    const stores = STORES.filter((s) => db.objectStoreNames.contains(s))
    if (!stores.length) return
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(stores, 'readwrite')
      for (const name of stores) {
        const store = tx.objectStore(name), keys = store.getAllKeys()
        keys.onsuccess = () => { for (const k of keys.result as string[]) if (k.startsWith(MODEL_PREFIX) && which(k.slice(MODEL_PREFIX.length))) store.delete(k) }
      }
      tx.oncomplete = () => resolve(); tx.onerror = tx.onabort = () => reject(tx.error)
    })
  } finally { db.close() }
}
