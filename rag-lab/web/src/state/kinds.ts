import { BUILT_IN_CASES } from '@/data/benchmark'
import type { CaseKind } from '@/rag/benchmark'
import type { AppState, BenchmarkRun } from './store'

/** The kind of a case in a run: from the run's own record (a case may be deleted later), else from the cases. */
export function kindLookup(run: BenchmarkRun, s: AppState): (caseId: string) => CaseKind {
  const known = new Map<string, CaseKind>([...BUILT_IN_CASES[s.settings.lang], ...s.bench.customCases].map((c) => [c.id, c.kind]))
  return (id) => run.caseInfo?.[id]?.kind ?? known.get(id) ?? 'ordinary'
}
