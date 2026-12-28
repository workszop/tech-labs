import type { ChatMessage } from '../../../shared/api-types'
import type { ChatOptions, EmbeddingProvider, TokenUsage } from '../../../../packages/worker-core'

export interface ChatResult {
  text: string
  finishReason: string | null
  /** null when the provider did not report usage. */
  usage: TokenUsage | null
}

export type ChatStreamChunk =
  | { type: 'delta'; text: string }
  | { type: 'finish'; finishReason: string | null; usage: TokenUsage | null }

/** The shared provider plus the two chat calls of RAG Lab. */
export interface Provider extends EmbeddingProvider {
  chat(messages: ChatMessage[], opts: ChatOptions, signal?: AbortSignal): Promise<ChatResult>
  /** Yields deltas then exactly one `finish` chunk. */
  chatStream(messages: ChatMessage[], opts: ChatOptions, signal?: AbortSignal): AsyncIterable<ChatStreamChunk>
}
