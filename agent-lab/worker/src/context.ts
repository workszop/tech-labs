import type { RequestContext as CoreContext } from '../../../packages/worker-core'
import type { Config, Env } from './env'

export type RequestContext = CoreContext<Env, Config>
