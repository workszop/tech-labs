import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

class FakeWorker {
  static all: FakeWorker[] = []
  onmessage: ((ev: { data: unknown }) => void) | null = null
  onerror: ((ev: { message: string }) => void) | null = null
  onmessageerror: (() => void) | null = null
  terminate = vi.fn()
  postMessage = vi.fn()
  constructor() {
    FakeWorker.all.push(this)
  }
}

describe('the compute worker client', () => {
  let compute: typeof import('./compute').compute
  beforeEach(async () => {
    FakeWorker.all = []
    vi.stubGlobal('Worker', FakeWorker)
    vi.resetModules()
    compute = (await import('./compute')).compute
  })
  afterEach(() => vi.unstubAllGlobals())

  it.each([
    ['an error', (w: FakeWorker) => w.onerror!({ message: 'boom' })],
    ['an unreadable answer', (w: FakeWorker) => w.onmessageerror!()],
  ])('%s rejects what waits, stops the worker and the next call starts a new one', async (_, breakIt) => {
    const waiting = compute.countTokens(['a'])
    breakIt(FakeWorker.all[0])
    await expect(waiting).rejects.toThrow()
    expect(FakeWorker.all[0].terminate).toHaveBeenCalled()
    const next = compute.countTokens(['a'])
    expect(FakeWorker.all).toHaveLength(2)
    const { id } = FakeWorker.all[1].postMessage.mock.calls[0][0]
    FakeWorker.all[1].onmessage!({ data: { id, ok: true, result: [1] } })
    await expect(next).resolves.toEqual([1])
  })
  it('a message that cannot be sent rejects and leaves nothing waiting', async () => {
    const first = compute.countTokens(['a'])
    FakeWorker.all[0].postMessage.mockImplementationOnce(() => {
      throw new Error('DataCloneError')
    })
    await expect(compute.countTokens(['b'])).rejects.toThrow('DataCloneError')
    const { id } = FakeWorker.all[0].postMessage.mock.calls[0][0]
    FakeWorker.all[0].onmessage!({ data: { id, ok: true, result: [1] } })
    await expect(first).resolves.toEqual([1])
  })
})
