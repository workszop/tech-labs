import { describe, expect, it } from 'vitest'
import type { RunRecord } from '@/agent/types'
import { pickShownRun } from './runSelection'

const run = (id: string): RunRecord => ({ id, number: 1, scenarioId: null, customerId: 'C', message: id, enabledTools: [], startedAt: 0, events: [], model: 'm', lang: 'pl' })
const runs = [run('a'), run('b'), run('c')]
const shown = (conversationRunIds: string[], picked: string | null, currentRun: string | null) => pickShownRun({ runs, conversationRunIds, picked, currentRun })?.id ?? null

describe('run selection', () => {
  it('shows the picked run, else the run in progress, else the newest of the conversation', () => {
    expect(shown(['a', 'b'], 'a', 'c')).toBe('a')
    expect(shown(['a', 'b'], null, 'c')).toBe('c')
    expect(shown(['a', 'b'], null, null)).toBe('b')
    expect(shown(['a', 'b'], 'gone', null)).toBe('b')
  })

  it('a new conversation shows no run, but an earlier one can be picked', () => {
    expect(shown([], null, null)).toBeNull()
    expect(shown([], 'b', null)).toBe('b')
  })
})
