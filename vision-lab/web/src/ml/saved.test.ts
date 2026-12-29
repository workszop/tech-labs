import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { deleteSavedModels } from './saved'
import { putTfModels, tfModels } from '../testutil'

it('without any saved model nothing happens, and TensorFlow.js can still create its database', async () => {
  await deleteSavedModels()
  expect(await indexedDB.databases()).toEqual([])
  await putTfModels(['rybex-vl-current']); expect(await tfModels()).toEqual(['rybex-vl-current'])
})
it('deletes the chosen models of this lab and leaves other apps alone', async () => {
  await putTfModels(['rybex-vl-run-a', 'rybex-vl-run-b', 'other'])
  await deleteSavedModels((slot) => slot === 'run-a'); expect(await tfModels()).toEqual(['other', 'rybex-vl-current', 'rybex-vl-run-b'])
  await deleteSavedModels(); expect(await tfModels()).toEqual(['other'])
})
