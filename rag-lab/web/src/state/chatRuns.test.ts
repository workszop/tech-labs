import { describe, expect, it } from 'vitest'
import { chatBusy, chatRuns, chatRunsById } from './chatRuns'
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

describe('the runs the chat panel reads', () => {
  const r = (id: string, origin: 'chat' | 'benchmark', answer = '') => ({ id, origin, generate: { status: 'processing', answer } }) as unknown as QueryRun
  it('stays the same object while a benchmark writes its traces, and changes with a chat token', () => {
    const c1 = r('c1', 'chat')
    const first = chatRunsById({ c1, b1: r('b1', 'benchmark') }, null)
    expect(chatRunsById({ c1, b1: r('b1', 'benchmark', 'token'), b2: r('b2', 'benchmark') }, first)).toBe(first)
    const next = chatRunsById({ c1: r('c1', 'chat', 'Zwrot'), b1: r('b1', 'benchmark') }, first)
    expect(next).not.toBe(first)
    expect(Object.keys(next)).toEqual(['c1'])
    expect(chatRunsById({}, next)).toEqual({})
  })
})
