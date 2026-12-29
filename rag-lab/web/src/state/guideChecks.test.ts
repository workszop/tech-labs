import { describe, expect, it } from 'vitest'
import { CHECKS, TRY_CHECKS, triesDone, type GuideQuestions } from './guideChecks'
import { STEP_TRIES, TRY_KEYS } from './guideIds'
import { en } from '@/i18n/en'
import { pl } from '@/i18n/pl'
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

  it('outdated: the guiding question and the refund question without the draft', () => {
    expect(CHECKS.outdated(state(run('G?', C), run('G?', noDraft), run('R?', noDraft)), Q)).toBe(true)
    expect(CHECKS.outdated(state(run('G?', C), run('G?', noDraft)), Q)).toBe(false)
    expect(CHECKS.outdated(state(run('G?', C), run('R?', C)), Q)).toBe(false)
    // After a language switch the answers with the draft are gone: the step can still be done.
    expect(CHECKS.outdated(state(run('G?', noDraft), run('R?', noDraft)), Q)).toBe(true)
  })

  it('personal: the phone question with the register and without it', () => {
    expect(CHECKS.personal(state(run('P?', C), run('P?', ['proces-04'])), Q)).toBe(true)
    expect(CHECKS.personal(state(run('P?', C)), Q)).toBe(false)
    expect(CHECKS.personal(state(run('P?', ['proces-04'])), Q)).toBe(false)
  })

  it('size: all three attempts, top-k 3, top-k 5 and fragments of 800', () => {
    const three = [run('G?', noDraft), run('G?', noDraft, { topK: 5 }), run('G?', noDraft, { chunkSize: 800 })]
    expect(CHECKS.size(state(...three), Q)).toBe(true)
    for (const left of three) expect(CHECKS.size(state(...three.filter((r) => r !== left)), Q)).toBe(false)
    expect(triesDone(state(run('G?', noDraft), run('G?', noDraft, { topK: 4 })), Q, 'size')).toEqual([true, false, false])
  })

  it('label: a chat question asked with a chunk label', () => {
    expect(CHECKS.label(state(run('G?', noDraft, { labels: 'section' })), Q)).toBe(true)
    expect(CHECKS.label(state(run('G?', noDraft)), Q)).toBe(false)
  })

  it('diagnose: the batch question with the batch procedure in the base', () => {
    expect(CHECKS.diagnose(state(run('B?', batchBase)), Q)).toBe(true)
    expect(CHECKS.diagnose(state(run('B?', noDraft)), Q)).toBe(false)
  })

  it('size: in English fragments of 200 are the long ones', () => {
    const en = (...runs: QueryRun[]) => ({ ...state(...runs), settings: { ...getState().settings, lang: 'en' as const } })
    const three = [run('G?', noDraft, { chunkSize: 100 }), run('G?', noDraft, { chunkSize: 100, topK: 5 }), run('G?', noDraft, { chunkSize: 200 })]
    three.forEach((r, k) => expect(triesDone(en(r), Q, 'size')).toEqual([0, 1, 2].map((i) => i === k)))
    expect(CHECKS.size(en(...three), Q)).toBe(true)
  })
  it('fixes: the batch question at top-k 8, at fragments of 800 and with a label', () => {
    const three = [run('B?', batchBase, { topK: 8 }), run('B?', batchBase, { chunkSize: 800 }), run('B?', batchBase, { labels: 'section' })]
    expect(CHECKS.fixes(state(...three), Q)).toBe(true)
    for (const left of three) expect(CHECKS.fixes(state(...three.filter((r) => r !== left)), Q)).toBe(false)
    expect(triesDone(state(run('B?', noDraft, { topK: 8 })), Q, 'fixes')).toEqual([false, false, false])
  })

  it('an answer under a label or a threshold is not an attempt of a step about another change', () => {
    const labelled = run('G?', noDraft, { labels: 'section' })
    expect(triesDone(state(labelled), Q, 'size')).toEqual([false, false, false])
    expect(triesDone(state(labelled), Q, 'outdated')).toEqual([false, false])
    expect(triesDone(state(run('R?', noDraft, { threshold: 0.6 })), Q, 'outdated')).toEqual([false, false])
    expect(triesDone(state(run('P?', C, { threshold: 0.6 })), Q, 'personal')).toEqual([false, false])
    expect(triesDone(state(run('B?', batchBase, { topK: 8, labels: 'section' })), Q, 'fixes')).toEqual([false, false, true])
  })

  it('a failed answer finishes no attempt, so the button offers the same one again', () => {
    const failed: QueryRun = { ...run('G?', noDraft, { topK: 5 }), generate: { status: 'error', mode: 'rag', answer: '', error: 'x' } }
    expect(triesDone(state(run('G?', noDraft), failed), Q, 'size')).toEqual([true, false, false])
  })

  it('a finished attempt stays finished when its answer is gone (reload, cleared chat, language switch)', () => {
    const s = state()
    const kept: AppState = { ...s, ui: { ...s.ui, guideTries: ['size:0', 'size:1'] } }
    expect(triesDone(kept, Q, 'size')).toEqual([true, true, false])
    const third = run('G?', noDraft, { chunkSize: 800 })
    expect(CHECKS.size({ ...kept, runs: { [third.id]: third } }, Q)).toBe(true)
  })

  it('threshold: a chat question asked with a similarity threshold', () => {
    expect(CHECKS.threshold(state(run('R?', noDraft, { threshold: 0.6 })), Q)).toBe(true)
    expect(CHECKS.threshold(state(run('R?', noDraft)), Q)).toBe(false)
  })
})

describe('guide texts and attempts', () => {
  type Text = { predict?: string; expected?: string; tries?: string[] }
  const steps = { pl: pl.shell.guide.steps as Record<string, Text>, en: en.shell.guide.steps as Record<string, Text> }
  it('every attempt has a check and a name in both languages, and the stored ones have a key', () => {
    for (const [id, checks] of Object.entries(TRY_CHECKS)) {
      expect(steps.pl[id].tries, id).toHaveLength(checks.length)
      expect(steps.en[id].tries, id).toHaveLength(checks.length)
      // The benchmark's attempts are read from its stored runs, never from the guide's own record.
      expect(STEP_TRIES[id as keyof typeof STEP_TRIES] ?? null, id).toBe(id === 'tests' ? null : checks.length)
    }
    expect(TRY_KEYS).toContain('size:2')
    expect(TRY_KEYS).not.toContain('size:3')
  })
  it('a step with an expected result asks for a prediction first, in both languages', () => {
    for (const lang of ['pl', 'en'] as const) for (const [id, s] of Object.entries(steps[lang])) expect(!!s.predict, `${lang} ${id}`).toBe(!!s.expected)
  })
})
