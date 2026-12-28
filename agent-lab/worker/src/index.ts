/**
 * Service Agent Lab API gateway: the only server-side component of Service Agent Lab.
 * Routes: see README.md. Contract: ../../shared/api-types.ts
 */
import { createWorker, route } from '../../../packages/worker-core'
import { loadConfig } from './env'
import { LAB } from './lab'
import { handleAgent } from './routes/agent'

export type { Env } from './env'

const { worker, handleRequest } = createWorker({
  lab: LAB,
  loadConfig,
  routes: [route('POST', '/api/agent', handleAgent)],
  cleanup: {
    agentRuns: (db, cutoff) => db.prepare('DELETE FROM agent_runs WHERE created_at < ?1').bind(cutoff),
  },
})

export { handleRequest }
export default worker
