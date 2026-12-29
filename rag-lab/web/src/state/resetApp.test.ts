import 'fake-indexeddb/auto'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/client', async (orig) => {
  const real = await orig<typeof import('@/api/client')>()
  return {
    ...real,
    api: {
      ...real.api,
      embed: vi.fn(),
      chat: vi.fn(),
      usage: vi.fn(async () => null),
    },
  }
})

// The compute worker does not exist in node: token counts and splits are stood in for, and a test can hold one.
vi.mock('@/rag/compute', () => ({
  compute: {
    countTokens: vi.fn(async (texts: string[]) => texts.map((x) => Math.round(x.length / 4))),
    chunk: vi.fn(async (docs: { id: string; text: string }[]) =>
      docs.map((d) => ({ docId: d.id, chunks: [{ index: 0, text: d.text.slice(0, 50), start: 0, end: 50, tokens: 12, overlapPrevChars: 0, overlapNextChars: 0 }] })),
    ),
  },
}))

import { api, ApiError } from '@/api/client'
import { compute } from '@/rag/compute'
import { getCorpus } from '@/data/corpus'
import { type ChunkRecord, type IndexedDocRecord, type IndexMeta } from '@/rag/db'
import { ask, buildIndex, docHash, initApp, previewChunking, resetApp, setLang, vectorStore } from './actions'
import { runBenchmark, saveCase, setTicked, toggleCase } from './benchmark'
import { DEFAULT_SETTINGS, DEFAULT_UI, getState, loadPrefsFrom, setState, type BenchmarkRun, type IndexJob } from './store'

// The tests run in node: a plain in-memory localStorage stands in for the browser's.
const mem = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
})
const PREFS_KEY = 'rag-lab-prefs-v1'

const usage = { requestsUsed: 7, requestLimit: 100, tokensUsed: 1234, tokenLimit: 100000, estimatedCostUsd: 0.01, codeExpiresAt: null }
const session = {
  sessionRef: 'x', label: 'team 1', expiresAt: '', usage,
  capabilities: { provider: 'mock', embeddingModel: 'm', embeddingDimensions: 2, chatModel: 'c', maxEmbeddingBatch: 8, maxEmbeddingInputTokens: 1000, maxContextChunks: 8, maxChatInputTokens: 8000, maxQuestionChars: 1000, maxOutputTokens: { min: 1, max: 1000, default: 500 }, temperature: { min: 0, max: 1, default: 0.2 }, streaming: true },
} as never

const embedOk = async () => ({ embeddings: [[1, 0]], model: 'm', dimensions: 2, usage: { inputTokens: 3 }, quota: usage })
const chatOk = async () => ({ answer: 'ok [1]', prompt: undefined, usage: undefined, finishReason: 'stop', quota: usage })
/** A chat answer that waits until its signal is aborted. */
const chatHangs = ((_req: unknown, _cb: unknown, signal: AbortSignal) =>
  new Promise((_, reject) => signal.addEventListener('abort', () => reject(new ApiError('aborted', 'stopped'))))) as never

const meta: IndexMeta = { key: 'index', model: 'm', dimensions: 2, chunkSize: 400, overlap: 60, labels: 'none', tokenizer: 't', createdAt: 0, updatedAt: 0 }
function chunk(docId: string, vector: number[]): ChunkRecord {
  return {
    id: `${docId}#0`, docId, docTitle: `Doc ${docId}`, folder: 'f', chunkIndex: 0, text: `text ${docId}`, start: 0, end: 10, tokens: 3,
    overlapPrevChars: 0, overlapNextChars: 0, vector: new Float32Array(vector), model: 'm', dimensions: 2, docHash: 'h', createdAt: 0,
  }
}
let docs: IndexedDocRecord[] = []
const chunks = [chunk('proces-04', [1, 0]), chunk('proces-06', [0, 1])]

const job = (id: string): IndexJob => ({
  id, status: 'done', step: 'summary', startedAt: 0, config: { chunkSize: 400, overlap: 60 }, labels: { section: false, meta: false },
  fullRebuild: true, notes: [], selection: { docs: [], totalChars: 0, totalTokens: 0 },
})

/** Everything a team leaves behind after an afternoon in the lab, in the store and in the browser database. */
async function seedWork() {
  const db = vectorStore()!
  await db.replaceDocuments(meta, docs, chunks, true)
  await db.putCached([{ key: 'k1', model: 'm', vector: new Float32Array([1, 0]) }])
  setState({
    auth: { status: 'active', session, notice: null },
    usage,
    settings: { ...DEFAULT_SETTINGS, lang: 'pl', view: 'tech' },
    selection: ['proces-04', 'proces-06'],
    index: { meta, chunks, documents: Object.fromEntries(docs.map((d) => [d.docId, d])) },
    job: job('job-1'),
    preview: job('preview-1'),
    bench: { customCases: [], runs: [], currentRunId: null, ticked: [] },
  })
  // A finished benchmark run and a chat question, through the real actions.
  await runBenchmark({ kind: 'restricted' })
  await ask('Ile dni na odpowiedź?')
  await saveCase({ kind: 'ordinary', question: 'Moje pytanie?', expectedDocIds: ['proces-04'], expectedAnswer: '14 dni.', keyFacts: [['14 dni']], mustNotContain: [] })
  toggleCase('b-ordinary-1', false)
  setTicked(getState().bench.customCases[0].id, true)
  setState((s) => ({
    settings: { ...s.settings, chunkSize: 800, overlap: 120, labelSection: true, labelMeta: true, topK: 5, threshold: 0.4, temperature: 0.9, maxTokens: 900, streaming: false, ragEnabled: false, compareMode: true, colorBy: 'document', showConnections: false, showLabels: true },
    ui: { ...s.ui, part: 'benchmark', caseTechTab: 'guide', openFolders: ['procesy'], mapFocusDoc: 'proces-04', mapFolders: ['procesy'], guideDone: ['sources', 'split'], guideTries: ['size:0'], guideShown: ['size'], splitAnswer: { previewId: 'p', same: true }, guideStep: 4, benchExported: true, learnTopic: 'chunking', accountOpen: true, inspectChunkId: 'proces-04#0', previewDocId: 'proces-04', pipelineNode: 'llm' },
  }))
  // The seed really reached both stores.
  expect(getState().bench.runs).toHaveLength(1)
  expect(getState().chat).toHaveLength(2)
  expect((await db.loadBenchmark()).cases).toHaveLength(1)
  expect((await db.load()).chunks).toHaveLength(2)
}

async function storedBench(): Promise<{ cases: unknown[]; runs: BenchmarkRun[] }> {
  return vectorStore()!.loadBenchmark()
}

beforeAll(async () => {
  await initApp()
  const corpus = getCorpus('pl')
  const rec = async (id: string): Promise<IndexedDocRecord> => ({ docId: id, title: id, folder: 'f', docHash: await docHash(corpus.docById[id]), chunkCount: 1, tokens: 3, indexedAt: 0 })
  docs = [await rec('proces-04'), await rec('proces-06')]
})

beforeEach(() => {
  vi.mocked(compute.countTokens).mockClear()
  vi.mocked(api.embed).mockReset().mockImplementation(embedOk as never)
  vi.mocked(api.chat).mockReset().mockImplementation(chatOk as never)
  vi.mocked(api.usage).mockReset().mockImplementation(async () => usage)
})

describe('resetApp: start the exercise again', () => {
  it('erases the work and the settings, keeps the session, the usage, the language and the view', async () => {
    await seedWork()
    await resetApp()
    const s = getState()
    // Erased
    expect(s.selection).toEqual([])
    expect(s.index).toEqual({ meta: null, chunks: [], documents: {} })
    expect(s.job).toBeNull()
    expect(s.preview).toBeNull()
    expect(s.chat).toEqual([])
    expect(s.runs).toEqual({})
    expect(s.activeRunId).toBeNull()
    expect(s.bench).toMatchObject({ customCases: [], runs: [], currentRunId: null, ticked: [] })
    expect(s.settings).toEqual({ ...DEFAULT_SETTINGS, lang: 'pl', view: 'tech' })
    expect(s.settings.benchOff).toEqual([])
    expect(s.ui).toEqual(DEFAULT_UI)
    // The guide is back at its first step.
    expect(s.ui.guideStep).toBe(0)
    expect(s.ui).toMatchObject({ part: 'case', guideDone: [], guideTries: [], guideShown: [], splitAnswer: null, caseTechTab: 'retrieval', openFolders: [], mapFocusDoc: null, mapFolders: null, accountOpen: false, benchExported: false })
    // Kept
    expect(s.auth).toMatchObject({ status: 'active', session })
    expect(s.usage).toEqual(usage)
    expect(s.settings.view).toBe('tech')
    expect(s.settings.lang).toBe('pl')
  })

  it('leaves nothing in the browser that a reload would bring back', async () => {
    await seedWork()
    await resetApp()
    const db = vectorStore()!
    expect(await db.load()).toEqual({ meta: null, chunks: [], documents: [] })
    expect(await db.getCached(['k1'])).toEqual([undefined])
    expect(await storedBench()).toEqual({ cases: [], runs: [] })
    // A fresh load reads these preferences: defaults with the view and language as they were, no ticks,
    // and the membership marker still set (the old-version migration must not tick documents again).
    const prefs = loadPrefsFrom(localStorage.getItem(PREFS_KEY))
    // The guide is back at step 1 with no ticks after a reload too.
    expect(prefs).toEqual({ settings: { ...DEFAULT_SETTINGS, lang: 'pl', view: 'tech' }, selection: [], selectionIsMembership: true, guide: { step: 0, done: [], tries: [], benchExported: false } })
  })

  it('stores the guide position and its ticks with the preferences, so a reload keeps them', async () => {
    await seedWork()
    expect(loadPrefsFrom(localStorage.getItem(PREFS_KEY)).guide).toEqual({ step: 4, done: ['sources', 'split'], tries: ['size:0'], benchExported: true })
    await resetApp()
    expect(loadPrefsFrom(localStorage.getItem(PREFS_KEY)).guide).toEqual({ step: 0, done: [], tries: [], benchExported: false })
  })

  it('a benchmark run in progress is stopped and never written back', async () => {
    await seedWork()
    vi.mocked(api.chat).mockImplementation(chatHangs)
    // The decisions on screen must match the database for a run to start.
    setState((s) => ({ settings: { ...DEFAULT_SETTINGS, lang: s.settings.lang, view: s.settings.view } }))
    const pending = runBenchmark()
    await vi.waitFor(() => expect(getState().bench.currentRunId).not.toBeNull())
    await vi.waitFor(() => expect(vi.mocked(api.chat)).toHaveBeenCalled())
    await resetApp()
    await pending
    expect(getState().bench).toMatchObject({ runs: [], currentRunId: null })
    expect((await storedBench()).runs).toEqual([])
    expect(getState().runs).toEqual({})
  })

  it('a chat question in flight is stopped and leaves no trace', async () => {
    await seedWork()
    let seen: AbortSignal | null = null
    vi.mocked(api.chat).mockImplementation(((req: unknown, cb: unknown, signal: AbortSignal) => {
      seen = signal
      return (chatHangs as (a: unknown, b: unknown, c: AbortSignal) => Promise<never>)(req, cb, signal)
    }) as never)
    setState((s) => ({ settings: { ...s.settings, ragEnabled: true, compareMode: false } }))
    const pending = ask('pytanie')
    await vi.waitFor(() => expect(seen).not.toBeNull())
    await resetApp()
    await pending
    expect(seen!.aborted).toBe(true)
    expect(getState().chat).toEqual([])
    expect(getState().runs).toEqual({})
  })

  it('works without an access code too', async () => {
    await seedWork()
    setState({ auth: { status: 'browsing', session: null, notice: null }, usage: null })
    await resetApp()
    expect(getState().auth.status).toBe('browsing')
    expect(getState().selection).toEqual([])
    expect(getState().bench.customCases).toEqual([])
  })

  it('a storage failure is reported, not swallowed', async () => {
    await seedWork()
    const spy = vi.spyOn(vectorStore()!, 'clearBenchCases').mockRejectedValueOnce(new Error('blocked'))
    await expect(resetApp()).rejects.toThrow('blocked')
    spy.mockRestore()
    // A retry finishes the job.
    await resetApp()
    expect(await storedBench()).toEqual({ cases: [], runs: [] })
    expect(getState().bench.customCases).toEqual([])
  })

  describe('a reset in the early phase of a build or a split preview', () => {
    /** countTokens that waits until the test lets it go. */
    function holdCountTokens(): () => void {
      let release!: () => void
      const gate = new Promise<void>((r) => (release = r))
      vi.mocked(compute.countTokens).mockImplementationOnce(async (texts: string[]) => {
        await gate
        return texts.map(() => 5)
      })
      return release
    }

    it('a build held at its token count does not come back after the reset', async () => {
      await seedWork()
      setState((s) => ({ settings: { ...DEFAULT_SETTINGS, lang: s.settings.lang, view: s.settings.view }, selection: ['proces-04', 'proces-06', 'rejestr-reklamacji'], ui: { ...s.ui, part: 'data' } }))
      const release = holdCountTokens()
      const pending = buildIndex()
      await vi.waitFor(() => expect(vi.mocked(compute.countTokens)).toHaveBeenCalled())
      await resetApp()
      release()
      await pending
      const s = getState()
      expect(s.job).toBeNull()
      expect(s.preview).toBeNull()
      expect(s.ui.part).toBe('case')
      expect(s.ui.pipelineNode).toBe(DEFAULT_UI.pipelineNode)
      expect(s.ui.guideStep).toBe(0)
    })

    it('a split preview held at its token count does not come back after the reset', async () => {
      await seedWork()
      setState((s) => ({ job: null, preview: null, ui: { ...s.ui, part: 'data' } }))
      const release = holdCountTokens()
      const pending = previewChunking(['proces-04'])
      await vi.waitFor(() => expect(vi.mocked(compute.countTokens)).toHaveBeenCalled())
      await resetApp()
      release()
      await pending
      const s = getState()
      expect(s.preview).toBeNull()
      expect(s.job).toBeNull()
      expect(s.ui.part).toBe('case')
      expect(s.ui.guideDone).toEqual([])
    })

    it('a language switch drops a held preview and a held build too', async () => {
      await seedWork()
      setState((s) => ({ settings: { ...DEFAULT_SETTINGS, lang: 'pl', view: s.settings.view }, selection: ['proces-04', 'proces-06', 'rejestr-reklamacji'], job: null, preview: null, ui: { ...s.ui, part: 'data' } }))
      const releaseBuild = holdCountTokens()
      const build = buildIndex()
      await vi.waitFor(() => expect(vi.mocked(compute.countTokens)).toHaveBeenCalledTimes(1))
      const releasePreview = holdCountTokens()
      const preview = previewChunking(['proces-04'])
      await vi.waitFor(() => expect(vi.mocked(compute.countTokens)).toHaveBeenCalledTimes(2))
      await setLang('en')
      releaseBuild()
      releasePreview()
      await Promise.all([build, preview])
      const s = getState()
      expect(s.job).toBeNull()
      expect(s.preview).toBeNull()
      expect(s.ui.part).toBe('data')
      await setLang('pl')
    })
  })
})
