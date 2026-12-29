/**
 * Mock provider for local dev, tests and key-less workshops: hash embeddings
 * (packages/worker-core/src/providers/mock-text.ts) and the rule-based
 * tool-calling stand-in in ./mock-agent.ts.
 */
import type { AgentMessage, Lang } from '../../../shared/api-types'
import type { ToolDef } from '../../../shared/tools'
import { type EmbedResult, MOCK_EMBEDDING_DIMENSIONS, MOCK_EMBEDDING_MODEL, mockEmbed } from '../../../../packages/worker-core'
import { MOCK_CHAT_MODEL } from '../env'
import { mockAgentTurn } from './mock-agent'
import type { ChatOptions, Provider, ToolChatResult } from './types'

export class MockProvider implements Provider {
  readonly name = 'mock' as const
  readonly embeddingModel = MOCK_EMBEDDING_MODEL
  readonly chatModel = MOCK_CHAT_MODEL
  readonly embeddingDimensions = MOCK_EMBEDDING_DIMENSIONS

  async embed(inputs: string[], _signal?: AbortSignal, lang?: Lang): Promise<EmbedResult> {
    return mockEmbed(inputs, lang)
  }

  async chatWithTools(
    system: string,
    messages: AgentMessage[],
    tools: ToolDef[],
    opts: ChatOptions & { toolChoice: 'auto' | 'none' },
  ): Promise<ToolChatResult> {
    return mockAgentTurn(system, messages, tools, opts)
  }
}
