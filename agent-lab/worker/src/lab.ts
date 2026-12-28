import type { LabProfile } from '../../../packages/worker-core'
import type { Config } from './env'
import { LIMITS, capabilities } from './limits'
import { createProvider } from './providers'

/** What makes this Worker the Service Agent Lab one in the shared code. */
export const LAB: LabProfile<Config> = {
  name: 'Service Agent Lab',
  service: 'agent-lab-worker',
  codePrefix: 'AGT',
  codeHashLabel: 'agent-lab-code:v1:',
  limits: LIMITS,
  capabilities,
  createProvider,
}
