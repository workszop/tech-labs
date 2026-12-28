#!/usr/bin/env node
// Service Agent Lab admin CLI:
//   AGENT_LAB_API=https://agent-lab-api.<you>.workers.dev AGENT_LAB_ADMIN_TOKEN=... node scripts/admin.mjs <command>
import { runAdminCli } from '../../../packages/worker-core/scripts/admin-cli.mjs'

await runAdminCli({ name: 'Service Agent Lab', envPrefix: 'AGENT_LAB', requests: 600, tokens: 1_500_000 })
