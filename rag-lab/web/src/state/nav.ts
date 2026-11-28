/** Navigation between the five parts of the app. */
import type { Dict } from '@/i18n/en'
import { scoreRun } from '@/rag/benchmark'
import { kindLookup } from './kinds'
import { getState, setState, setUi, type AppState, type Part } from './store'

export const PARTS: Part[] = ['case', 'data', 'vectors', 'generator', 'benchmark']

/**
 * Open a part and bring its container back to the top. Already in that part (an action such as a
 * split preview or a build calls goTo too), nothing scrolls: the user keeps their place.
 */
export function goTo(part: Part): void {
  if (getState().ui.part === part) return
  setUi({ part })
  scrollPartToTop()
}

/** Bring the part's scroll container back to the top. */
export function scrollPartToTop(): void {
  if (typeof document === 'undefined') return
  document.querySelector<HTMLElement>('[data-part-scroll]')?.scrollTo({ top: 0 })
}

/**
 * The header's guide button: the guide in the Case part. Students face: from the part's top, where the
 * guide is (unlike goTo it scrolls also when the user is already there; below 1024 px the guide sits
 * above the chat). Tech face: the Guide tab next to the chat. The view itself never changes.
 */
export function openGuide(): void {
  if (getState().settings.view === 'tech') {
    setUi({ part: 'case', caseTechTab: 'guide' })
    return
  }
  setUi({ part: 'case' })
  scrollPartToTop()
}

/** "Full details" of an answer: the Retrieval tab of the Case part (Tech face), showing that answer. */
export function showRunDetails(runId: string): void {
  setState({ activeRunId: runId })
  setUi({ part: 'case', caseTechTab: 'retrieval' })
  // Below 1024 px the details sit under the chat: bring them into view (nothing moves when they are next to it).
  if (typeof document === 'undefined' || typeof requestAnimationFrame === 'undefined') return
  requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-testid="tab-retrieval"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
}

/** The small state mark next to a part in the parts bar: a count with its unit, or the latest benchmark score. */
export type PartMark =
  | { unit: 'documents' | 'fragments' | 'questions'; n: number }
  | { unit: 'passed'; n: number; total: number; partial: boolean }

/** The mark of a part; `null` when there is nothing to count. */
export function partMark(part: Part, s: AppState): PartMark | null {
  if (part === 'benchmark') {
    // Passed out of the active cases in the latest run, 0 included; null before the first run.
    const run = s.bench.runs.at(-1)
    if (!run) return null
    const sum = scoreRun(run.results, kindLookup(run, s), run.caseIds.length, run.totalActive)
    return { unit: 'passed', n: sum.passed, total: sum.totalActive, partial: !sum.full }
  }
  const count = (unit: 'documents' | 'fragments' | 'questions', n: number): PartMark | null => (n ? { unit, n } : null)
  switch (part) {
    case 'data':
      return count('documents', s.selection.length)
    case 'vectors':
      return count('fragments', s.index.chunks.length)
    case 'case':
      return count('questions', s.chat.filter((e) => e.role === 'user').length)
    default:
      return null
  }
}

/** The visible text of a mark and its longer accessible label. */
export function partMarkText(m: PartMark, tx: Dict['shell']['partMarks']): { short: string; long: string } {
  return m.unit === 'passed' ? tx.passed(m.n, m.total, m.partial) : tx[m.unit](m.n)
}

/** Open or close a folder of the Data part (in memory only, not in the stored preferences). */
export function toggleFolder(id: string): void {
  const open = getState().ui.openFolders
  setUi({ openFolders: open.includes(id) ? open.filter((f) => f !== id) : [...open, id] })
}
