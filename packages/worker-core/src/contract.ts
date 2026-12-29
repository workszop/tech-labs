/**
 * The part of the API contract that every lab's Worker shares. Each lab documents
 * its full contract in <lab>/shared/api-types.ts; test/contract.test.ts in each
 * Worker fails to compile when the two drift apart.
 */
export type Lang = 'pl' | 'en'

export type ApiErrorCode =
  | 'invalid_request'
  | 'invalid_code'
  | 'expired_code'
  | 'revoked_code'
  | 'unauthorized'
  | 'session_expired'
  | 'quota_exceeded'
  | 'rate_limited'
  | 'payload_too_large'
  | 'origin_not_allowed'
  | 'model_not_allowed'
  | 'upstream_unavailable'
  | 'upstream_timeout'
  | 'upstream_bad_response'
  | 'run_limit_exceeded' // agent-lab only
  | 'not_found'
  | 'internal'

export interface ApiErrorBody {
  error: { code: ApiErrorCode; message: string; retryAfterSeconds?: number }
}

export interface UsageInfo {
  requestsUsed: number
  requestLimit: number
  tokensUsed: number
  tokenLimit: number
  estimatedCostUsd: number
  codeExpiresAt: string | null
}

export interface SessionInfo<Capabilities = object> {
  sessionRef: string
  label: string | null
  expiresAt: string
  capabilities: Capabilities
  usage: UsageInfo
}

export interface ActivateResponse<Capabilities = object> {
  token: string
  session: SessionInfo<Capabilities>
}

export interface EmbeddingsResponse {
  model: string
  dimensions: number
  embeddings: number[][]
  usage: { inputTokens: number }
  durationMs: number
  quota: UsageInfo
}

export type CodeStatus = 'active' | 'disabled' | 'revoked' | 'expired' | 'exhausted'

export interface AdminCodeRecord {
  id: string
  label: string | null
  status: CodeStatus
  createdAt: string
  expiresAt: string | null
  revokedAt: string | null
  requestLimit: number
  tokenLimit: number
  maxSessions: number
  requestsUsed: number
  tokensUsed: number
  estimatedCostUsd: number
  activeSessions: number
  lastUsedAt: string | null
}

export interface AdminCreateCodesResponse {
  codes: (AdminCodeRecord & { code: string })[]
}

export interface AdminListCodesResponse {
  codes: AdminCodeRecord[]
  totals: { requests: number; tokens: number; estimatedCostUsd: number }
}

export function isLang(v: unknown): v is Lang {
  return v === 'pl' || v === 'en'
}
