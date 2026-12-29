/** Pure part of the run selection of the centre panel (see `useRunView`). */
import type { RunRecord } from '@/agent/types'

/**
 * The run shown: the picked one (from the list or by a step in the chat), else the run in
 * progress, else the newest run of the current conversation. After "New conversation"
 * nothing is shown until the learner picks an earlier run or sends a message.
 */
export function pickShownRun(p: { runs: readonly RunRecord[]; conversationRunIds: readonly string[]; picked: string | null; currentRun: string | null }): RunRecord | null {
  const byId = (id: string | null) => p.runs.find((r) => r.id === id)
  return byId(p.picked) ?? byId(p.currentRun) ?? p.runs.filter((r) => p.conversationRunIds.includes(r.id)).at(-1) ?? null
}
