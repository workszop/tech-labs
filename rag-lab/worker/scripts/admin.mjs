#!/usr/bin/env node
// RAG Lab admin CLI:
//   RAG_LAB_API=https://rag-lab-api.<you>.workers.dev RAG_LAB_ADMIN_TOKEN=... node scripts/admin.mjs <command>
import { runAdminCli } from '../../../packages/worker-core/scripts/admin-cli.mjs'

await runAdminCli({ name: 'RAG Lab', envPrefix: 'RAG_LAB', requests: 300, tokens: 300_000 })
