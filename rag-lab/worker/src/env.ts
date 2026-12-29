/**
 * Environment bindings and parsed configuration of the RAG Lab Worker: the shared
 * part (packages/worker-core) plus what only this lab has.
 */
import { type CoreConfig, type CoreEnv, loadCoreConfig, num } from '../../../packages/worker-core'

export interface Env extends CoreEnv {
  MOCK_STREAM_DELAY_MS?: string
}

export const MOCK_CHAT_MODEL = 'mock-extractive-chat'

export interface Config extends CoreConfig {
  mockStreamDelayMs: number
}

export function loadConfig(env: Env): Config {
  return {
    ...loadCoreConfig(env, { mockChatModel: MOCK_CHAT_MODEL, rateLimitPerMinute: 30, requestLimit: 300, tokenLimit: 300_000 }),
    mockStreamDelayMs: num(env.MOCK_STREAM_DELAY_MS, 25, 0, 2000),
  }
}
