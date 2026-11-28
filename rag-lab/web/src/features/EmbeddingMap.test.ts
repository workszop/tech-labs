import { describe, expect, it } from 'vitest'
import type { QueryRun } from '@/state/store'
import { mapQuestionRuns, outward, questionLabelSide } from './EmbeddingMap'

describe('question view label placement', () => {
  it('puts the question label opposite the closest retrieved chunks', () => {
    expect(questionLabelSide([[0, 0.25]])).toBe('bottom center') // chunk straight above
    expect(questionLabelSide([[0, -0.25]])).toBe('top center') // chunk straight below
    // a near chunk above outweighs two farther chunks below
    expect(questionLabelSide([[0.05, 0.22], [0.3, -0.7], [-0.3, -0.7]])).toBe('bottom center')
    expect(questionLabelSide([])).toBe('top center')
  })

  it('points rank numbers away from the centre', () => {
    expect(outward(0, 0.5)).toBe('top center')
    expect(outward(0, -0.5)).toBe('bottom center')
    expect(outward(0.5, 0)).toBe('middle right')
    expect(outward(-0.5, 0)).toBe('middle left')
    expect(outward(0.4, 0.4)).toBe('top right')
  })
})

describe('the Questions layer of the map', () => {
  const run = (id: string, origin: 'chat' | 'benchmark', dims = 2): QueryRun =>
    ({ id, origin, question: id, createdAt: 0, vector: new Float32Array(dims) }) as unknown as QueryRun
  const runs = Object.fromEntries([run('c1', 'chat'), run('b1', 'benchmark'), run('b2', 'benchmark'), run('c2', 'chat'), run('c3', 'chat', 3)].map((r) => [r.id, r]))
  const ids = (list: QueryRun[]) => list.map((r) => r.id)

  it('lists the chat questions only, not the benchmark ones', () => {
    expect(ids(mapQuestionRuns(runs, null, 2))).toEqual(['c1', 'c2'])
  })
  it('keeps the active run whatever its origin', () => {
    expect(ids(mapQuestionRuns(runs, 'b2', 2))).toEqual(['c1', 'b2', 'c2'])
  })
  it('leaves out a vector of another length, also for the active run', () => {
    expect(ids(mapQuestionRuns(runs, 'c3', 2))).toEqual(['c1', 'c2'])
    expect(ids(mapQuestionRuns(runs, null, undefined))).toEqual([])
  })
})
