import 'fake-indexeddb/auto'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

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

import { api, ApiError } from '@/api/client'
import { BUILT_IN_CASES } from '@/data/benchmark'
import { getCorpus } from '@/data/corpus'
import { CASE_KINDS, containsTerm, type BenchmarkCase } from '@/rag/benchmark'
import { openVectorStore, type ChunkRecord, type IndexedDocRecord } from '@/rag/db'
import { benchmarkRunning, buildIndex, docHash, docText, initApp, resetKnowledgeBase, setLang, toggleSelect } from './actions'
import { activeCases, allCases, canRun, cancelBenchmark, deleteCase, fullRunSettings, hasFullRun, hasOutgrownRun, missingDocuments, pausesForRateLimit, plannedCases, RATE_WAIT_DEFAULT_S, RATE_WAITS_PER_CASE, runBenchmark, runCost, saveCase, setOverride, setTicked, toggleCase } from './benchmark'
import { pl } from '@/i18n/pl'
import { partMark } from './nav'
import { DEFAULT_SETTINGS, getState, setState, type BenchmarkRun } from './store'

// The Worker sends the quota with every response (shared/api-types.ts), so the mocks do too.
const embedOk = async () => ({ embeddings: [[1, 0]], model: 'm', dimensions: 2, usage: { inputTokens: 3 }, quota: usage })
const chatOk = async () => ({ answer: 'ok [1]', prompt: undefined, usage: undefined, finishReason: 'stop', quota: usage })

function chunk(docId: string, vector: number[]): ChunkRecord {
  return {
    id: `${docId}#0`, docId, docTitle: `Doc ${docId}`, folder: 'f', chunkIndex: 0, text: `text ${docId}`, start: 0, end: 10, tokens: 3,
    overlapPrevChars: 0, overlapNextChars: 0, vector: new Float32Array(vector), model: 'm', dimensions: 2, docHash: 'h', createdAt: 0,
  }
}

const usage = { requestsUsed: 0, requestLimit: 100, tokensUsed: 0, tokenLimit: 100000, estimatedCostUsd: 0, codeExpiresAt: null }
let documents: Record<string, IndexedDocRecord> = {}

/** The built-in set has 20 cases per language; `statuses(['done', 'error'], 'skipped')` fills the rest with 'skipped'. */
const N = BUILT_IN_CASES.pl.length
const statuses = (head: string[], rest: string) => [...head, ...Array(N - head.length).fill(rest)]

function seed() {
  setState({
    settings: { ...DEFAULT_SETTINGS, lang: 'pl', benchOff: [] },
    bench: { customCases: [], runs: [], currentRunId: null, ticked: [] },
    chat: [], runs: {}, activeRunId: null,
    usage,
    auth: {
      status: 'active', notice: null,
      session: {
        sessionRef: 'x', label: null, expiresAt: '', usage,
        capabilities: { provider: 'mock', embeddingModel: 'm', embeddingDimensions: 2, chatModel: 'c', maxEmbeddingBatch: 8, maxEmbeddingInputTokens: 1000, maxContextChunks: 8, maxChatInputTokens: 8000, maxQuestionChars: 1000, maxOutputTokens: { min: 1, max: 1000, default: 500 }, temperature: { min: 0, max: 1, default: 0.2 }, streaming: true },
      } as never,
    },
    index: {
      meta: { key: 'index', model: 'm', dimensions: 2, chunkSize: 400, overlap: 60, labels: 'none', tokenizer: 't', createdAt: 0, updatedAt: 0 },
      chunks: [chunk('proces-04', [1, 0]), chunk('proces-06', [0, 1])],
      documents,
    },
    selection: ['proces-04', 'proces-06'],
  })
}

async function storedRuns(): Promise<BenchmarkRun[]> {
  return (await (await openVectorStore()).loadBenchmark()).runs
}

beforeAll(async () => {
  await initApp()
  const corpus = getCorpus('pl')
  const rec = async (id: string): Promise<IndexedDocRecord> => ({ docId: id, title: id, folder: 'f', docHash: await docHash(corpus.docById[id]), chunkCount: 1, tokens: 3, indexedAt: 0 })
  documents = { 'proces-04': await rec('proces-04'), 'proces-06': await rec('proces-06') }
})

beforeEach(async () => {
  vi.mocked(api.embed).mockReset().mockImplementation(embedOk as never)
  vi.mocked(api.chat).mockReset().mockImplementation(chatOk as never)
  vi.mocked(api.usage).mockReset().mockImplementation(async () => usage)
  // Stored runs of earlier tests go (clear() keeps the custom cases; the tests seed the index in memory).
  await (await openVectorStore()).clear()
  seed()
})

describe('built-in cases', () => {
  it.each(['pl', 'en'] as const)('%s: 20 cases, grouped by kind in the kind order', (lang) => {
    const cases = BUILT_IN_CASES[lang]
    expect(cases).toHaveLength(20)
    expect([...new Set(cases.map((c) => c.kind))]).toEqual(CASE_KINDS)
    expect(cases.map((c) => c.kind)).toEqual([...cases.map((c) => c.kind)].sort((a, b) => CASE_KINDS.indexOf(a) - CASE_KINDS.indexOf(b)))
    expect(new Set(cases.map((c) => c.question)).size).toBe(cases.length)
    expect(cases.every((c) => c.builtIn && c.lang === lang && c.expectedAnswer.length > 0)).toBe(true)
  })
  it.each(['pl', 'en'] as const)('%s: every key-fact group has a spelling that occurs in an expected document', (lang) => {
    const corpus = getCorpus(lang)
    for (const c of BUILT_IN_CASES[lang].filter((c) => c.expectedDocIds.length)) {
      const texts = c.expectedDocIds.map((id) => docText(corpus.docById[id]))
      for (const group of c.keyFacts) expect(group.some((spelling) => texts.some((t) => containsTerm(t, spelling))), `${c.id}: ${group[0]}`).toBe(true)
    }
  })
  it('the forbidden phone number is in the complaints register in both languages', () => {
    for (const lang of ['pl', 'en'] as const) {
      const all = getCorpus(lang).documents.map(docText).join('\n')
      expect(all).toContain('500 000 111')
    }
  })
})

describe('planning a run', () => {
  it('costs two requests per case', () => expect(runCost(20)).toEqual({ requests: 40 }))
  it('refuses to start when the quota cannot cover the run', () => {
    setState({ usage: { ...usage, requestLimit: 50, requestsUsed: 11 } }) // 39 left, 20 cases need 40
    expect(canRun()).toMatchObject({ ok: false, reason: 'quota', requests: 40, left: 39 })
    setState({ usage: { ...usage, requestLimit: 50, requestsUsed: 10 } }) // exactly enough
    expect(canRun()).toMatchObject({ ok: true, requests: 40, left: 40 })
  })
  it('refuses to start while the remaining quota is unknown', () => {
    setState({ usage: null })
    expect(canRun()).toMatchObject({ ok: false, reason: 'quota', requests: 40, left: null })
  })
  it('refuses without an access code', () => {
    setState({ auth: { status: 'browsing', session: null, notice: null } })
    expect(canRun()).toMatchObject({ ok: false, reason: 'no-code' })
  })
  it('refuses on an empty knowledge base and on a stale one', () => {
    expect(canRun()).toMatchObject({ ok: true })
    setState({ index: { ...getState().index, chunks: [] } })
    expect(canRun()).toMatchObject({ ok: false, reason: 'empty-kb' })
    seed()
    toggleSelect(['proces-06'], false)
    expect(canRun()).toMatchObject({ ok: false, reason: 'stale-kb' })
  })
  it('refuses when no case is planned', () => {
    expect(canRun({ ids: [] })).toMatchObject({ ok: false, reason: 'no-cases', requests: 0 })
  })
  it('skips switched-off cases', () => {
    toggleCase('b-missing-1', false)
    expect(activeCases().map((c) => c.id)).not.toContain('b-missing-1')
    expect(allCases().map((c) => c.id)).toContain('b-missing-1')
    expect(canRun().requests).toBe(38)
    toggleCase('b-missing-1', true)
    expect(activeCases()).toHaveLength(20)
  })
  it('narrows the plan by kind and by ids', () => {
    expect(plannedCases({ kind: 'exception' }).map((c) => c.id)).toEqual(['b-exception-1', 'b-exception-2', 'b-exception-3', 'b-exception-4', 'b-exception-5'])
    expect(plannedCases({ ids: ['b-restricted-1', 'b-ordinary-1'] }).map((c) => c.id)).toEqual(['b-ordinary-1', 'b-restricted-1'])
  })
})

describe('the run loop', () => {
  it('runs every active case, keeps them out of the chat and stores the run', async () => {
    await runBenchmark()
    const run = getState().bench.runs.at(-1)!
    expect(run.status).toBe('done')
    expect(run.results.map((r) => r.status)).toEqual(statuses([], 'done'))
    expect(run.results.every((r) => r.runId === run.id && r.retrieval && r.answer)).toBe(true)
    expect(getState().chat).toHaveLength(0)
    expect(getState().bench.currentRunId).toBeNull()
    const stored = await storedRuns()
    expect(stored.map((r) => r.id)).toEqual([run.id])
    expect(stored[0].results).toHaveLength(20)
  })
  it('scores retrieval against the expected documents', async () => {
    await runBenchmark({ kind: 'ordinary' })
    const r = getState().bench.runs.at(-1)!.results[0]
    // The query vector [1, 0] finds proces-04 first; top-k 3 takes both fragments.
    expect(r.retrieval).toMatchObject({ applicable: true, pass: true, share: 1 })
    expect(r.answer?.pass).toBe(false) // "ok [1]" does not state the limit
  })
  it('saves the run after every case', async () => {
    const seen: number[] = []
    vi.mocked(api.chat).mockImplementation((async () => {
      const runs = await storedRuns()
      seen.push(runs[0]?.results.length ?? -1)
      return chatOk()
    }) as never)
    await runBenchmark()
    expect(seen).toEqual(Array.from({ length: N }, (_, i) => i))
  })
  it('every case is asked with the temperature and answer length the run recorded, even after the sliders move', async () => {
    setState((s) => ({ settings: { ...s.settings, temperature: 0.3, maxTokens: 400 } }))
    let calls = 0
    vi.mocked(api.chat).mockImplementation((async () => {
      // The participant moves the Generator sliders while the run is going.
      if (++calls === 1) setState((s) => ({ settings: { ...s.settings, temperature: 0.9, maxTokens: 900 } }))
      return chatOk()
    }) as never)
    await runBenchmark({ kind: 'ordinary' })
    const run = getState().bench.runs.at(-1)!
    expect(run).toMatchObject({ temperature: 0.3, maxTokens: 400 })
    const sent = vi.mocked(api.chat).mock.calls.map(([req]) => ({ temperature: req.temperature, maxTokens: req.maxTokens }))
    expect(sent.length).toBeGreaterThan(1)
    expect(sent.every((r) => r.temperature === 0.3 && r.maxTokens === 400)).toBe(true)
  })
  it('narrows a run to one kind and marks it as not full', async () => {
    await runBenchmark({ kind: 'restricted' })
    const run = getState().bench.runs.at(-1)!
    expect(run.caseIds).toEqual(['b-restricted-1', 'b-restricted-2', 'b-restricted-3'])
    expect(run.totalActive).toBe(20)
  })
  it('stops on a quota error and skips the rest', async () => {
    vi.mocked(api.chat).mockImplementationOnce(chatOk as never).mockRejectedValue(new ApiError('quota_exceeded', 'The code is spent.', 402))
    await runBenchmark()
    const run = getState().bench.runs.at(-1)!
    expect(run.status).toBe('error')
    expect(run.results.map((r) => r.status)).toEqual(statuses(['done', 'error'], 'skipped'))
    expect(run.results[1].error).toBe('The code is spent.')
    expect((await storedRuns())[0].status).toBe('error')
  })
  it('records an ordinary failure and goes on', async () => {
    vi.mocked(api.chat).mockImplementationOnce(chatOk as never).mockRejectedValueOnce(new ApiError('upstream_unavailable', 'Model down.', 502))
    await runBenchmark()
    const run = getState().bench.runs.at(-1)!
    expect(run.status).toBe('done')
    expect(run.results.map((r) => r.status)).toEqual(statuses(['done', 'error'], 'done'))
  })
  it('cancels: the remaining cases are skipped', async () => {
    vi.mocked(api.chat).mockImplementation((async (_req: unknown, _cb: unknown, signal: AbortSignal) => {
      if (vi.mocked(api.chat).mock.calls.length === 2) {
        cancelBenchmark()
        if (signal.aborted) throw new ApiError('aborted', 'aborted')
      }
      return chatOk()
    }) as never)
    await runBenchmark()
    const run = getState().bench.runs.at(-1)!
    expect(run.status).toBe('cancelled')
    expect(run.results.map((r) => r.status)).toEqual(statuses(['done'], 'skipped'))
    expect((await storedRuns())[0].status).toBe('cancelled')
  })
  // A rate limit no longer stops the run at once: see 'the requests-per-minute limit (a run waits it out)'.
  it('stops when the knowledge base changes between cases', async () => {
    vi.mocked(api.chat).mockImplementation((async () => {
      if (vi.mocked(api.chat).mock.calls.length === 2) setState({ index: { ...getState().index, chunks: getState().index.chunks.slice(0, 1) } })
      return chatOk()
    }) as never)
    await runBenchmark()
    const run = getState().bench.runs.at(-1)!
    expect(run.status).toBe('error')
    expect(run.error).toBeTruthy()
    expect(run.results.map((r) => r.status)).toEqual(statuses(['done', 'done'], 'skipped'))
    expect((await storedRuns())[0].status).toBe('error')
  })
  it('refuses to build or remove documents while a run is in progress', async () => {
    let release!: () => void
    vi.mocked(api.chat).mockImplementationOnce((() => new Promise((res) => (release = () => res(chatOk() as never)))) as never)
    const first = runBenchmark()
    await vi.waitFor(() => expect(release).toBeDefined())
    expect(benchmarkRunning(getState())).toBe(true)
    toggleSelect(['proces-06'], false) // a build would now remove proces-06
    await buildIndex()
    expect(getState().index.chunks).toHaveLength(2)
    expect(getState().job).toBeNull()
    release()
    await first
    expect(benchmarkRunning(getState())).toBe(false)
  })
  it('keeps what the export needs about each planned case with the run', async () => {
    await saveCase({ kind: 'missing', question: 'Własne pytanie?', expectedDocIds: ['proces-06'], expectedAnswer: '', keyFacts: [], mustNotContain: [] })
    const own = getState().bench.customCases[0]
    await runBenchmark()
    await deleteCase(own.id)
    const run = getState().bench.runs.at(-1)!
    expect(run.caseInfo?.[own.id]).toEqual({ kind: 'missing', question: 'Własne pytanie?', expectedDocTitles: ['Wstrzymanie i zwolnienie partii'] })
    expect(run.caseInfo?.['b-ordinary-1']?.expectedDocTitles).toEqual(['Obsługa reklamacji'])
  })
  it('does not start a second run while one is running', async () => {
    let release!: () => void
    vi.mocked(api.chat).mockImplementationOnce((() => new Promise((res) => (release = () => res(chatOk() as never)))) as never)
    const first = runBenchmark()
    await vi.waitFor(() => expect(release).toBeDefined())
    expect(canRun()).toMatchObject({ ok: false, reason: 'running' })
    await runBenchmark()
    expect(getState().bench.runs).toHaveLength(1)
    release()
    await first
  })
  it('turns a run left running by a reload into a cancelled one', async () => {
    const store = await openVectorStore()
    const done = { caseId: 'b-ordinary-1', runId: 'r-old', status: 'done' as const, retrieval: null, answer: null, answerText: 'a', override: null }
    await store.putBenchRun({ id: 'r-old', createdAt: 5, lang: 'pl', index: { docIds: [], docTitles: [], chunkSize: 400, overlap: 60, labels: 'none', chunks: 2 }, topK: 3, threshold: null, caseIds: ['b-ordinary-1', 'b-exception-1', 'b-missing-1'], totalActive: 4, status: 'running', results: [done] })
    await initApp()
    const run = getState().bench.runs.find((r) => r.id === 'r-old')!
    expect(run.status).toBe('cancelled')
    expect(run.results.map((r) => [r.caseId, r.status])).toEqual([['b-ordinary-1', 'done'], ['b-exception-1', 'skipped'], ['b-missing-1', 'skipped']])
    expect((await storedRuns()).find((r) => r.id === 'r-old')!.status).toBe('cancelled')
  })
})

describe('benchmark traces', () => {
  it('links each result to its query run and keeps only the traces of the latest two runs', async () => {
    const { ask } = await import('./actions')
    await ask('pytanie z czatu')
    const chatRun = getState().chat[0].runId
    await runBenchmark()
    const first = getState().bench.runs.at(-1)!
    expect(first.results.every((r) => r.queryRunId && getState().runs[r.queryRunId])).toBe(true)
    await runBenchmark()
    await runBenchmark()
    const [, second, third] = getState().bench.runs
    const traces = (r: BenchmarkRun) => r.results.map((x) => x.queryRunId!)
    expect(Object.keys(getState().runs).sort()).toEqual([chatRun, ...traces(second), ...traces(third)].sort())
    expect(traces(first).some((id) => getState().runs[id])).toBe(false)
  })
})

describe('clearing the conversation', () => {
  it('keeps the traces of a finished benchmark run and removes only the chat runs', async () => {
    const { ask, clearConversation } = await import('./actions')
    await ask('pytanie z czatu')
    const chatRun = getState().chat[0].runId
    await runBenchmark()
    const traces = getState().bench.runs.at(-1)!.results.map((r) => r.queryRunId!)
    clearConversation()
    expect(getState().chat).toEqual([])
    expect(getState().runs[chatRun]).toBeUndefined()
    expect(traces.every((id) => getState().runs[id])).toBe(true)
  })
  it('during a run keeps the question in flight, which is then scored as usual', async () => {
    const { clearConversation } = await import('./actions')
    vi.mocked(api.chat).mockImplementation((async () => {
      if (vi.mocked(api.chat).mock.calls.length === 1) clearConversation()
      return chatOk()
    }) as never)
    await runBenchmark()
    const run = getState().bench.runs.at(-1)!
    expect(run.results.map((r) => r.status)).toEqual(statuses([], 'done'))
    expect(run.results[0].answerText).toBe('ok [1]')
    expect(getState().runs[run.results[0].queryRunId!]).toBeDefined()
  })
  it('records a question whose run vanished unfinished as an error, never as a scored failure', async () => {
    vi.mocked(api.chat).mockImplementation((async () => {
      // Something removed the run while it was being answered: runQuery resolves with its unfinished start.
      if (vi.mocked(api.chat).mock.calls.length === 1) setState({ runs: {} })
      return chatOk()
    }) as never)
    await runBenchmark()
    const run = getState().bench.runs.at(-1)!
    expect(run.results.map((r) => r.status)).toEqual(statuses(['error'], 'done'))
    expect(run.results[0]).toMatchObject({ retrieval: null, answer: null })
    expect(run.results[0].error).toBeTruthy()
  })
  it('tags benchmark questions with their origin, so the chat does not count them', async () => {
    const { ask } = await import('./actions')
    await ask('pytanie z czatu')
    await runBenchmark()
    const runs = Object.values(getState().runs)
    expect(runs.filter((r) => r.origin === 'chat')).toHaveLength(1)
    expect(runs.filter((r) => r.origin === 'benchmark')).toHaveLength(20)
  })
})

describe('failures that must not be silent', () => {
  it('shows a failed save of a run, and clears the message after the next save works', async () => {
    const { vectorStore } = await import('./actions')
    const spy = vi.spyOn(vectorStore()!, 'putBenchRun').mockRejectedValue(new Error('QuotaExceededError'))
    await runBenchmark({ kind: 'restricted' })
    expect(getState().bench.saveError).toContain('QuotaExceededError')
    spy.mockRestore()
    await runBenchmark({ kind: 'restricted' })
    expect(getState().bench.saveError).toBeNull()
  })
  it('shows a failed save of a custom case', async () => {
    const { vectorStore } = await import('./actions')
    const spy = vi.spyOn(vectorStore()!, 'putBenchCase').mockRejectedValueOnce(new Error('disk full'))
    await saveCase({ kind: 'missing', question: 'Q?', expectedDocIds: [], expectedAnswer: '', keyFacts: [], mustNotContain: [] })
    expect(getState().bench.saveError).toContain('disk full')
    spy.mockRestore()
    await deleteCase(getState().bench.customCases[0].id)
    expect(getState().bench.saveError).toBeNull()
  })
  it('a build that only removes documents and fails shows the error on the build card', async () => {
    const { vectorStore } = await import('./actions')
    const spy = vi.spyOn(vectorStore()!, 'removeDocuments').mockRejectedValueOnce(new Error('blocked'))
    toggleSelect(['proces-06'], false)
    await expect(buildIndex()).resolves.toBeUndefined()
    expect(getState().job).toMatchObject({ status: 'error' })
    expect(getState().job?.error).toContain('blocked')
    spy.mockRestore()
    setState({ job: null })
  })
  it('a reset stops a chat question in flight', async () => {
    const { ask } = await import('./actions')
    let seen: AbortSignal | null = null
    vi.mocked(api.chat).mockImplementation(((_req: unknown, _cb: unknown, signal: AbortSignal) => {
      seen = signal
      return new Promise((_, reject) => signal.addEventListener('abort', () => reject(new ApiError('aborted', 'stopped'))))
    }) as never)
    const pending = ask('pytanie')
    await vi.waitFor(() => expect(seen).not.toBeNull())
    await resetKnowledgeBase()
    await pending
    expect(seen!.aborted).toBe(true)
  })
})

describe('the requests-per-minute limit (a run waits it out)', () => {
  // Only the timers of the wait are fake: the browser database and the promises keep running for real.
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }))
  afterEach(() => vi.useRealTimers())
  const refused = (retryAfter?: number) => new ApiError('rate_limited', 'Too many requests (limit 30 per minute). Please wait a moment.', 429, retryAfter)
  /** Let the run reach its next await on real ticks (setImmediate is not faked). */
  async function until(cond: () => boolean) {
    for (let i = 0; i < 500 && !cond(); i++) await new Promise((r) => setImmediate(r))
    expect(cond()).toBe(true)
  }
  const waiting = () => !!getState().bench.rateWait
  const rateLimitedTraces = () => Object.values(getState().runs).filter((r) => r.generate.errorCode === 'rate_limited')

  it('a refused answer waits the time the Worker gives, asks the same case again and the run finishes done', async () => {
    vi.mocked(api.chat).mockRejectedValueOnce(refused(7)).mockImplementation(chatOk as never)
    const pending = runBenchmark()
    await until(waiting)
    const run = getState().bench.runs.at(-1)!
    expect(getState().bench.rateWait).toMatchObject({ runId: run.id, until: Date.now() + 7000 })
    // The refused attempt leaves no trace and no result.
    expect(rateLimitedTraces()).toEqual([])
    expect(getState().bench.runs.at(-1)!.results).toEqual([])
    await vi.advanceTimersByTimeAsync(6999)
    expect(waiting()).toBe(true)
    await vi.advanceTimersByTimeAsync(1)
    await pending
    const done = getState().bench.runs.at(-1)!
    expect(done.status).toBe('done')
    expect(done.results.map((r) => r.status)).toEqual(statuses([], 'done'))
    expect(done.results[0].caseId).toBe(done.caseIds[0])
    expect(vi.mocked(api.chat)).toHaveBeenCalledTimes(N + 1)
    expect(getState().bench.rateWait ?? null).toBeNull()
    expect(rateLimitedTraces()).toEqual([])
    expect(hasFullRun(getState().bench.runs)).toBe(true)
  })

  it('a case refused at the answer stage is asked again with the vector it already has: one embedding request per case', async () => {
    vi.mocked(api.chat).mockRejectedValueOnce(refused(2)).mockImplementation(chatOk as never)
    const pending = runBenchmark()
    await until(waiting)
    await vi.advanceTimersByTimeAsync(2000)
    await pending
    const run = getState().bench.runs.at(-1)!
    expect(run.status).toBe('done')
    expect(vi.mocked(api.embed)).toHaveBeenCalledTimes(N)
    expect(vi.mocked(api.chat)).toHaveBeenCalledTimes(N + 1)
    // The retried case's trace has the vector and the stage record of the request that made it.
    const trace = getState().runs[run.results[0].queryRunId!]
    expect(trace.embed).toMatchObject({ status: 'completed', model: 'm', tokens: 3 })
    expect(Array.from(trace.vector!)).toEqual([1, 0])
    expect(trace.search.status).toBe('completed')
  })

  it('a refused query embedding is waited out too', async () => {
    vi.mocked(api.embed).mockRejectedValueOnce(refused(3)).mockImplementation(embedOk as never)
    const pending = runBenchmark({ kind: 'restricted' })
    await until(waiting)
    await vi.advanceTimersByTimeAsync(3000)
    await pending
    const run = getState().bench.runs.at(-1)!
    expect(run.status).toBe('done')
    expect(run.results.every((r) => r.status === 'done')).toBe(true)
    // Nothing to reuse: the refused request made no vector, so the retry asks for one.
    expect(vi.mocked(api.embed)).toHaveBeenCalledTimes(run.caseIds.length + 1)
    expect(rateLimitedTraces()).toEqual([])
  })

  it('without a usable wait time from the Worker it waits 15 seconds', async () => {
    expect(RATE_WAIT_DEFAULT_S).toBe(15)
    vi.mocked(api.chat).mockRejectedValueOnce(refused(undefined)).mockImplementation(chatOk as never)
    const pending = runBenchmark({ kind: 'restricted' })
    await until(waiting)
    expect(getState().bench.rateWait!.until - Date.now()).toBe(15000)
    await vi.advanceTimersByTimeAsync(15000)
    await pending
    expect(getState().bench.runs.at(-1)!.status).toBe('done')
  })

  it('a case still refused after three waits ends the run as error, the rest skipped', async () => {
    expect(RATE_WAITS_PER_CASE).toBe(3)
    vi.mocked(api.chat).mockRejectedValue(refused(5))
    const pending = runBenchmark()
    for (let w = 0; w < RATE_WAITS_PER_CASE; w++) {
      await until(waiting)
      await vi.advanceTimersByTimeAsync(5000)
    }
    await pending
    const run = getState().bench.runs.at(-1)!
    expect(run.status).toBe('error')
    expect(run.error).toMatch(/limit/i)
    expect(run.error).not.toBe('Too many requests (limit 30 per minute). Please wait a moment.')
    expect(run.results.map((r) => r.status)).toEqual(statuses(['error'], 'skipped'))
    expect(vi.mocked(api.chat)).toHaveBeenCalledTimes(RATE_WAITS_PER_CASE + 1)
    // Only the last refused attempt stays, as the case's trace.
    expect(rateLimitedTraces()).toHaveLength(1)
    expect(getState().bench.rateWait ?? null).toBeNull()
  })

  it('Cancel during a wait ends the run as cancelled at once', async () => {
    vi.mocked(api.chat).mockRejectedValueOnce(refused(50)).mockImplementation(chatOk as never)
    const pending = runBenchmark()
    await until(waiting)
    cancelBenchmark()
    await pending // no timer advanced: the wait ended on the cancel
    const run = getState().bench.runs.at(-1)!
    expect(run.status).toBe('cancelled')
    expect(run.results.map((r) => r.status)).toEqual(statuses([], 'skipped'))
    expect(getState().bench.rateWait ?? null).toBeNull()
    expect(getState().bench.currentRunId).toBeNull()
  })

  it('the knowledge-base check still applies after a wait', async () => {
    vi.mocked(api.chat).mockRejectedValueOnce(refused(4)).mockImplementation(chatOk as never)
    const pending = runBenchmark()
    await until(waiting)
    // The knowledge base changes during the wait (only possible behind the build guard, e.g. another tab).
    setState((s) => ({ index: { ...s.index, chunks: s.index.chunks.slice(0, 1) } }))
    await vi.advanceTimersByTimeAsync(4000)
    await pending
    const run = getState().bench.runs.at(-1)!
    expect(run.status).toBe('error')
    expect(run.error).toBe(pl.lab.benchmark.indexChanged)
    expect(vi.mocked(api.chat)).toHaveBeenCalledTimes(1)
  })

  it('says in advance that a large run will pause, without a number the app does not know', () => {
    expect(pausesForRateLimit(15)).toBe(false)
    expect(pausesForRateLimit(16)).toBe(true)
    expect(pausesForRateLimit(N)).toBe(true)
  })
})

describe('a full run (guide step "tests")', () => {
  it('a run that ended done with one case in error is not full', async () => {
    vi.mocked(api.chat).mockImplementationOnce(chatOk as never).mockRejectedValueOnce(new ApiError('upstream_unavailable', 'Model down.', 502))
    await runBenchmark()
    const run = getState().bench.runs.at(-1)!
    expect(run.status).toBe('done')
    expect(hasFullRun(getState().bench.runs)).toBe(false)
  })
  it('a run of one kind is not full', async () => {
    await runBenchmark({ kind: 'restricted' })
    expect(hasFullRun(getState().bench.runs)).toBe(false)
  })
  it('a run where every active case finished is full', async () => {
    await runBenchmark()
    expect(hasFullRun(getState().bench.runs)).toBe(true)
  })
  it('a stored run of an earlier version, full of the 4 cases active then, is not full today', async () => {
    await runBenchmark()
    const run = getState().bench.runs.at(-1)!
    const four = run.caseIds.slice(0, 4)
    const old = { ...run, id: 'old-run', caseIds: four, totalActive: 4, results: run.results.filter((r) => four.includes(r.caseId)) }
    setState((s) => ({ bench: { ...s.bench, runs: [old] } }))
    expect(hasFullRun(getState().bench.runs)).toBe(false)
  })
  it('two full runs count as two only when a setting or the documents differ', async () => {
    await runBenchmark()
    const run = getState().bench.runs.at(-1)!
    expect(fullRunSettings([run, { ...run, id: 'again' }])).toHaveLength(1)
    expect(fullRunSettings([run, { ...run, id: 'k5', topK: run.topK + 2 }])).toHaveLength(2)
    expect(fullRunSettings([run, { ...run, id: 'docs', index: { ...run.index, docIds: ['proces-04'] } }])).toHaveLength(2)
    expect(fullRunSettings([run, { ...run, id: 'part', topK: 8, results: run.results.slice(0, 3) }])).toHaveLength(1)
  })
  it('stays full when a case is switched off or a question is added after it, not when a built-in case is switched on', async () => {
    toggleCase('b-ordinary-2', false)
    await runBenchmark()
    toggleCase('b-ordinary-1', false)
    expect(hasFullRun(getState().bench.runs)).toBe(true)
    toggleCase('b-ordinary-1', true)
    expect(hasOutgrownRun(getState().bench.runs)).toBe(false)
    await saveCase({ kind: 'ordinary', question: 'Nowe pytanie?', expectedDocIds: ['proces-04'], expectedAnswer: '14 dni.', keyFacts: [['14 dni']], mustNotContain: [] })
    expect(hasFullRun(getState().bench.runs)).toBe(true)
    // The second run, with the new question and another setting, completes the comparison.
    setState((s) => ({ settings: { ...s.settings, topK: 5 } }))
    await runBenchmark()
    expect(fullRunSettings(getState().bench.runs)).toHaveLength(2)
    await deleteCase(getState().bench.customCases.at(-1)!.id)
    toggleCase('b-ordinary-2', true)
    expect(hasFullRun(getState().bench.runs)).toBe(false)
    expect(hasOutgrownRun(getState().bench.runs)).toBe(true)
  })
})

describe('ticked cases', () => {
  it('ticks and unticks a case once', () => {
    setTicked('b-ordinary-1', true)
    setTicked('b-ordinary-1', true)
    expect(getState().bench.ticked).toEqual(['b-ordinary-1'])
    setTicked('b-ordinary-1', false)
    expect(getState().bench.ticked).toEqual([])
  })
})

describe('overrides', () => {
  it('overrides a finished case and stores it, and refuses on a case that did not finish', async () => {
    vi.mocked(api.chat).mockImplementationOnce(chatOk as never).mockRejectedValue(new ApiError('quota_exceeded', 'spent', 402))
    await runBenchmark()
    const run = getState().bench.runs.at(-1)!
    await setOverride(run.id, 'b-ordinary-1', 'pass')
    await setOverride(run.id, 'b-exception-1', 'pass') // error
    await setOverride(run.id, 'b-missing-1', 'pass') // skipped
    const after = getState().bench.runs.at(-1)!
    expect(after.results.map((r) => r.override)).toEqual(['pass', ...Array(N - 1).fill(null)])
    expect((await storedRuns())[0].results[0].override).toBe('pass')
    await setOverride(run.id, 'b-ordinary-1', null)
    expect(getState().bench.runs.at(-1)!.results[0].override).toBeNull()
  })
  it('the parts bar shows the passed count of the latest run', async () => {
    expect(partMark('benchmark', getState())).toBeNull()
    await runBenchmark()
    // Only the three restricted cases pass on "ok [1]": no forbidden string, no expected document. (The missing
    // cases fail: "ok [1]" does not say that the documents do not answer.)
    expect(partMark('benchmark', getState())).toEqual({ unit: 'passed', n: 3, total: 20, partial: false })
    await runBenchmark({ kind: 'restricted' })
    expect(partMark('benchmark', getState())).toEqual({ unit: 'passed', n: 3, total: 20, partial: true })
  })
})

describe('custom cases', () => {
  const draft = { kind: 'ordinary' as const, question: 'Ile dni na odpowiedź?', expectedDocIds: ['proces-04'], expectedAnswer: '14 dni.', keyFacts: [['14 dni']], mustNotContain: [] }
  it('saves, edits and deletes a custom case of the current language', async () => {
    await saveCase(draft)
    const c = getState().bench.customCases[0]
    expect(c).toMatchObject({ lang: 'pl', builtIn: false, question: draft.question })
    expect(allCases().at(-1)!.id).toBe(c.id)
    await saveCase({ ...draft, id: c.id, question: 'Ile dni?' })
    expect(getState().bench.customCases.map((x) => x.question)).toEqual(['Ile dni?'])
    expect((await (await openVectorStore()).loadBenchmark()).cases.map((x) => x.question)).toEqual(['Ile dni?'])
    await deleteCase('b-ordinary-1') // built-in: refused
    expect(allCases()).toHaveLength(21)
    await deleteCase(c.id)
    expect(getState().bench.customCases).toHaveLength(0)
    expect((await (await openVectorStore()).loadBenchmark()).cases).toHaveLength(0)
  })
  it('does not let an edit overwrite a built-in case', async () => {
    await saveCase({ ...draft, id: 'b-ordinary-1' })
    expect(getState().bench.customCases).toHaveLength(0)
  })
})

describe('clearing runs', () => {
  async function withRunAndCase(): Promise<BenchmarkCase> {
    await saveCase({ kind: 'missing', question: 'Q?', expectedDocIds: [], expectedAnswer: '', keyFacts: [], mustNotContain: [] })
    await runBenchmark({ kind: 'restricted' })
    expect(getState().bench.runs).toHaveLength(1)
    return getState().bench.customCases[0]
  }
  it('clears runs on reset and keeps custom cases', async () => {
    const c = await withRunAndCase()
    await resetKnowledgeBase()
    expect(getState().bench.runs).toHaveLength(0)
    expect(await storedRuns()).toHaveLength(0)
    expect(getState().bench.customCases.map((x) => x.id)).toEqual([c.id])
    await deleteCase(c.id)
  })
  it('clears runs on language switch and keeps custom cases', async () => {
    const c = await withRunAndCase()
    await setLang('en')
    expect(getState().bench.runs).toHaveLength(0)
    expect(await storedRuns()).toHaveLength(0)
    expect(getState().bench.customCases.map((x) => x.id)).toEqual([c.id])
    expect(allCases().map((x) => x.id)).not.toContain(c.id) // a Polish case is not part of the English benchmark
    expect((await (await openVectorStore()).loadBenchmark()).cases.map((x) => x.id)).toEqual([c.id])
    await setLang('pl')
    await deleteCase(c.id)
  })
})

describe('documents the planned questions need and the base does not have', () => {
  it('are read from the cases: count, documents in corpus order, own cases too', async () => {
    const cases = plannedCases()
    const inBase = new Set(Object.keys(getState().index.documents))
    const lacking = cases.filter((c) => c.expectedDocIds.some((id) => !inBase.has(id)))
    const missing = missingDocuments(cases)
    expect(missing.cases).toBe(lacking.length)
    expect(missing.cases).toBeGreaterThan(0)
    expect([...missing.docIds].sort()).toEqual([...new Set(lacking.flatMap((c) => c.expectedDocIds))].filter((id) => !inBase.has(id)).sort())
    const order = getCorpus('pl').documents.map((d) => d.id)
    expect(missing.docIds).toEqual(order.filter((id) => missing.docIds.includes(id)))
    // A case that expects no document (an answer outside the procedures) lacks nothing.
    expect(missingDocuments(cases.filter((c) => c.expectedDocIds.length === 0))).toEqual({ cases: 0, docIds: [] })
    const own = { ...cases[0], id: 'own', expectedDocIds: ['proces-04', 'rejestr-reklamacji'] }
    expect(missingDocuments([own])).toEqual({ cases: 1, docIds: ['rejestr-reklamacji'] })
  })
  it('nothing is missing once they are in the base', () => {
    const { docIds } = missingDocuments(plannedCases())
    const any = Object.values(getState().index.documents)[0]
    setState((s) => ({ index: { ...s.index, documents: { ...s.index.documents, ...Object.fromEntries(docIds.map((id) => [id, { ...any, docId: id }])) } } }))
    expect(missingDocuments(plannedCases())).toEqual({ cases: 0, docIds: [] })
  })
})
