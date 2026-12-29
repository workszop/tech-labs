// Writes the state to storage: one write at a time, only what changed, and a failed write is tried again.
/** Writes the state, the changed items and the removal of others in one go. */
export type Write<T> = (kv: unknown, items: [string, T][], gone: string[]) => Promise<void>

export function createPersister<T extends { id: string }>(read: () => { kv: unknown; items: T[] }, save: Write<T>, onResult: (ok: boolean) => void, delay = 400, retryDelay = 5000, maxWait = 2000) {
  const saved = new Map<string, T>()
  let timer: ReturnType<typeof setTimeout> | undefined
  let running: Promise<void> | null = null, dirty = false, again = false, stopped = false
  /** When the oldest waiting change was made. */
  let since = 0

  async function write() {
    const { kv, items } = read()
    const ids = new Set(items.map((s) => s.id)), changed = items.filter((s) => saved.get(s.id) !== s)
    const gone = [...saved.keys()].filter((id) => !ids.has(id))
    await save(kv, changed.map((s) => [s.id, s]), gone)
    // only now: a failed write stays "changed"
    changed.forEach((s) => saved.set(s.id, s)); gone.forEach((id) => saved.delete(id))
  }
  function plan(ms: number) { clearTimeout(timer); if (!stopped) timer = setTimeout(() => { if (!running) start() }, ms) }
  /** Waits for a quiet moment, but never longer than `maxWait`: on the running line there is none. */
  const soon = () => plan(Math.max(0, Math.min(delay, since + maxWait - Date.now())))
  function start() {
    clearTimeout(timer)
    running = (async () => {
      let ok = true
      do {
        dirty = again = false
        try { await write() } catch (e) { console.warn('persist failed', e); if (!dirty) since = Date.now(); dirty = true; ok = false }
      } while (dirty && again && ok && !stopped)
      running = null
      if (stopped) return
      if (!ok) plan(retryDelay); else if (dirty) soon()
      onResult(ok)
    })()
  }
  /** Writes now everything that is waiting. A write under way is followed by one more, with the latest changes. */
  function flush(): Promise<void> {
    if (running) again = true; else if (!stopped && dirty) start()
    return running ?? Promise.resolve()
  }
  return {
    /** These items are already in storage. */
    known: (items: T[]) => items.forEach((s) => saved.set(s.id, s)),
    schedule() { if (!dirty) since = Date.now(); dirty = true; if (!running) soon() },
    flush,
    /** No more writes (the lab is being reset). Resolves when the current one has finished. */
    async stop() { stopped = true; clearTimeout(timer); await running },
    /** After a failed reset: writes everything again, because part of it may be gone. */
    resume() { stopped = false; saved.clear(); since = Date.now(); dirty = true; plan(delay) },
  }
}
