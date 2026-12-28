import type { CoreConfig, CoreEnv } from './env'
import type { LabProfile } from './lab'
import type { FetchLike } from './providers/types'

export interface RequestContext<E extends CoreEnv = CoreEnv, C extends CoreConfig = CoreConfig> {
  lab: LabProfile<C>
  request: Request
  env: E
  cfg: C
  ctx: ExecutionContext
  url: URL
  params: Record<string, string>
  /** Start of request handling (ms since epoch). */
  now: number
  /** Overridable for tests; defaults to global fetch. */
  fetch?: FetchLike
}

/** Every operation except embeddings is priced as a chat model call. */
export function cost(cfg: CoreConfig, op: 'embeddings' | 'chat' | 'agent', inputTokens: number, outputTokens: number): number {
  if (op === 'embeddings') return (inputTokens * cfg.embeddingPricePerMTok) / 1e6
  return (inputTokens * cfg.chatInputPricePerMTok + outputTokens * cfg.chatOutputPricePerMTok) / 1e6
}
