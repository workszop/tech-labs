import type { AgentMessage, Lang } from '../../../shared/api-types'
import type { ToolDef, ToolName } from '../../../shared/tools'
import type { ChatOptions as CoreChatOptions, EmbeddingProvider, TokenUsage } from '../../../../packages/worker-core'

export interface ChatOptions extends CoreChatOptions {
  /** Language of the run. A hint for the offline mock model; real providers ignore it. */
  lang?: Lang
  /**
   * Tools enabled for the run, also on a forced final turn that sends none. A hint for
   * the offline mock model, which cannot read them in the system prompt.
   */
  enabledTools?: ToolName[]
}

/** One tool call as the model returned it; the arguments are not parsed or validated yet. */
export interface UpstreamToolCall {
  id: string
  name: string
  rawArguments: string
}

export interface ToolChatResult {
  /** Text of the assistant message; may be empty on a tool-call turn. */
  text: string
  toolCalls: UpstreamToolCall[]
  finishReason: string | null
  /** null when the provider did not report usage. */
  usage: TokenUsage | null
  /** Opaque reasoning blocks to send back with the tool results (see `reasoning.ts`). */
  reasoningDetails?: Record<string, unknown>[]
}

/** The shared provider plus the tool-calling turn of Service Agent Lab. */
export interface Provider extends EmbeddingProvider {
  /**
   * One model turn with function calling. `toolChoice: 'none'` (or an empty
   * `tools` list) means the model must answer in text: no tools are sent.
   */
  chatWithTools(
    system: string,
    messages: AgentMessage[],
    tools: ToolDef[],
    opts: ChatOptions & { toolChoice: 'auto' | 'none' },
    signal?: AbortSignal,
  ): Promise<ToolChatResult>
}
