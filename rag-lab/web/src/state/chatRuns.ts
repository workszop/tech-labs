/**
 * The chat's own query runs. `state.runs` also holds the traces of benchmark questions; whatever belongs to
 * the chat (its busy state, the guide's progress) reads only the runs asked from the chat.
 */
import type { QueryRun } from './store'

export function chatRuns(runs: Record<string, QueryRun>): QueryRun[] {
  return Object.values(runs).filter((r) => r.origin === 'chat')
}

/** Is a chat question being answered right now (query embedding, answer or comparison answer)? */
export function chatBusy(runs: Record<string, QueryRun>): boolean {
  return chatRuns(runs).some((r) => r.generate.status === 'processing' || r.embed.status === 'processing' || r.baseline?.status === 'processing')
}

/**
 * The chat's runs by id, as the previous object when none of them changed: a benchmark writing its traces
 * meanwhile then re-renders nothing in the chat panel, while every token of a chat answer still does.
 */
export function chatRunsById(runs: Record<string, QueryRun>, prev: Record<string, QueryRun> | null): Record<string, QueryRun> {
  const next: Record<string, QueryRun> = {}
  for (const r of chatRuns(runs)) next[r.id] = r
  if (prev) {
    const keys = Object.keys(next)
    if (keys.length === Object.keys(prev).length && keys.every((k) => prev[k] === next[k])) return prev
  }
  return next
}
