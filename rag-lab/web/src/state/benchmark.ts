/**
 * Benchmark: the cases (built-in and the user's own), the run loop and the export. A run asks every
 * planned case through the real query pipeline (outside the chat), scores it and saves the run after
 * every case, so a reload keeps what was finished.
 */
import { ApiError } from '@/api/client'
import { BUILT_IN_CASES } from '@/data/benchmark'
import { getCorpus } from '@/data/corpus'
import { docFlag } from '@/data/docFlag'
import { t } from '@/i18n'
import { currentLocale, uid } from '@/lib/utils'
import { downloadCsv } from '@/lib/download'
import { scoreAnswer, scoreRetrieval, scoreRun, type BenchmarkCase, type CaseKind, type CaseResult } from '@/rag/benchmark'
import { abortBenchmark, benchmarkSignal, currentBuildPlan, indexSnapshot, runQuery, vectorStore } from './actions'
import { buildRunsCsv } from './benchLog'
import { pruneBenchTraces } from './benchTraces'
import { isStale } from './membership'
import { closeBenchRun, getState, setSettings, setState, setUi, type AppState, type BenchmarkRun, type QueryRun } from './store'

/** Built-in cases of the current language, then the user's own cases of that language. */
export function allCases(s: AppState = getState()): BenchmarkCase[] {
  const lang = s.settings.lang
  return [...BUILT_IN_CASES[lang], ...s.bench.customCases.filter((c) => c.lang === lang)]
}

export function activeCases(s: AppState = getState()): BenchmarkCase[] {
  const off = new Set(s.settings.benchOff)
  return allCases(s).filter((c) => !off.has(c.id))
}

export interface RunFilter {
  kind?: CaseKind
  ids?: string[]
}

/** Active cases narrowed by the filter, in case order. */
export function plannedCases(filter: RunFilter = {}, s: AppState = getState()): BenchmarkCase[] {
  const ids = filter.ids ? new Set(filter.ids) : null
  return activeCases(s).filter((c) => (!filter.kind || c.kind === filter.kind) && (!ids || ids.has(c.id)))
}

/**
 * Planned cases that cannot pass on this knowledge base, because a document they expect is not in it, and those
 * documents in corpus order. Read from the cases themselves, so the user's own cases count too.
 */
export function missingDocuments(cases: BenchmarkCase[], s: AppState = getState()): { cases: number; docIds: string[] } {
  const lacking = cases.map((c) => c.expectedDocIds.filter((id) => !(id in s.index.documents))).filter((ids) => ids.length > 0)
  const ids = new Set(lacking.flat())
  return { cases: lacking.length, docIds: getCorpus(s.settings.lang).documents.map((d) => d.id).filter((id) => ids.has(id)) }
}

/**
 * Requests a run of `n` cases costs: one query embedding and one chat answer per case. A pause for the
 * per-minute limit adds none: the Worker refuses before it charges, and a case refused at the answer
 * stage is asked again with the vector it already has.
 */
export function runCost(n: number): { requests: number } {
  return { requests: 2 * n }
}

/**
 * A cautious estimate of the tokens a run of `n` cases needs: the fragments that go into each context (none are
 * certain when a threshold may cut them off), the instructions, and one full answer, which the Worker reserves
 * before it asks the model. Low on purpose: it stops only a run that would surely break off on the token limit.
 */
export function tokenNeed(n: number, s: AppState): number {
  const chunks = s.index.chunks
  if (n === 0 || chunks.length === 0) return 0
  const average = chunks.reduce((sum, c) => sum + c.tokens, 0) / chunks.length
  const context = s.settings.threshold === null ? Math.min(s.settings.topK, chunks.length) * average : 0
  return Math.round(n * (context + 200) + s.settings.maxTokens)
}

export function canRun(
  filter: RunFilter = {},
  s: AppState = getState(),
): { ok: boolean; reason?: 'no-code' | 'empty-kb' | 'stale-kb' | 'no-cases' | 'quota' | 'tokens' | 'running'; requests: number; left: number | null } {
  const { requests } = runCost(plannedCases(filter, s).length)
  const left = s.usage ? Math.max(0, s.usage.requestLimit - s.usage.requestsUsed) : null
  const no = (reason: NonNullable<ReturnType<typeof canRun>['reason']>) => ({ ok: false, reason, requests, left })
  if (s.bench.currentRunId) return no('running')
  if (!s.auth.session?.capabilities) return no('no-code')
  if (s.index.chunks.length === 0) return no('empty-kb')
  // A benchmark of a database that does not match the decisions on screen would be a lie.
  if (isStale(currentBuildPlan(s))) return no('stale-kb')
  if (requests === 0) return no('no-cases')
  // The session is active here: a quota that cannot be read cannot be shown to cover the run.
  if (left === null || left < requests) return no('quota')
  if (s.usage!.tokenLimit - s.usage!.tokensUsed < tokenNeed(requests / 2, s)) return no('tokens')
  return { ok: true, requests, left }
}

// ---------------------------------------------------------------- run loop

/**
 * The Worker allows a fixed number of requests per minute per session (30 by default) and a full run is
 * two per case. A case refused with `rate_limited` (its query embedding or its answer) is not an error:
 * the run waits the time the Worker gives, then asks the same case again, at most this many times.
 */
export const RATE_WAITS_PER_CASE = 3
/** The wait when the Worker gives no usable time. */
export const RATE_WAIT_DEFAULT_S = 15
/**
 * Will the run pause for the limit? The session does not tell the app the per-minute limit, so no
 * number is promised: more than 15 cases (30 requests, the Worker's default) is announced.
 */
export function pausesForRateLimit(cases: number): boolean {
  return cases > 15
}

function waitSeconds(q: QueryRun): number {
  const s = q.generate.retryAfterSeconds
  return typeof s === 'number' && Number.isFinite(s) && s > 0 ? Math.ceil(s) : RATE_WAIT_DEFAULT_S
}

/** Real elapsed time; resolves false at once when the run is cancelled. */
function pause(ms: number, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve(false)
    const onAbort = () => {
      clearTimeout(timer)
      resolve(false)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve(true)
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

/** A refused attempt is not counted anywhere: its query trace goes. */
function dropTrace(id: string) {
  setState((s) => {
    if (!(id in s.runs)) return {}
    const runs = { ...s.runs }
    delete runs[id]
    return { runs }
  })
}

function setRateWait(w: { runId: string; until: number } | null) {
  setState((s) => ({ bench: { ...s.bench, rateWait: w } }))
}

/** Errors after which further cases would fail the same way (a rate limit would turn the rest into noise). */
function stopsTheRun(code: string | undefined): boolean {
  if (!code) return false
  return code === 'quota_exceeded' || code === 'rate_limited' || new ApiError(code as ApiError['code'], '').isAuthError
}

/** Does the knowledge base still match the one the run started on (and the decisions on screen)? */
function sameIndex(run: BenchmarkRun, s: AppState): boolean {
  return JSON.stringify(indexSnapshot(s)) === JSON.stringify(run.index) && !isStale(currentBuildPlan(s))
}

const isOurs = (runId: string) => getState().bench.runs.some((r) => r.id === runId)

function patchRun(runId: string, fn: (r: BenchmarkRun) => BenchmarkRun): BenchmarkRun | null {
  let next: BenchmarkRun | null = null
  setState((s) => ({ bench: { ...s.bench, runs: s.bench.runs.map((r) => (r.id === runId ? (next = fn(r)) : r)) } }))
  return next
}

/** Run a write to the browser database; a failure is shown in the Benchmark part instead of being lost. */
async function stored(write: (() => Promise<void>) | undefined): Promise<void> {
  if (!write) return
  try {
    await write()
    if (getState().bench.saveError) setState((s) => ({ bench: { ...s.bench, saveError: null } }))
  } catch (e) {
    setState((s) => ({ bench: { ...s.bench, saveError: t().lab.benchmark.saveFailed((e as Error).message) } }))
  }
}

async function save(r: BenchmarkRun | null): Promise<void> {
  // A reset or a language switch removed the run meanwhile: do not write it back.
  if (!r || !isOurs(r.id)) return
  const db = vectorStore()
  await stored(db ? () => db.putBenchRun(r) : undefined)
}

function scoreCase(c: BenchmarkCase, q: QueryRun, runId: string): CaseResult {
  const s = getState()
  const docOf = new Map(s.index.chunks.map((x) => [x.id, x.docId]))
  const ranked = (q.search.ranked ?? []).map((x) => ({ docId: docOf.get(x.chunkId) ?? x.chunkId.split('#')[0], rank: x.rank, score: x.score }))
  const answerText = q.generate.answer
  return {
    caseId: c.id,
    runId,
    status: 'done',
    retrieval: scoreRetrieval({
      expectedDocIds: c.expectedDocIds,
      contextDocIds: (q.context.docs ?? []).map((d) => d.docId),
      ranked,
      indexedDocIds: Object.keys(s.index.documents),
      flagOf: docFlag,
    }),
    answer: scoreAnswer(answerText, c.keyFacts, c.mustNotContain),
    answerText,
    override: null,
    queryRunId: q.id,
  }
}

export async function runBenchmark(filter: RunFilter = {}): Promise<void> {
  const s = getState()
  if (!canRun(filter, s).ok) return
  const cases = plannedCases(filter, s)
  const signal = benchmarkSignal()
  // Recorded with the run and sent with every case: the Generator sliders are not locked during a run.
  const gen = { temperature: s.settings.temperature, maxTokens: s.settings.maxTokens }
  const run: BenchmarkRun = {
    id: uid('bench'),
    createdAt: Date.now(),
    lang: s.settings.lang,
    index: indexSnapshot(s),
    topK: s.settings.topK,
    threshold: s.settings.threshold,
    ...gen,
    caseIds: cases.map((c) => c.id),
    totalActive: activeCases(s).length,
    status: 'running',
    results: [],
    caseInfo: Object.fromEntries(
      cases.map((c) => [c.id, { kind: c.kind, question: c.question, expectedDocTitles: c.expectedDocIds.map((id) => getCorpus(s.settings.lang).docById[id]?.title ?? id) }]),
    ),
  }
  setState((st) => {
    const bench = { ...st.bench, runs: [...st.bench.runs, run], currentRunId: run.id }
    // Traces of older benchmark runs go (their query vectors add up); the chat's runs stay.
    return { bench, runs: pruneBenchTraces({ ...st, bench }) }
  })
  await save(run)
  let end: { status: 'done' | 'cancelled' | 'error'; error?: string } = { status: 'done' }
  for (const c of cases) {
    if (signal.aborted) {
      end = { status: 'cancelled' }
      break
    }
    // Safety net behind the build guard: a run never measures another database than the one it records.
    if (!sameIndex(run, getState())) {
      end = { status: 'error', error: t().lab.benchmark.indexChanged }
      break
    }
    let q = await runQuery(c.question, { ragEnabled: true, compare: false, topK: run.topK, threshold: run.threshold, ...gen, toChat: false, signal })
    if (!isOurs(run.id)) return
    // Refused by the requests-per-minute limit: wait it out and ask the same case again.
    let waits = 0
    let stop: typeof end | null = null
    while (q.generate.errorCode === 'rate_limited' && !signal.aborted && waits < RATE_WAITS_PER_CASE) {
      waits++
      // Refused at the answer stage: the question's vector was already paid for, the retry reuses it.
      const queryVector = q.vector && q.embed.status === 'completed' ? { vector: q.vector, embed: q.embed } : undefined
      dropTrace(q.id)
      setRateWait({ runId: run.id, until: Date.now() + waitSeconds(q) * 1000 })
      const waited = await pause(waitSeconds(q) * 1000, signal)
      if (getState().bench.rateWait?.runId === run.id) setRateWait(null)
      if (!isOurs(run.id)) return
      if (!waited) {
        stop = { status: 'cancelled' }
        break
      }
      if (!sameIndex(run, getState())) {
        stop = { status: 'error', error: t().lab.benchmark.indexChanged }
        break
      }
      q = await runQuery(c.question, { ragEnabled: true, compare: false, topK: run.topK, threshold: run.threshold, ...gen, toChat: false, signal, queryVector })
      if (!isOurs(run.id)) return
    }
    if (stop) {
      end = stop
      break
    }
    // Still refused after the waits: the case and the run end with a message that says so.
    const gaveUp = q.generate.errorCode === 'rate_limited' && waits >= RATE_WAITS_PER_CASE
    if (gaveUp) q = { ...q, generate: { ...q.generate, error: t().lab.benchmark.rateLimitGaveUp(RATE_WAITS_PER_CASE) } }
    // A run that did not finish (its trace vanished mid-answer) has nothing to score: an errored case.
    const unfinished = q.generate.status !== 'completed' && q.generate.status !== 'error'
    const failed = unfinished || q.generate.status === 'error'
    if (signal.aborted && failed) {
      // The case was cut off by the cancel: it is skipped, not failed. (One that finished first keeps its result.)
      end = { status: 'cancelled' }
      break
    }
    const result: CaseResult = failed
      ? { caseId: c.id, runId: run.id, status: 'error', retrieval: null, answer: null, answerText: '', error: unfinished ? t().lab.benchmark.unfinished : q.generate.error, override: null, queryRunId: q.id }
      : scoreCase(c, q, run.id)
    await save(patchRun(run.id, (r) => ({ ...r, results: [...r.results, result] })))
    if (failed && stopsTheRun(q.generate.errorCode)) {
      end = { status: 'error', error: q.generate.error }
      break
    }
  }
  if (!isOurs(run.id)) return
  const closed = patchRun(run.id, (r) => closeBenchRun(r, end.status, end.error))
  setState((st) => ({ bench: { ...st.bench, currentRunId: st.bench.currentRunId === run.id ? null : st.bench.currentRunId } }))
  await save(closed)
}

export function cancelBenchmark(): void {
  abortBenchmark()
}

/** The student's own verdict on a finished case (null takes it back). Cases that did not finish cannot be judged. */
export async function setOverride(runId: string, caseId: string, v: 'pass' | 'fail' | null): Promise<void> {
  const run = getState().bench.runs.find((r) => r.id === runId)
  const res = run?.results.find((r) => r.caseId === caseId)
  if (!res || res.status !== 'done' || res.override === v) return
  await save(patchRun(runId, (r) => ({ ...r, results: r.results.map((x) => (x.caseId === caseId ? { ...x, override: v } : x)) })))
}

// ---------------------------------------------------------------- the user's own cases

/** Add a case (no id) or edit one of the user's own cases; always in the current language. */
export async function saveCase(c: Omit<BenchmarkCase, 'builtIn' | 'lang' | 'id'> & { id?: string }): Promise<void> {
  const s = getState()
  if (c.id && !s.bench.customCases.some((x) => x.id === c.id)) return // built-in or unknown: not editable
  const saved: BenchmarkCase = { ...c, id: c.id ?? uid('case'), lang: s.settings.lang, builtIn: false }
  setState((st) => {
    const list = st.bench.customCases
    const customCases = list.some((x) => x.id === saved.id) ? list.map((x) => (x.id === saved.id ? saved : x)) : [...list, saved]
    return { bench: { ...st.bench, customCases } }
  })
  const db = vectorStore()
  await stored(db ? () => db.putBenchCase(saved) : undefined)
}

/** Delete one of the user's own cases; built-in cases can only be switched off. */
export async function deleteCase(id: string): Promise<void> {
  if (!getState().bench.customCases.some((c) => c.id === id)) return
  setState((s) => ({ bench: { ...s.bench, customCases: s.bench.customCases.filter((c) => c.id !== id), ticked: s.bench.ticked.filter((x) => x !== id) } }))
  if (getState().settings.benchOff.includes(id)) setSettings({ benchOff: getState().settings.benchOff.filter((x) => x !== id) })
  const db = vectorStore()
  await stored(db ? () => db.deleteBenchCase(id) : undefined)
}

/** Tick or untick a case for a run of the ticked cases. */
export function setTicked(id: string, on: boolean): void {
  setState((s) => ({ bench: { ...s.bench, ticked: on ? [...new Set([...s.bench.ticked, id])] : s.bench.ticked.filter((x) => x !== id) } }))
}

/** Full when it ran, by the rule the screens use: every case active at its start planned and finished (a case in error makes it partial even when it ended 'done'). */
const fullAtStart = (r: BenchmarkRun) => r.status === 'done' && scoreRun(r.results, () => 'ordinary', r.caseIds.length, r.totalActive).full

/**
 * The settings of every full run, each different set once (guide step "tests" needs two of them to compare).
 * A run must also have finished every built-in case that is active now: a stored run of an earlier version
 * (4 cases), or one made before a case was switched back on, does not count. A question of the team's own added
 * after a run does not take that run away.
 */
export function fullRunSettings(runs: BenchmarkRun[], s: AppState = getState()): string[] {
  const active = activeCases(s).filter((c) => c.builtIn).map((c) => c.id)
  const full = runs.filter((r) => {
    if (!fullAtStart(r)) return false
    const finished = new Set(r.results.filter((x) => x.status === 'done').map((x) => x.caseId))
    return active.every((id) => finished.has(id))
  })
  return [...new Set(full.map((r) => JSON.stringify([[...r.index.docIds].sort(), r.index.chunkSize, r.index.overlap, r.index.labels, r.topK, r.threshold, r.temperature, r.maxTokens])))]
}

/** Runs that were full when they ran, but none counts today: a built-in question was switched on since. The guide says why it asks again. */
export function hasOutgrownRun(runs: BenchmarkRun[], s: AppState = getState()): boolean {
  return runs.some(fullAtStart) && !hasFullRun(runs, s)
}

export function hasFullRun(runs: BenchmarkRun[], s: AppState = getState()): boolean {
  return fullRunSettings(runs, s).length > 0
}

export function toggleCase(id: string, active: boolean): void {
  const off = getState().settings.benchOff.filter((x) => x !== id)
  setSettings({ benchOff: active ? off : [...off, id] })
}

// ---------------------------------------------------------------- export

/** Download every run of this language as CSV, one row per case result. */
export function downloadRunsCsv(): void {
  const s = getState()
  const tx = t().lab.benchmark
  const csv = buildRunsCsv(s.bench.runs, allCases(s), tx.csv, (k) => t().lab.chat.labelNames[k] ?? k, currentLocale())
  downloadCsv(csv, tx.fileName)
  setUi({ benchExported: true })
}
