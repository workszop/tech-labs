import type { Lang } from '../contract'

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export interface EmbedResult {
  model: string
  /** One vector per input, in input order. */
  embeddings: number[][]
  /** Provider-reported input tokens, or null if the provider did not report usage. */
  inputTokens: number | null
}

export interface ChatOptions {
  model: string
  temperature: number
  maxTokens: number
}

export interface TokenUsage {
  inputTokens: number
  outputTokens: number
}

/**
 * The part of an upstream provider the shared code uses; each lab adds its own
 * chat calls. Implementations throw `ApiError` with upstream_unavailable /
 * upstream_timeout / upstream_bad_response.
 */
export interface EmbeddingProvider {
  readonly name: 'openai-compatible' | 'mock'
  readonly embeddingModel: string
  readonly chatModel: string
  readonly embeddingDimensions: number
  /** `lang` is a hint about the inputs' language; real providers ignore it. */
  embed(inputs: string[], signal?: AbortSignal, lang?: Lang): Promise<EmbedResult>
}
