import type { ClassId, Label, Run, Sample } from './types'

export const sample = (id: string, truth: ClassId | null, label: Label | null = truth, extra: Partial<Sample> = {}): Sample =>
  ({ id, source: 'synthetic', pool: 'dev', group: id, truth, label, selected: true, removed: false, meta: {}, addedAt: 0, ...extra })

export const run = (id: string, extra: Partial<Run> = {}): Run => ({
  id, name: id, createdAt: 0, mode: 'basic', seconds: 1, backend: 'cpu', threshold: 0.5,
  config: { epochs: 1, learningRate: 0.001, batchSize: 16, valSplit: 0.2, augment: false, maxImages: 0, balance: false, seed: 1 },
  data: { train: 10, val: 2, perClass: {}, wrongLabels: 0, sources: {} }, history: { acc: [0.9], valAcc: [NaN], loss: [0.1], valLoss: [NaN] }, ...extra,
})

/** Fills the database of TensorFlow.js with (empty) entries for these model paths. */
export async function putTfModels(paths: string[]) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const rq = indexedDB.open('tensorflowjs', 1)
    rq.onupgradeneeded = () => { for (const s of ['models_store', 'model_info_store']) rq.result.createObjectStore(s, { keyPath: 'modelPath' }) }
    rq.onsuccess = () => resolve(rq.result); rq.onerror = () => reject(rq.error)
  })
  const tx = db.transaction(['models_store', 'model_info_store'], 'readwrite')
  for (const modelPath of paths) { tx.objectStore('models_store').put({ modelPath }); tx.objectStore('model_info_store').put({ modelPath }) }
  await new Promise((r) => { tx.oncomplete = r }); db.close()
}
export async function tfModels(): Promise<string[]> {
  if (!(await indexedDB.databases()).some((d) => d.name === 'tensorflowjs')) return []
  const db = await new Promise<IDBDatabase>((resolve) => { const rq = indexedDB.open('tensorflowjs'); rq.onsuccess = () => resolve(rq.result) })
  const read = (s: string) => new Promise<string[]>((r) => { const q = db.transaction(s).objectStore(s).getAllKeys(); q.onsuccess = () => r(q.result as string[]) })
  const [a, b] = [await read('models_store'), await read('model_info_store')]
  db.close()
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error('stores differ')
  return a
}
