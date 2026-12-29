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
import { ask, initApp, resetKnowledgeBase } from './actions'
import { CHECKS, triesDone, type CheckedStep, type GuideQuestions } from './guideChecks'
import { EXPERIMENTS, prepareExperiment } from './guideExperiment'
import { STEP_TRIES, type GuideStepId } from './guideIds'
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

describe('guide experiments', () => {
  it.each(Object.keys(EXPERIMENTS) as GuideStepId[])('%s: from an empty base and left-over settings, one press per attempt completes the step', async (id) => {
    setState({ settings: LEFT_OVER })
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
  it('personal: the second attempt keeps the procedure, so the base is never empty', async () => {
    for (const k of [0, 1]) expect(await prepareExperiment(EXPERIMENTS.personal!(Q, k))).toBe(true)
    expect(Object.keys(getState().index.documents)).toEqual(['proces-04'])
  })
})
