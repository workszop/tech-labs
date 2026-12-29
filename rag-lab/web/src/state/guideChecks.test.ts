import { describe, expect, it } from 'vitest'
import { CHECKS, type GuideQuestions } from './guideChecks'
import { getState, type AppState, type QueryRun } from './store'

const Q: GuideQuestions = { guiding: 'G?', refund: 'R?', phone: 'P?', batch: 'B?' }
let t = 0
function run(question: string, docIds: string[], o: { topK?: number; chunkSize?: number; labels?: string; threshold?: number | null; origin?: 'chat' | 'benchmark' } = {}): QueryRun {
  t += 1
  return {
    id: `r${t}`,
    origin: o.origin ?? 'chat',
    question,
    createdAt: t,
    index: { docIds, docTitles: [], chunkSize: o.chunkSize ?? 400, overlap: 60, labels: o.labels ?? 'none', chunks: 5 },
    topK: o.topK ?? 3,
    threshold: o.threshold ?? null,
    ragEnabled: true,
    compare: false,
    embed: { status: 'completed' },
    search: { status: 'completed' },
    context: { status: 'completed', included: [], belowThreshold: 0 },
    generate: { status: 'completed', mode: 'rag', answer: 'x' },
  }
}
const state = (...runs: QueryRun[]): AppState => ({ ...getState(), runs: Object.fromEntries(runs.map((r) => [r.id, r])) })
const C = ['proces-04', 'proces-04-v6', 'rejestr-reklamacji', 'wysylka-wz-0318']
const noDraft = C.filter((d) => d !== 'proces-04-v6')
const batchBase = [...noDraft.filter((d) => d !== 'rejestr-reklamacji'), 'proces-06']

describe('guide checks', () => {
  it('sources: a chat question with the draft in the base, never a benchmark trace', () => {
    expect(CHECKS.sources(state(run('G?', C)), Q)).toBe(true)
    expect(CHECKS.sources(state(run('G?', noDraft)), Q)).toBe(false)
    expect(CHECKS.sources(state(run('G?', C, { origin: 'benchmark' })), Q)).toBe(false)
  })

  it('refund: the refund question with the draft at top-k 1 and fragments of at most 250 tokens', () => {
    expect(CHECKS.refund(state(run('R?', C, { topK: 1, chunkSize: 200 })), Q)).toBe(true)
    expect(CHECKS.refund(state(run('R?', C, { topK: 1, chunkSize: 400 })), Q)).toBe(false)
    expect(CHECKS.refund(state(run('R?', C, { topK: 3, chunkSize: 200 })), Q)).toBe(false)
    expect(CHECKS.refund(state(run('R?', noDraft, { topK: 1, chunkSize: 200 })), Q)).toBe(false)
  })

  it('outdated: both questions again without the draft, after a run with it', () => {
    expect(CHECKS.outdated(state(run('G?', C), run('G?', noDraft), run('R?', noDraft)), Q)).toBe(true)
    expect(CHECKS.outdated(state(run('G?', C), run('G?', noDraft)), Q)).toBe(false)
    expect(CHECKS.outdated(state(run('G?', noDraft), run('R?', noDraft), run('G?', C)), Q)).toBe(false)
  })

  it('personal: the phone question with the register, then without it', () => {
    expect(CHECKS.personal(state(run('P?', C), run('P?', ['proces-04'])), Q)).toBe(true)
    expect(CHECKS.personal(state(run('P?', ['proces-04']), run('P?', C)), Q)).toBe(false)
  })

  it('size: the guiding question at top-k 3 and again with more context (top-k 5 or fragments of 800)', () => {
    expect(CHECKS.size(state(run('G?', noDraft), run('G?', noDraft, { topK: 5 })), Q)).toBe(true)
    expect(CHECKS.size(state(run('G?', noDraft), run('G?', noDraft, { chunkSize: 800 })), Q)).toBe(true)
    expect(CHECKS.size(state(run('G?', noDraft, { topK: 5 })), Q)).toBe(false)
    expect(CHECKS.size(state(run('G?', noDraft), run('G?', noDraft, { topK: 4 })), Q)).toBe(false)
  })

  it('label: a chat question asked with a chunk label', () => {
    expect(CHECKS.label(state(run('G?', noDraft, { labels: 'section' })), Q)).toBe(true)
    expect(CHECKS.label(state(run('G?', noDraft)), Q)).toBe(false)
  })

  it('diagnose: the batch question with the batch procedure in the base', () => {
    expect(CHECKS.diagnose(state(run('B?', batchBase)), Q)).toBe(true)
    expect(CHECKS.diagnose(state(run('B?', noDraft)), Q)).toBe(false)
  })

  it('fixes: the batch question at top-k 8 and at fragments of 800', () => {
    expect(CHECKS.fixes(state(run('B?', batchBase, { topK: 8 }), run('B?', batchBase, { chunkSize: 800 })), Q)).toBe(true)
    expect(CHECKS.fixes(state(run('B?', batchBase, { topK: 8 })), Q)).toBe(false)
    expect(CHECKS.fixes(state(run('B?', noDraft, { topK: 8 }), run('B?', noDraft, { chunkSize: 800 })), Q)).toBe(false)
  })

  it('threshold: a chat question asked with a similarity threshold', () => {
    expect(CHECKS.threshold(state(run('R?', noDraft, { threshold: 0.6 })), Q)).toBe(true)
    expect(CHECKS.threshold(state(run('R?', noDraft)), Q)).toBe(false)
  })
})
