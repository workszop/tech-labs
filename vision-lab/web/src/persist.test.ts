import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPersister } from './persist'

interface Item { id: string; v: number }
function lab() {
  const disk = new Map<string, Item>(), log: string[] = [], results: boolean[] = []
  const box = { items: [] as Item[], fail: false, busy: 0, maxBusy: 0, kv: undefined as unknown }
  const step = async (name: string, f: () => void) => {
    log.push(name); box.maxBusy = Math.max(box.maxBusy, ++box.busy); await new Promise((r) => setTimeout(r, 10)); box.busy--
    if (box.fail) throw new Error('quota'); f()
  }
  const p = createPersister<Item>(() => ({ kv: box.items.length, items: box.items }), {
    putState: (kv) => step('state', () => { box.kv = kv }), putItems: (l) => step(`put:${l.map((x) => x[0])}`, () => l.forEach(([id, x]) => disk.set(id, x))), deleteItems: (l) => step(`del:${l}`, () => l.forEach((id) => disk.delete(id))),
  }, (ok) => results.push(ok), 400, 5000)
  return { p, disk, log, results, box }
}
beforeEach(() => { vi.useFakeTimers(); vi.spyOn(console, 'warn').mockImplementation(() => undefined) })
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('persister', () => {
  it('tries a failed write again and loses nothing', async () => {
    const { p, disk, box, results } = lab()
    box.items = [{ id: 'a', v: 1 }]; box.fail = true; p.schedule()
    await vi.advanceTimersByTimeAsync(1000)
    expect(disk.size).toBe(0); expect(results).toEqual([false])
    box.fail = false
    await vi.advanceTimersByTimeAsync(6000)
    expect(disk.get('a')).toEqual({ id: 'a', v: 1 }); expect(results).toEqual([false, true])
  })
  it('writes one at a time and picks up changes made during a write', async () => {
    const { p, disk, box } = lab()
    box.items = [{ id: 'a', v: 1 }]; p.schedule()
    await vi.advanceTimersByTimeAsync(405)
    box.items = [{ id: 'a', v: 2 }, { id: 'b', v: 1 }]; p.schedule(); void p.flush()
    await vi.advanceTimersByTimeAsync(1000)
    expect(disk.get('a')!.v).toBe(2); expect(disk.has('b')).toBe(true); expect(box.maxBusy).toBe(1)
  })
  it('writes only what changed and deletes what is gone', async () => {
    const { p, disk, box, log } = lab()
    const a = { id: 'a', v: 1 }, b = { id: 'b', v: 1 }
    p.known([a, b]); disk.set('a', a).set('b', b)
    box.items = [a]; p.schedule(); await vi.advanceTimersByTimeAsync(1000)
    expect(log).toEqual(['put:', 'del:b', 'state']); expect([...disk.keys()]).toEqual(['a'])
  })
  it('flush writes waiting changes at once', async () => {
    const { p, disk, box } = lab()
    box.items = [{ id: 'a', v: 1 }]; p.schedule(); void p.flush()
    await vi.advanceTimersByTimeAsync(50); expect(disk.has('a')).toBe(true)
  })
  it('after stop nothing is written any more', async () => {
    const { p, log, box } = lab()
    box.items = [{ id: 'a', v: 1 }]; p.schedule(); await p.stop(); p.schedule(); void p.flush()
    await vi.advanceTimersByTimeAsync(10000); expect(log).toEqual([])
  })
})
