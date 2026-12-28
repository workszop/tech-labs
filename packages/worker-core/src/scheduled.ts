import type { CoreConfig, CoreEnv } from './env'

/** Extra tables a lab cleans up: name in the log -> statement for the retention cutoff (ms). */
export type ExtraCleanup = Record<string, (db: D1Database, retentionCutoff: number) => D1PreparedStatement>

/**
 * Cron cleanup: deletes sessions that expired / were revoked more than
 * CLEANUP_RETENTION_DAYS ago, the lab's own rows older than the same period, and
 * rate-limit windows that ended over 2 hours ago (the longest window in use is
 * the activation window, at most 1 day).
 */
export async function runCleanup(env: CoreEnv, cfg: CoreConfig, extra: ExtraCleanup = {}, now = Date.now()): Promise<Record<string, number>> {
  const retentionCutoff = now - cfg.cleanupRetentionDays * 86_400_000
  const rlCutoff = now - Math.max(cfg.activationWindowSeconds * 1000, 3_600_000) - 2 * 3_600_000
  const names = ['sessions', 'rateLimits', ...Object.keys(extra)]
  const done = await env.DB.batch([
    env.DB.prepare(
      'DELETE FROM sessions WHERE expires_at < ?1 OR (revoked_at IS NOT NULL AND revoked_at < ?1)',
    ).bind(retentionCutoff),
    env.DB.prepare('DELETE FROM rate_limits WHERE window_start < ?1').bind(rlCutoff),
    ...Object.values(extra).map((statement) => statement(env.DB, retentionCutoff)),
  ])
  const result = Object.fromEntries(names.map((name, i) => [name, done[i]?.meta.changes ?? 0]))
  console.log(JSON.stringify({ level: 'info', component: 'cleanup', ...result }))
  return result
}
