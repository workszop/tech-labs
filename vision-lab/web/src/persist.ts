// Writes the state to storage: one write at a time, only what changed, and a failed write is tried again.
export interface PersistIO<T> { putState(kv: unknown): Promise<void>; putItems(items: [string, T][]): Promise<void>; deleteItems(ids: string[]): Promise<void> }

export function createPersister<T extends { id: string }>(read: () => { kv: unknown; items: T[] }, io: PersistIO<T>, onResult: (ok: boolean) => void, delay = 400, retryDelay = 5000) {
  const saved = new Map<string, T>()
  let timer: ReturnType<typeof setTimeout> | undefined
  let running: Promise<void> | null = null, dirty = false, stopped = false

  async function write() {
    const { kv, items } = read()
    const ids = new Set(items.map((s) => s.id)), changed = items.filter((s) => saved.get(s.id) !== s)
    await io.putItems(changed.map((s) => [s.id, s]))
    changed.forEach((s) => saved.set(s.id, s)) // only now: a failed write stays "changed"
    const gone = [...saved.keys()].filter((id) => !ids.has(id))
    await io.deleteItems(gone)
    gone.forEach((id) => saved.delete(id))
    await io.putState(kv)
  }
  function plan(ms: number) { clearTimeout(timer); if (!stopped) timer = setTimeout(() => void flush(), ms) }
  /** Writes now everything that is waiting. */
  function flush(): Promise<void> {
    clearTimeout(timer)
    if (running) return running
    if (stopped || !dirty) return Promise.resolve()
    running = (async () => {
      let ok = true
      while (dirty && ok && !stopped) {
        dirty = false
        try { await write() } catch (e) { console.warn('persist failed', e); dirty = true; ok = false }
      }
      running = null
      if (stopped) return
      if (!ok) plan(retryDelay)
      onResult(ok)
    })()
    return running
  }
  return {
    /** These items are already in storage. */
    known: (items: T[]) => items.forEach((s) => saved.set(s.id, s)),
    schedule() { dirty = true; if (!running) plan(delay) },
    flush,
    /** No more writes (the lab is being reset). Resolves when the current one has finished. */
    async stop() { stopped = true; clearTimeout(timer); await running },
    /** After a failed reset: writes everything again, because part of it may be gone. */
    resume() { stopped = false; saved.clear(); dirty = true; plan(delay) },
  }
}
