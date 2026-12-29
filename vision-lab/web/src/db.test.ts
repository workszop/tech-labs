import 'fake-indexeddb/auto'
import { expect, it, vi } from 'vitest'
import { dbPut, whenDeletedElsewhere } from './db'

it('after a reset in another tab this one is told and cannot write the old work back', async () => {
  const told = vi.fn(); whenDeletedElsewhere(told)
  await dbPut('kv', 'state', { old: true })
  await new Promise((r) => { indexedDB.deleteDatabase('rybex-vision-lab').onsuccess = r }) // the other tab
  expect(told).toHaveBeenCalledTimes(1)
  await expect(dbPut('kv', 'state', { old: true })).rejects.toThrow('another tab')
  expect(await indexedDB.databases()).toEqual([])
})
