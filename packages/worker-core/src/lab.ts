import type { CoreConfig } from './env'
import type { EmbeddingProvider, FetchLike } from './providers/types'

/** Request limits the shared routes need; each lab keeps them in its own LIMITS. */
export interface CoreLimits {
  maxEmbeddingsBodyBytes: number
  maxActivateBodyBytes: number
  maxAdminBodyBytes: number
  maxEmbeddingBatch: number
  maxEmbeddingInputTokens: number
  maxCodeInputChars: number
}

/** Prefix of a lab's access codes and the label mixed into their stored HMAC. */
export interface CodeFormat {
  /** e.g. "RAG" for RAG-XXXX-XXXX-XXXX-XXXX-XXXX. */
  codePrefix: string
  /** Never change it for a deployed lab: every stored code hash depends on it. */
  codeHashLabel: string
}

/** Everything that makes one lab's Worker different from another's in the shared code. */
export interface LabProfile<C extends CoreConfig = CoreConfig> extends CodeFormat {
  /** Shown to users, e.g. "RAG Lab". */
  name: string
  /** `service` in GET /api/health. */
  service: string
  limits: CoreLimits
  capabilities(cfg: C): object
  createProvider(cfg: C, fetchImpl?: FetchLike): EmbeddingProvider
}
