import { describe, expect, it } from 'vitest'
import { chatBusy, chatRuns } from './chatRuns'
import type { QueryRun } from './store'

function run(id: string, origin: QueryRun['origin'], status: QueryRun['generate']['status']): QueryRun {
  return {
    id, origin, question: 'q', createdAt: 0, topK: 3, threshold: null, ragEnabled: true, compare: false,
    embed: { status: 'completed' }, search: { status: 'completed' }, context: { status: 'completed', included: [], belowThreshold: 0 },
    generate: { status, mode: 'rag', answer: '' },
  }
}

describe('chat runs', () => {
  it('leaves benchmark traces out', () => {
    const runs = { a: run('a', 'chat', 'completed'), b: run('b', 'benchmark', 'completed') }
    expect(chatRuns(runs).map((r) => r.id)).toEqual(['a'])
  })
  it('the chat is not busy while only a benchmark question is being answered', () => {
    expect(chatBusy({ b: run('b', 'benchmark', 'processing') })).toBe(false)
    expect(chatBusy({ a: run('a', 'chat', 'processing'), b: run('b', 'benchmark', 'completed') })).toBe(true)
  })
  it('counts an embedding or a comparison answer in progress as busy', () => {
    const embedding = { ...run('a', 'chat', 'waiting'), embed: { status: 'processing' as const } }
    const baseline = { ...run('a', 'chat', 'completed'), baseline: { status: 'processing' as const, mode: 'no-rag' as const, answer: '' } }
    expect(chatBusy({ a: embedding })).toBe(true)
    expect(chatBusy({ a: baseline })).toBe(true)
  })
})
