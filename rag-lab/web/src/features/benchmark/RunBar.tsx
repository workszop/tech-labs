import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, FilePlus2, Loader2, Play, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CASE_KINDS, type CaseKind } from '@/rag/benchmark'
import { canRun, cancelBenchmark, missingDocuments, pausesForRateLimit, plannedCases, runBenchmark, type RunFilter } from '@/state/benchmark'
import { addDocumentsForBenchmark, experimentBlock } from '@/state/guideExperiment'
import { goTo } from '@/state/nav'
import { useStore, type AppState } from '@/state/store'
import { useT } from '@/i18n'
import { useCorpus } from '@/data/corpus'
import { Alert, SEG, SectionCard, segItem } from '../common'
import { clockFor, secondsLeft, type Clock } from './countdown'

const runningRun = (st: AppState) => (st.bench.currentRunId ? st.bench.runs.find((r) => r.id === st.bench.currentRunId) : undefined)

type Scope = 'all' | 'kind' | 'ticked'
const SCOPES: Scope[] = ['all', 'kind', 'ticked']

/** Seconds left until `until`, re-rendered every second from the real clock; null without a wait. */
function useSecondsLeft(until: number | null): number | null {
  const [stored, setStored] = useState<Clock>(() => ({ until, now: Date.now() }))
  // A new deadline is read in the render where it arrives (React re-renders before painting).
  const clock = clockFor(stored, until, Date.now)
  if (clock !== stored) setStored(clock)
  useEffect(() => {
    if (until === null) return
    const id = setInterval(() => setStored({ until, now: Date.now() }), 1000)
    return () => clearInterval(id)
  }, [until])
  return secondsLeft(clock.until, clock.now)
}

/** Scope, cost and the run button; while a run is in progress, its progress and a stop button. */
export function RunBar({ onStart }: { onStart: () => void }) {
  const tx = useT().lab.benchmark
  const [scope, setScope] = useState<Scope>('all')
  const [kind, setKind] = useState<CaseKind>('ordinary')
  const ticked = useStore((st) => st.bench.ticked)
  const filter: RunFilter = scope === 'kind' ? { kind } : scope === 'ticked' ? { ids: ticked } : {}
  // Selected as one string, so the bar re-renders only when the check itself changes (not on every token).
  const checkKey = useStore((st) => {
    const c = canRun(filter, st)
    return JSON.stringify([c.ok, c.reason ?? null, c.requests, c.left, plannedCases(filter, st).length])
  })
  const [ok, reason, requests, left, cases] = JSON.parse(checkKey) as [boolean, ReturnType<typeof canRun>['reason'] | null, number, number | null, number]
  const check = { ok, reason: reason ?? undefined, requests, left }
  // Questions that cannot pass on this base, known before the run. An empty base has its own message.
  const missingKey = useStore((st) => (st.index.chunks.length ? JSON.stringify(missingDocuments(plannedCases(filter, st), st)) : null))
  const missing = missingKey ? (JSON.parse(missingKey) as ReturnType<typeof missingDocuments>) : null
  const block = useStore(experimentBlock)
  const { docById } = useCorpus()
  const done = useStore((st) => runningRun(st)?.results.length ?? null)
  const total = useStore((st) => runningRun(st)?.caseIds.length ?? null)
  const current = done !== null && total !== null ? { done, total } : null
  const waitUntil = useStore((st) => (st.bench.rateWait && st.bench.rateWait.runId === st.bench.currentRunId ? st.bench.rateWait.until : null))
  const waitLeft = useSecondsLeft(waitUntil)
  // For screen readers: one line when a pause starts, with its rough length, not the ticking number.
  // The region is always in the page, so a change of its text is announced.
  const pauseNote = useMemo(() => (waitUntil === null ? '' : tx.ratePauseStarted(secondsLeft(waitUntil, Date.now()) ?? 0)), [waitUntil, tx])
  return (
    <SectionCard as="h2" icon={<Play />} title={tx.runBarTitle} data-testid="bench-runbar" data-scope={scope}>
      <div className="sr-only" role="status" data-testid="bench-rate-status">{pauseNote}</div>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className={SEG} role="group" aria-label={tx.scopeAria}>
            {SCOPES.map((sc) => (
              <button key={sc} type="button" aria-pressed={scope === sc} className={segItem(scope === sc)} onClick={() => setScope(sc)} disabled={!!current} data-scope-option={sc}>
                {tx.scope[sc]}
              </button>
            ))}
          </div>
          {scope === 'kind' && (
            <div className={SEG} role="group" aria-label={tx.kindAria}>
              {CASE_KINDS.map((k) => (
                <button key={k} type="button" aria-pressed={kind === k} className={segItem(kind === k)} onClick={() => setKind(k)} disabled={!!current} data-kind-option={k}>
                  {tx.kinds[k]}
                </button>
              ))}
            </div>
          )}
        </div>
        {current ? (
          <div className="flex flex-wrap items-center gap-3" data-testid="bench-progress">
            <span className="flex items-center gap-2 text-[13px]">
              <Loader2 className="size-4 animate-spin" /> {tx.progress(current.done, current.total)}
            </span>
            <Button variant="outline" size="sm" onClick={cancelBenchmark} data-testid="bench-cancel">
              <Square /> {tx.cancel}
            </Button>
            {waitLeft !== null && (
              <p className="basis-full text-[12.5px] text-[var(--ink-2)]" data-testid="bench-rate-wait">
                {tx.rateWait(waitLeft)}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {missing && missing.cases > 0 && (
              <Alert
                tone="warn"
                title={tx.missingTitle}
              >
                <span data-testid="bench-missing" data-cases={missing.cases} data-docs={missing.docIds.length}>
                  {tx.missing(missing.cases, cases, missing.docIds.map((id) => docById[id]?.title ?? id))} {tx.missingDecide}
                </span>
                <Button variant="outline" size="xs" className="mt-2 flex" disabled={block !== null} onClick={() => void addDocumentsForBenchmark(missing.docIds)} data-testid="bench-add-missing">
                  <FilePlus2 /> {tx.addMissing(missing.docIds.length)}
                </Button>
              </Alert>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="accent"
                size="sm"
                disabled={!check.ok}
                data-testid="bench-run"
                onClick={() => {
                  onStart()
                  void runBenchmark(filter)
                }}
              >
                <Play /> {tx.run}
              </Button>
              <span className="font-mono text-[12px] text-[var(--ink-2)]" data-testid="bench-cost">{tx.cost(cases, check.requests, check.left)}</span>
              {pausesForRateLimit(cases) && <span className="text-[12px] text-muted-foreground" data-testid="bench-rate-note">{tx.ratePause}</span>}
            </div>
            {!check.ok && check.reason && (
              <div className="flex flex-wrap items-center gap-2" data-testid="bench-reason" data-reason={check.reason}>
                <p className="text-[12.5px] text-muted-foreground">{check.reason === 'quota' && check.left === null ? tx.quotaUnknown : tx.reasons[check.reason]}</p>
                {(check.reason === 'stale-kb' || check.reason === 'empty-kb') && (
                  <Button variant="outline" size="xs" onClick={() => goTo('vectors')}>
                    {tx.goToVectors} <ArrowRight />
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </SectionCard>
  )
}
