/**
 * RAG Lab API gateway: the only server-side component of RAG Lab.
 * Routes: see README.md. Contract: ../../shared/api-types.ts
 */
import { createWorker, route } from '../../../packages/worker-core'
import { loadConfig } from './env'
import { LAB } from './lab'
import { handleChat } from './routes/chat'

export type { Env } from './env'

const { worker, handleRequest } = createWorker({ lab: LAB, loadConfig, routes: [route('POST', '/api/chat', handleChat)] })

export { handleRequest }
export default worker
