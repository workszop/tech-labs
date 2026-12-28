/**
 * Compile-time check (npm run typecheck): the types the shared Worker code sends are the
 * ones this lab's API contract promises to the browser.
 */
import { expect, it } from 'vitest'
import type * as Core from '../../../packages/worker-core/src/contract'
import type * as Lab from '../../shared/api-types'

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false
type Sent<A, B> = [A] extends [B] ? true : false

const checks: {
  usage: Same<Core.UsageInfo, Lab.UsageInfo>
  session: Same<Core.SessionInfo<Lab.Capabilities>, Lab.SessionInfo>
  activate: Same<Core.ActivateResponse<Lab.Capabilities>, Lab.ActivateResponse>
  embeddings: Same<Core.EmbeddingsResponse, Lab.EmbeddingsResponse>
  adminCode: Same<Core.AdminCodeRecord, Lab.AdminCodeRecord>
  adminCreate: Same<Core.AdminCreateCodesResponse, Lab.AdminCreateCodesResponse>
  adminList: Same<Core.AdminListCodesResponse, Lab.AdminListCodesResponse>
  errors: Sent<Exclude<Core.ApiErrorCode, 'run_limit_exceeded'>, Lab.ApiErrorCode>
} = { usage: true, session: true, activate: true, embeddings: true, adminCode: true, adminCreate: true, adminList: true, errors: true }

it('the shared and the lab contract agree (checked by tsc)', () => {
  expect(Object.values(checks).every(Boolean)).toBe(true)
})
