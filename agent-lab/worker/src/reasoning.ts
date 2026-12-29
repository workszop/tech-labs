/**
 * Reasoning blocks of a model turn (`reasoning_details` of OpenRouter). The Worker keeps
 * no state between turns, so they travel with the transcript: the browser gets them with
 * the tool calls and sends them back with the tool results. They are opaque (usually
 * encrypted), are never shown, and are dropped when the run ends.
 */
import { isObject } from '../../../packages/worker-core'
import { LIMITS } from './limits'

/** The blocks when they are well formed and small enough to be sent back, else null: the run goes on without them. */
export function usableReasoningDetails(raw: unknown): Record<string, unknown>[] | null {
  if (!Array.isArray(raw) || !raw.length || raw.length > LIMITS.agentRequest.maxReasoningBlocks) return null
  if (!raw.every((b) => isObject(b) && typeof b.type === 'string' && b.type.startsWith('reasoning.'))) return null
  return JSON.stringify(raw).length <= LIMITS.agentRequest.maxReasoningChars ? raw : null
}
