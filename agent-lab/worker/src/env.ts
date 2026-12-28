/**
 * Environment bindings and parsed configuration of the Service Agent Lab Worker: the
 * shared part (packages/worker-core) plus the limits of agent runs.
 */
import { type CoreConfig, type CoreEnv, loadCoreConfig, num } from '../../../packages/worker-core'
import { LIMITS } from './limits'

export interface Env extends CoreEnv {
  // --- agent runs (POST /api/agent)
  AGENT_MAX_STEPS?: string
  AGENT_MAX_TOOL_CALLS?: string
  AGENT_MAX_RUN_TOKENS?: string
}

export const MOCK_CHAT_MODEL = 'mock-rule-based-agent'

export interface Config extends CoreConfig {
  agentMaxSteps: number
  agentMaxToolCalls: number
  agentMaxRunTokens: number
}

export function loadConfig(env: Env): Config {
  return {
    ...loadCoreConfig(env, { mockChatModel: MOCK_CHAT_MODEL, rateLimitPerMinute: 90, requestLimit: 600, tokenLimit: 1_500_000 }),
    agentMaxSteps: Math.round(num(env.AGENT_MAX_STEPS, LIMITS.agent.maxSteps, 1, 50)),
    agentMaxToolCalls: Math.round(num(env.AGENT_MAX_TOOL_CALLS, LIMITS.agent.maxToolCalls, 0, 200)),
    agentMaxRunTokens: Math.round(num(env.AGENT_MAX_RUN_TOKENS, LIMITS.agent.maxRunTokens, 1000, 1_000_000)),
  }
}
