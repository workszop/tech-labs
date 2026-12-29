import { describe, expect, it, vi } from 'vitest'
import { watchTabs } from './tabs'

describe('watchTabs', () => {
  it('two open tabs see each other until one leaves', async () => {
    const a = vi.fn()
    const b = vi.fn()
    const first = watchTabs(a)
    await new Promise((r) => setTimeout(r, 20))
    expect(a).not.toHaveBeenCalled()
    const second = watchTabs(b)
    await vi.waitFor(() => {
      expect(a).toHaveBeenLastCalledWith(true)
      expect(b).toHaveBeenLastCalledWith(true)
    })
    second.leave()
    await vi.waitFor(() => expect(a).toHaveBeenLastCalledWith(false))
    first.close()
    second.close()
  })
})
