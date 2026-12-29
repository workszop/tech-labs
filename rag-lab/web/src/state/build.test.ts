import 'fake-indexeddb/auto'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/client', async (orig) => {
  const real = await orig<typeof import('@/api/client')>()
  return { ...real, api: { ...real.api, embed: vi.fn(), chat: vi.fn(), usage: vi.fn() } }
})
// One document is one fragment here; a test can hold or fail a call.
vi.mock('@/rag/compute', () => ({
  compute: {
    countTokens: vi.fn(async (texts: string[]) => texts.map(() => 12)),
    chunk: vi.fn(async (docs: { id: string; text: string }[]) =>
      docs.map((d) => ({ docId: d.id, chunks: [{ index: 0, text: d.text.slice(0, 50), start: 0, end: 50, tokens: 12, overlapPrevChars: 0, overlapNextChars: 0 }] })),
    ),
  },
}))

import { api, ApiError } from '@/api/client'
import { compute } from '@/rag/compute'
import { getCorpus } from '@/data/corpus'
import { t } from '@/i18n'
import { buildIndex, cancelIndexing, currentBuildPlan, docHash, initApp, langSwitchLosesWork, resetKnowledgeBase, retryFailedBatches, setLang, toggleSelect, vectorStore } from './actions'
import { canRun, tokenNeed } from './benchmark'
import { addDocumentsForBenchmark, experimentBlock, prepareExperiment } from './guideExperiment'
import { isStale } from './membership'
import { DEFAULT_SETTINGS, getState, loadPrefsFrom, readSiteLang, setSettings, setState, type BenchmarkRun, type QueryRun } from './store'

const mem = new Map<string, string>()
const memoryStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
}
vi.stubGlobal('localStorage', memoryStorage)

const usage = { requestsUsed: 0, requestLimit: 1000, tokensUsed: 0, tokenLimit: 1_000_000, estimatedCostUsd: 0, codeExpiresAt: null }
const session = {
  sessionRef: 'x', label: null, expiresAt: '', usage,
  capabilities: { provider: 'mock', embeddingModel: 'm', embeddingDimensions: 2, chatModel: 'c', maxEmbeddingBatch: 8, maxEmbeddingInputTokens: 1000, maxContextChunks: 8, maxChatInputTokens: 8000, maxQuestionChars: 1000, maxOutputTokens: { min: 1, max: 1000, default: 500 }, temperature: { min: 0, max: 1, default: 0.2 }, streaming: true },
} as never
const embedOk = (async (texts: string[]) => ({ embeddings: texts.map(() => [1, 0]), model: 'm', dimensions: 2, usage: { inputTokens: 3 }, quota: usage })) as never
const OLD = 'rejestr-reklamacji'
const A = 'proces-04'
const B = 'proces-06'
const indexed = () => Object.keys(getState().index.documents).sort()
const chatRun = (status: 'processing' | 'completed') => ({ id: 'q', origin: 'chat', embed: { status: 'completed' }, search: { status: 'completed' }, context: { status: 'completed' }, generate: { status, mode: 'rag', answer: '' } }) as unknown as QueryRun

beforeAll(() => initApp())
beforeEach(async () => {
  vi.mocked(api.embed).mockReset().mockImplementation(embedOk)
  vi.mocked(api.usage).mockReset().mockImplementation(async () => usage)
  await resetKnowledgeBase()
  setState({ auth: { status: 'active', session, notice: null }, usage, selection: [], settings: { ...DEFAULT_SETTINGS } })
})

async function build(ids: string[]) {
  setState({ selection: ids })
  await buildIndex()
}

describe('unticked documents leave only after the additions are stored', () => {
  it('a build that fails to embed keeps the old knowledge base whole', async () => {
    await build([OLD])
    vi.mocked(api.embed).mockRejectedValue(new ApiError('quota_exceeded', 'no quota'))
    await build([A])
    expect(indexed()).toEqual([OLD])
    expect(getState().job?.status).toBe('partial')
    expect((await vectorStore()!.load()).documents.map((d) => d.docId)).toEqual([OLD])
    // Retry finishes the same build, removal included.
    vi.mocked(api.embed).mockImplementation(embedOk)
    await retryFailedBatches()
    expect(indexed()).toEqual([A])
    expect(getState().job?.status).toBe('done')
  })
  it('a successful build adds and removes; a document ticked again meanwhile stays', async () => {
    await build([OLD, B])
    vi.mocked(api.embed).mockImplementationOnce((async (texts: string[]) => {
      toggleSelect([OLD], true)
      return (embedOk as (t: string[]) => unknown)(texts)
    }) as never)
    await build([A])
    expect(indexed()).toEqual([A, OLD].sort())
  })
  it('a removal that fails after the additions is reported on the build', async () => {
    await build([OLD])
    const spy = vi.spyOn(vectorStore()!, 'removeDocuments').mockRejectedValueOnce(new Error('blocked'))
    await build([A])
    spy.mockRestore()
    expect(getState().job).toMatchObject({ status: 'error' })
    expect(getState().job?.error).toContain('blocked')
    expect(indexed()).toEqual([A, OLD].sort())
  })
})

describe('one build at a time', () => {
  it('a double click on Retry embeds the failed batch once', async () => {
    vi.mocked(api.embed).mockRejectedValueOnce(new ApiError('network', 'offline'))
    await build([A])
    expect(getState().job?.status).toBe('partial')
    vi.mocked(api.embed).mockClear()
    await Promise.all([retryFailedBatches(), retryFailedBatches()])
    expect(vi.mocked(api.embed)).toHaveBeenCalledTimes(1)
    expect(indexed()).toEqual([A])
  })
  it('a build cancelled during the split ends as cancelled, not "running" forever', async () => {
    vi.mocked(compute.chunk).mockImplementationOnce(async (docs) => {
      cancelIndexing()
      return docs.map((d) => ({ docId: d.id, chunks: [] })) as never
    })
    await build([A])
    expect(getState().job?.status).toBe('cancelled')
    expect(vi.mocked(api.embed)).not.toHaveBeenCalled()
  })
  it('the split of a build that was reset does not land in the next build', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    vi.mocked(compute.chunk).mockImplementationOnce(async (docs) => {
      await gate
      return docs.map((d) => ({ docId: d.id, chunks: [{ index: 0, text: 'STALE', start: 0, end: 5, tokens: 1, overlapPrevChars: 0, overlapNextChars: 0 }] })) as never
    })
    const first = build([A])
    await vi.waitFor(() => expect(getState().job?.step).toBe('chunking'))
    await resetKnowledgeBase()
    let releaseEmbed!: () => void
    const embedGate = new Promise<void>((r) => (releaseEmbed = r))
    vi.mocked(api.embed).mockImplementationOnce((async (texts: string[]) => {
      await embedGate
      return (embedOk as (t: string[]) => unknown)(texts)
    }) as never)
    const second = build([B])
    await vi.waitFor(() => expect(getState().job?.step).toBe('embedding'))
    release()
    await first
    expect(getState().job?.status).toBe('running')
    expect(getState().job?.chunking?.chunks.map((c) => c.docId)).toEqual([B])
    releaseEmbed()
    await second
    expect(indexed()).toEqual([B])
  })
})

describe('switching the language', () => {
  it('asks first when only benchmark runs would be lost', () => {
    expect(langSwitchLosesWork()).toBe(false)
    setState((s) => ({ bench: { ...s.bench, runs: [{ id: 'r' } as BenchmarkRun] } }))
    expect(langSwitchLosesWork()).toBe(true)
    setState((s) => ({ bench: { ...s.bench, runs: [], currentRunId: 'r' } }))
    expect(langSwitchLosesWork()).toBe(true)
    setState((s) => ({ bench: { ...s.bench, currentRunId: null } }))
  })
  it('late document hashes of the other language are dropped', async () => {
    // Hashing is held for the English corpus until the app is back in Polish.
    const real = crypto.subtle.digest.bind(crypto.subtle)
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const spy = vi.spyOn(crypto.subtle, 'digest').mockImplementation(async (a, d) => {
      const held = getState().settings.lang === 'en'
      const out = await real(a, d)
      if (held) await gate
      return out
    })
    const toEnglish = setLang('en')
    await vi.waitFor(() => expect(getState().settings.lang).toBe('en'))
    await setLang('pl')
    release()
    await toEnglish
    spy.mockRestore()
    await build([A])
    expect(getState().index.documents[A].docHash).toBe(await docHash(getCorpus('pl').docById[A]))
    expect(isStale(currentBuildPlan(getState()))).toBe(false)
  })
  it('is shared with the labs index and the other labs', async () => {
    await setLang('en')
    expect(readSiteLang()).toBe('en')
    await setLang('pl')
    expect(readSiteLang()).toBe('pl')
  })
  it('starts from the site language only without a saved choice of its own', () => {
    expect(loadPrefsFrom(null, 'en').settings.lang).toBe('en')
    expect(loadPrefsFrom('{broken', 'en').settings.lang).toBe('en')
    expect(loadPrefsFrom(JSON.stringify({ settings: { topK: 5 } }), 'en').settings).toMatchObject({ lang: 'en', topK: 5 })
    expect(loadPrefsFrom(JSON.stringify({ settings: { lang: 'pl' } }), 'en').settings.lang).toBe('pl')
    expect(loadPrefsFrom(null).settings.lang).toBe('pl')
  })
  it('works when storage is blocked or holds something else', async () => {
    mem.set('tech-labs-lang', 'de')
    expect(readSiteLang()).toBeNull()
    const blocked = () => { throw new Error('blocked') }
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked, removeItem: blocked, clear: blocked })
    try {
      expect(readSiteLang()).toBeNull()
      await setLang('en')
      expect(getState().settings.lang).toBe('en')
      await setLang('pl')
    } finally {
      vi.stubGlobal('localStorage', memoryStorage)
    }
  })
})

describe('guide experiments', () => {
  const e = { settings: { chunkSize: 200, overlap: 30, topK: 1 }, add: [A], remove: [OLD], ask: 'q' }
  it('sets the decisions, builds and says the base is ready', async () => {
    await build([OLD])
    expect(await prepareExperiment(e)).toBe(true)
    expect(indexed()).toEqual([A])
    expect(getState().index.meta).toMatchObject({ chunkSize: 200, overlap: 30 })
  })
  it('changes nothing without a code, during a benchmark, a build or an answer', async () => {
    const before = getState().settings
    const blocked = async (why: string) => {
      expect(experimentBlock(getState())).toBe(why)
      expect(await prepareExperiment(e)).toBe(false)
      expect(getState().settings).toBe(before)
      expect(getState().selection).toEqual([])
    }
    setState({ auth: { status: 'browsing', session: null, notice: null } })
    await blocked('no-code')
    setState((s) => ({ auth: { status: 'active', session, notice: null }, bench: { ...s.bench, currentRunId: 'r' } }))
    await blocked('benchmark')
    setState((s) => ({ bench: { ...s.bench, currentRunId: null }, runs: { q: chatRun('processing') } }))
    await blocked('busy')
    setState({ runs: { q: chatRun('completed') } })
    expect(experimentBlock(getState())).toBeNull()
  })
  it('a second click before the job appears does not start a second build', async () => {
    const [first, second] = await Promise.all([prepareExperiment(e), prepareExperiment(e)])
    expect([first, second]).toEqual([true, false])
    expect(vi.mocked(api.embed)).toHaveBeenCalledTimes(1)
  })
  it('a failed build does not ask the question; an old cancelled build does not stop it', async () => {
    vi.mocked(api.embed).mockRejectedValueOnce(new ApiError('network', 'offline'))
    expect(await prepareExperiment(e)).toBe(false)
    expect(await prepareExperiment(e)).toBe(true)
    setState((s) => ({ job: { ...s.job!, status: 'cancelled' } }))
    expect(await prepareExperiment(e)).toBe(true)
  })
})

describe('the token limit of a benchmark run', () => {
  it('refuses a run that cannot fit in the tokens left', async () => {
    await build([A])
    const need = tokenNeed(20, getState())
    expect(need).toBe(20 * (12 + 200) + 500)
    setState({ usage: { ...usage, tokenLimit: need - 1 } })
    expect(canRun()).toMatchObject({ ok: false, reason: 'tokens' })
    setState({ usage: { ...usage, tokenLimit: need } })
    expect(canRun()).toMatchObject({ ok: true })
  })
  it('counts no fragments when a threshold may cut them off', async () => {
    await build([A])
    setSettings({ threshold: 0.9 })
    expect(tokenNeed(1, getState())).toBe(700)
  })
})

describe('the note about documents that are split again', () => {
  it('announces it during the build and says it happened once the build is done', async () => {
    const tx = t().lab.actions
    await build([A, B])
    expect(getState().job?.notes).toEqual([])
    setSettings({ chunkSize: 200, overlap: 30 })
    let during: string[] | undefined
    vi.mocked(compute.chunk).mockImplementationOnce(async (docs) => {
      during = getState().job?.notes
      return docs.map((d) => ({ docId: d.id, chunks: [{ index: 0, text: d.text.slice(0, 20), start: 0, end: 20, tokens: 5, overlapPrevChars: 0, overlapNextChars: 0 }] })) as never
    })
    await build([A, B])
    expect(during).toEqual([tx.settingsChanged(2)])
    expect(getState().job).toMatchObject({ status: 'done', notes: [tx.settingsApplied(2)] })
  })
})

describe('the benchmark adds its missing documents', () => {
  it('ticks and builds them, keeps the others and comes back to the benchmark', async () => {
    await build([A])
    await addDocumentsForBenchmark([B])
    expect(indexed()).toEqual([A, B])
    expect(getState().ui.part).toBe('benchmark')
  })
  it('a build that fails stays on screen', async () => {
    await build([A])
    vi.mocked(api.embed).mockRejectedValue(new ApiError('quota_exceeded', 'no quota'))
    await addDocumentsForBenchmark([B])
    expect(getState().ui.part).toBe('vectors')
  })
})
