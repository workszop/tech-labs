import type { LabProfile } from '../../../packages/worker-core'
import type { Config } from './env'
import { LIMITS, capabilities } from './limits'
import { createProvider } from './providers'

/** What makes this Worker the RAG Lab one in the shared code. */
export const LAB: LabProfile<Config> = {
  name: 'RAG Lab',
  service: 'rag-lab-worker',
  codePrefix: 'RAG',
  codeHashLabel: 'rag-lab-code:v1:',
  limits: LIMITS,
  capabilities,
  createProvider,
}
