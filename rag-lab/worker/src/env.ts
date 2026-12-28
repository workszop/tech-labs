/**
 * Environment bindings and parsed configuration of the RAG Lab Worker: the shared
 * part (packages/worker-core) plus what only this lab has.
 */
import { type CoreConfig, type CoreEnv, loadCoreConfig, num } from '../../../packages/worker-core'

export interface Env extends CoreEnv {
  /** Optional reasoning effort sent with chat requests, e.g. "low". Empty = not sent. */
  CHAT_REASONING_EFFORT?: string
  MOCK_STREAM_DELAY_MS?: string
}

export const MOCK_CHAT_MODEL = 'mock-extractive-chat'

export interface Config extends CoreConfig {
  chatReasoningEffort: string
  mockStreamDelayMs: number
}

export function loadConfig(env: Env): Config {
  const effort = env.CHAT_REASONING_EFFORT?.trim() ?? ''
  return {
    ...loadCoreConfig(env, { mockChatModel: MOCK_CHAT_MODEL, rateLimitPerMinute: 30, requestLimit: 300, tokenLimit: 300_000 }),
    chatReasoningEffort: /^(none|minimal|low|medium|high)$/.test(effort) ? effort : '',
    mockStreamDelayMs: num(env.MOCK_STREAM_DELAY_MS, 25, 0, 2000),
  }
}
