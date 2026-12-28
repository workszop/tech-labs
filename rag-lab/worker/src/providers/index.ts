import { type FetchLike, assertModelsAllowed, providerOptions } from '../../../../packages/worker-core'
import type { Config } from '../env'
import { MockProvider } from './mock'
import { OpenAICompatibleProvider } from './openai-compatible'
import type { Provider } from './types'

export function createProvider(cfg: Config, fetchImpl?: FetchLike): Provider {
  assertModelsAllowed(cfg)
  if (cfg.provider === 'mock') return new MockProvider(cfg.mockStreamDelayMs)
  return new OpenAICompatibleProvider(providerOptions(cfg, fetchImpl), cfg.chatReasoningEffort)
}
