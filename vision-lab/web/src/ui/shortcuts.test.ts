import { expect, it } from 'vitest'
import { isShortcut } from './shortcuts'

it('single keys only: browser combinations, held keys and typing are ignored', () => {
  const e = { ctrlKey: false, metaKey: false, altKey: false, repeat: false, target: null }
  expect(isShortcut(e)).toBe(true)
  for (const k of ['ctrlKey', 'metaKey', 'altKey', 'repeat'] as const) expect(isShortcut({ ...e, [k]: true })).toBe(false)
  const inside = (match: string | null) => ({ closest: () => match }) as unknown as EventTarget
  expect(isShortcut({ ...e, target: inside('input') })).toBe(false); expect(isShortcut({ ...e, target: inside(null) })).toBe(true)
})
