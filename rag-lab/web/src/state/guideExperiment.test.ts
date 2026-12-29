import 'fake-indexeddb/auto'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/client', async (orig) => {
  const real = await orig<typeof import('@/api/client')>()
  return { ...real, api: { ...real.api, embed: vi.fn(), chat: vi.fn(), usage: vi.fn() } }
})
vi.mock('@/rag/compute', () => ({
  compute: {
    countTokens: vi.fn(async (texts: string[]) => texts.map(() => 12)),
    chunk: vi.fn(async (docs: { id: string; text: string }[]) =>
      docs.map((d) => ({ docId: d.id, chunks: [{ index: 0, text: d.text.slice(0, 50), start: 0, end: 50, tokens: 12, overlapPrevChars: 0, overlapNextChars: 0 }] })),
    ),
  },
}))

import { api } from '@/api/client'
import { ask, initApp, resetKnowledgeBase, setLang } from './actions'
import { CHECKS, triesDone, type CheckedStep, type GuideQuestions } from './guideChecks'
import { EXPERIMENTS, prepareExperiment } from './guideExperiment'
import { GUIDE_SPLITS, STEP_TRIES, type GuideStepId } from './guideIds'
import { t } from '@/i18n'
import { DEFAULT_SETTINGS, DEFAULT_UI, getState, setState } from './store'

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} })

const Q: GuideQuestions = { guiding: 'G?', refund: 'R?', phone: 'P?', batch: 'B?' }
const usage = { requestsUsed: 0, requestLimit: 1000, tokensUsed: 0, tokenLimit: 1_000_000, estimatedCostUsd: 0, codeExpiresAt: null }
const session = {
  sessionRef: 'x', label: null, expiresAt: '', usage,
  capabilities: { provider: 'mock', embeddingModel: 'm', embeddingDimensions: 2, chatModel: 'c', maxEmbeddingBatch: 8, maxEmbeddingInputTokens: 1000, maxContextChunks: 8, maxChatInputTokens: 8000, maxQuestionChars: 1000, maxOutputTokens: { min: 1, max: 1000, default: 500 }, temperature: { min: 0, max: 1, default: 0.2 }, streaming: true },
} as never

beforeAll(() => initApp())
beforeEach(async () => {
  vi.mocked(api.embed).mockReset().mockImplementation((async (texts: string[]) => ({ embeddings: texts.map(() => [1, 0]), model: 'm', dimensions: 2, usage: { inputTokens: 3 }, quota: usage })) as never)
  vi.mocked(api.chat).mockReset().mockImplementation((async () => ({ answer: 'ok [1]', finishReason: 'stop', quota: usage })) as never)
  vi.mocked(api.usage).mockReset().mockImplementation(async () => usage)
  await resetKnowledgeBase()
  setState({ auth: { status: 'active', session, notice: null }, usage, selection: [], runs: {}, chat: [], ui: { ...DEFAULT_UI } })
})

/** Everything an extra or the team's own test can leave behind. */
const LEFT_OVER = { ...DEFAULT_SETTINGS, chunkSize: 200, overlap: 30, topK: 8, threshold: 0.6, labelSection: true, labelMeta: true, ragEnabled: false, compareMode: true }

describe.each(['pl', 'en'] as const)('guide experiments (%s)', (lang) => {
  beforeEach(() => setLang(lang))
  it.each(Object.keys(EXPERIMENTS) as GuideStepId[])('%s: from an empty base and left-over settings, one press per attempt completes the step', async (id) => {
    setState({ settings: { ...LEFT_OVER, lang } })
    for (let k = 0; k < (STEP_TRIES[id] ?? 1); k++) {
      const e = EXPERIMENTS[id]!(Q, k)
      expect(await prepareExperiment(e)).toBe(true)
      await ask(e.ask)
      const s = getState()
      const run = Object.values(s.runs).at(-1)!
      expect(run).toMatchObject({ question: e.ask, ragEnabled: true, compare: false, threshold: id === 'threshold' ? 0.6 : null })
      expect(run.index!.docIds).toContain(e.add!.at(-1))
      if (STEP_TRIES[id]) expect(triesDone(s, Q, id)[k], `attempt ${k + 1}`).toBe(true)
    }
    expect(CHECKS[id as CheckedStep](getState(), Q)).toBe(true)
  })
  it.each(['size', 'label', 'diagnose', 'fixes'] as const)('%s: leaves only its own documents in the base, whatever was ticked before', async (id) => {
    setState({ settings: { ...DEFAULT_SETTINGS, lang }, selection: ['faq-01', 'proces-04-v6', 'wysylka-wz-0318'] })
    expect(await prepareExperiment(EXPERIMENTS[id]!(Q, 0))).toBe(true)
    expect(Object.keys(getState().index.documents).sort()).toEqual(id === 'size' || id === 'label' ? ['proces-04'] : ['proces-02', 'proces-03', 'proces-04', 'proces-06'])
  })
  it('uses the split of the language for the complaint procedure and the default one for the batch', () => {
    setState({ settings: { ...DEFAULT_SETTINGS, lang } })
    const split = (id: GuideStepId, k = 0) => [EXPERIMENTS[id]!(Q, k).settings!.chunkSize, EXPERIMENTS[id]!(Q, k).settings!.overlap]
    const { base, one, long } = GUIDE_SPLITS[lang]
    expect(split('refund')).toEqual([one.chunkSize, one.overlap])
    for (const [id, k] of [['outdated', 0], ['outdated', 1], ['personal', 0], ['size', 0], ['size', 1], ['label', 0]] as const) expect(split(id, k), id).toEqual([base.chunkSize, base.overlap])
    expect(split('size', 2)).toEqual([long.chunkSize, long.overlap])
    for (const id of ['diagnose', 'threshold'] as const) expect(split(id)).toEqual([400, 60])
  })
  it('names every chunk size, overlap and top-k its button sets in the description of the step', () => {
    setState({ settings: { ...DEFAULT_SETTINGS, lang } })
    const texts = t().shell.guide.steps
    for (const id of Object.keys(EXPERIMENTS) as (keyof typeof texts)[]) {
      for (let k = 0; k < (STEP_TRIES[id] ?? 1); k++) {
        const s = EXPERIMENTS[id]!(Q, k).settings!
        for (const n of [s.chunkSize, s.overlap]) expect(texts[id].body, `${id} ${k + 1}: ${n}`).toMatch(new RegExp(`\\b${n}\\b`))
        expect(texts[id].body, `${id} ${k + 1}`).toContain(`top-k ${s.topK}`)
      }
    }
  })
  it('personal: the second attempt keeps the procedure, so the base is never empty', async () => {
    for (const k of [0, 1]) expect(await prepareExperiment(EXPERIMENTS.personal!(Q, k))).toBe(true)
    expect(Object.keys(getState().index.documents)).toEqual(['proces-04'])
  })
})
