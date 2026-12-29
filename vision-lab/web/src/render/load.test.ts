import { afterEach, expect, it } from 'vitest'
import { batch, nextFrameAt } from './load'

afterEach(() => { batch.running = 0 })
it('the line draws every frame, except while images are rendered: then a slow frame waits longer than a fast one', () => {
  expect(nextFrameAt(1000, 500)).toBe(0)
  batch.running = 1
  expect(nextFrameAt(1000, 500)).toBe(5000); expect(nextFrameAt(1000, 2)).toBe(1016)
})
