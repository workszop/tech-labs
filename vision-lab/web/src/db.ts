// Minimal IndexedDB wrapper: one key-value store for settings and one store per record kind.
const NAME = 'rybex-vision-lab'
const STORES = ['kv', 'samples', 'features'] as const
type Store = (typeof STORES)[number]
let dbp: Promise<IDBDatabase> | null = null
let deleted = false
let onDeleted: () => void = () => undefined
/** Called when another tab resets the lab. From then on this tab can neither read nor write. */
export const whenDeletedElsewhere = (f: () => void) => { onDeleted = f }

function open(): Promise<IDBDatabase> {
  // opening it again would bring the old work back
  if (deleted) return Promise.reject(new Error('the lab was reset in another tab'))
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const rq = indexedDB.open(NAME, 1)
      rq.onupgradeneeded = () => { for (const s of STORES) if (!rq.result.objectStoreNames.contains(s)) rq.result.createObjectStore(s) }
      rq.onsuccess = () => {
        // another tab resets the lab: let go of the database so that the deletion is not blocked
        rq.result.onversionchange = () => { deleted = true; rq.result.close(); dbp = null; onDeleted() }
        resolve(rq.result)
      }
      rq.onerror = () => reject(rq.error)
    })
    dbp.catch(() => { dbp = null })
  }
  return dbp
}
function done<T>(rq: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => { rq.onsuccess = () => resolve(rq.result); rq.onerror = () => reject(rq.error) })
}

export async function dbGet<T>(store: Store, key: string): Promise<T | undefined> {
  const db = await open()
  return done(db.transaction(store).objectStore(store).get(key)) as Promise<T | undefined>
}
export async function dbAll<T>(store: Store): Promise<T[]> {
  const db = await open()
  return done(db.transaction(store).objectStore(store).getAll()) as Promise<T[]>
}
/** Keys with their values, read in one transaction so that they always belong together. */
export async function dbEntries<T>(store: Store): Promise<[string, T][]> {
  const db = await open()
  const st = db.transaction(store).objectStore(store)
  const [keys, vals] = await Promise.all([done(st.getAllKeys()), done(st.getAll())])
  return keys.map((k, i) => [k as string, vals[i] as T])
}
export async function dbPutMany(store: Store, items: [string, unknown][]): Promise<void> {
  if (!items.length) return
  const db = await open()
  const tx = db.transaction(store, 'readwrite')
  for (const [k, v] of items) tx.objectStore(store).put(v, k)
  return new Promise((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error) })
}
export const dbPut = (store: Store, key: string, value: unknown) => dbPutMany(store, [[key, value]])
export async function dbDeleteMany(store: Store, keys: string[]): Promise<void> {
  if (!keys.length) return
  const db = await open()
  const tx = db.transaction(store, 'readwrite')
  for (const k of keys) tx.objectStore(store).delete(k)
  return new Promise((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error) })
}
/**
 * Saves the state together with the changed and deleted samples: all of it or nothing. The explicit commit matters
 * when the page is being closed: without it the browser waits for an answer to this page and then drops everything.
 */
export async function dbSave(state: unknown, samples: [string, unknown][], gone: string[]): Promise<void> {
  const db = await open()
  const tx = db.transaction(['kv', 'samples'], 'readwrite'), store = tx.objectStore('samples')
  for (const [k, v] of samples) store.put(v, k)
  for (const k of gone) store.delete(k)
  tx.objectStore('kv').put(state, 'state')
  tx.commit?.()
  return new Promise((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error) })
}
/** Deletes the whole database (Reset the laboratory). Rejects when it is still there. */
export async function dbWipe(): Promise<void> {
  if (dbp) { (await dbp).close(); dbp = null }
  await new Promise<void>((resolve, reject) => {
    const rq = indexedDB.deleteDatabase(NAME)
    rq.onsuccess = () => resolve(); rq.onerror = () => reject(rq.error)
    // other tabs let go as soon as they are told; one that does not would keep the data alive
    rq.onblocked = () => setTimeout(() => reject(new Error('the lab is open in another tab')), 3000)
  })
}
