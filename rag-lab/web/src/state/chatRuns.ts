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
