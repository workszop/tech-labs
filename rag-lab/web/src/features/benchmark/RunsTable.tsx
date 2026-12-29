import { useMemo } from 'react'
import { Download, History } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { downloadRunsCsv } from '@/state/benchmark'
import { getState, useStore } from '@/state/store'
import { useT } from '@/i18n'
import { cn } from '@/lib/utils'
import { SectionCard, fmtDateTime } from '../common'
import { kindLookup } from '@/state/kinds'
import { runSummary } from './verdict'

const TH = 'whitespace-nowrap px-2.5 py-2 text-left font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-muted-foreground'
const TD = 'whitespace-nowrap px-2.5 py-2 tabular-nums'
const COLS = ['time', 'docs', 'chunkSize', 'overlap', 'labels', 'topK', 'threshold', 'temperature', 'maxTokens', 'score', 'status'] as const

/** One row per run, newest first, with its settings and score. A row shows that run in the case table. */
export function RunsTable({ selectedId, onSelect }: { selectedId: string | null; onSelect: (id: string) => void }) {
  const allRuns = useStore((st) => st.bench.runs)
  const lang = useStore((st) => st.settings.lang)
  const customCases = useStore((st) => st.bench.customCases)
  const tech = useStore((st) => st.settings.view === 'tech')
  const dict = useT().lab
  const tx = dict.benchmark
  // Newest first, each with its score; recomputed only when the runs (or the cases behind their kinds) change.
  const runs = useMemo(
    () => [...allRuns].reverse().map((r) => ({ r, sum: runSummary(r.results, kindLookup(r, getState()), r.caseIds.length, r.totalActive) })),
    [allRuns, lang, customCases],
  )
  // Students see the generation settings only when they tell two runs apart: eleven columns do not fit beside the guide.
  const sameGeneration = allRuns.every((r) => r.temperature === allRuns[0].temperature && r.maxTokens === allRuns[0].maxTokens)
  const generation = tech || !sameGeneration
  const cols = COLS.filter((k) => generation || (k !== 'temperature' && k !== 'maxTokens'))
  return (
    <SectionCard
      icon={<History />}
      title={tx.runsTitle}
      data-testid="bench-runs"
      bodyClassName="p-0"
      foot={
        <Button variant="outline" size="sm" className="ml-auto" disabled={runs.length === 0} onClick={downloadRunsCsv} data-testid="bench-export">
          <Download /> {tx.export}
        </Button>
      }
    >
      {runs.length === 0 ? (
        <p className="px-4 py-3 text-[13px] text-muted-foreground">{tx.noRuns}</p>
      ) : (
        // A wide table scrolls inside its own box; the page never scrolls sideways.
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full text-[12.5px]">
            <thead className="border-b border-hairline">
              <tr>
                {cols.map((k) => (
                  <th key={k} scope="col" className={TH}>{tx.runCols[k]}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {runs.map(({ r, sum }) => {
                const selected = r.id === selectedId
                const time = fmtDateTime(r.createdAt)
                return (
                  <tr
                    key={r.id}
                    data-run-id={r.id}
                    data-selected={selected}
                    data-status={r.status}
                    data-partial={!sum.full}
                    className={cn('cursor-pointer transition-colors hover:bg-muted', selected && 'bg-[var(--yellow)]/25')}
                    // A click anywhere on the row picks it; for the keyboard and screen readers the time is the button.
                    onClick={() => onSelect(r.id)}
                  >
                    <th scope="row" className={cn(TD, 'text-left font-normal')}>
                      <button
                        type="button"
                        className="rounded underline decoration-dotted underline-offset-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        aria-pressed={selected}
                        aria-label={tx.selectRun(time)}
                        onClick={(e) => {
                          e.stopPropagation()
                          onSelect(r.id)
                        }}
                        data-testid="bench-run-select"
                      >
                        {time}
                      </button>
                    </th>
                    <td className={TD}>{r.index.docIds.length}</td>
                    <td className={TD}>{r.index.chunkSize ?? '–'}</td>
                    <td className={TD}>{r.index.overlap ?? '–'}</td>
                    <td className={TD}>{dict.chat.labelNames[r.index.labels] ?? r.index.labels}</td>
                    <td className={TD}>{r.topK}</td>
                    <td className={TD}>{r.threshold === null ? dict.vectors.thresholdOff : r.threshold.toFixed(2)}</td>
                    {generation && <td className={TD}>{r.temperature ?? '–'}</td>}
                    {generation && <td className={TD}>{r.maxTokens ?? '–'}</td>}
                    <td className={cn(TD, 'font-semibold')}>
                      {tx.score(sum.passed, sum.done, sum.totalActive)} {!sum.full && r.status !== 'running' && <Badge variant="warn" data-testid="bench-partial">{tx.partialTag}</Badge>}
                    </td>
                    <td className="px-2.5 py-2">
                      <Badge variant={r.status === 'done' ? 'ok' : r.status === 'error' ? 'danger' : r.status === 'running' ? 'warn' : 'default'}>{tx.runStatus[r.status]}</Badge>
                      {r.error && <div className="mt-1 max-w-72 whitespace-normal text-[11.5px] text-danger" data-testid="bench-run-row-error">{r.error}</div>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </SectionCard>
  )
}
