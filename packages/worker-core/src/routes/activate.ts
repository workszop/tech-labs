/**
 * POST /api/activate - exchange an access code for a session bearer token.
 *
 * Brute-force protection:
 *  - per-client-IP fixed window (key = HMAC(pepper, CF-Connecting-IP), never the raw IP).
 *    Every attempt increments the counter up front (atomic), a successful
 *    activation gives its slot back → the window effectively counts failed and
 *    in-flight attempts, so parallel guessing cannot slip past the check.
 *    A whole classroom behind one address shares this counter, so the limit leaves
 *    room for many people activating at once; the codes have 100 bits of entropy,
 *    so even 100 guesses per window get an attacker nowhere.
 *  - a global ceiling on failed attempts per minute (all IPs together).
 *  - all failures are padded to ACTIVATION_MIN_RESPONSE_MS (constant-ish time),
 *    and unknown / malformed codes get the identical `invalid_code` response.
 */
import type { ActivateResponse } from '../contract'
import { activeSessionSql, idleCutoff, sessionIdFromToken, sessionInfo, type SessionRow } from '../auth/session'
import { hashCode, normalizeCode } from '../codes'
import type { RequestContext } from '../context'
import { hmacSha256Hex, newSessionToken } from '../crypto'
import { type AccessCodeRow, assertCodeUsable, decrementCounter, hitCounter, readCounter } from '../db'
import { MIN_PEPPER_LENGTH } from '../env'
import { ApiError, isObject, json, readJson } from '../http'

const GLOBAL_FAIL_KEY = 'act:global-fail'
const GLOBAL_WINDOW_MS = 60_000

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
}

export async function handleActivate(c: RequestContext): Promise<Response> {
  const { cfg, env, now } = c
  if (cfg.codePepper.length < MIN_PEPPER_LENGTH) {
    console.error(JSON.stringify({ level: 'error', component: 'config', error: 'CODE_PEPPER missing or too short' }))
    throw new ApiError('internal', 'The server is not configured yet.')
  }
  const body = await readJson(c.request, c.lab.limits.maxActivateBodyBytes)
  if (!isObject(body) || typeof body.code !== 'string') {
    throw new ApiError('invalid_request', `Body must be {"code": "${c.lab.codePrefix}-…"}.`)
  }

  // Global failure ceiling (checked first, cheap read).
  const global = await readCounter(env.DB, GLOBAL_FAIL_KEY, GLOBAL_WINDOW_MS, now)
  if (global.count >= cfg.activationGlobalFailuresPerMinute) {
    throw new ApiError('rate_limited', 'Too many failed activation attempts right now. Please wait a moment.', global.retryAfterSeconds)
  }

  const ip = c.request.headers.get('CF-Connecting-IP') ?? 'unknown'
  const ipKey = `act:ip:${(await hmacSha256Hex(cfg.codePepper, `ip:${ip}`)).slice(0, 32)}`
  const windowMs = cfg.activationWindowSeconds * 1000
  const hit = await hitCounter(env.DB, ipKey, windowMs, now)
  if (hit.count > cfg.activationMaxAttempts) {
    throw new ApiError('rate_limited', 'Too many activation attempts from your network. Please wait and try again.', hit.retryAfterSeconds)
  }

  const started = Date.now()
  const fail = async (err: ApiError): Promise<never> => {
    await hitCounter(env.DB, GLOBAL_FAIL_KEY, GLOBAL_WINDOW_MS, now).catch(() => {})
    const wait = cfg.activationMinResponseMs - (Date.now() - started)
    if (wait > 0) await sleep(wait + Math.random() * 50)
    throw err
  }
  const giveBackSlot = () => decrementCounter(env.DB, ipKey, hit.windowStart).catch(() => {})

  // Always compute an HMAC, even for malformed input, so timing does not reveal the format check.
  const normalized = body.code.length <= c.lab.limits.maxCodeInputChars ? normalizeCode(c.lab, body.code) : null
  const codeHash = await hashCode(c.lab, cfg.codePepper, normalized ?? `invalid:${body.code.slice(0, c.lab.limits.maxCodeInputChars)}`)
  const code = normalized
    ? await env.DB.prepare('SELECT * FROM access_codes WHERE code_hash = ?1').bind(codeHash).first<AccessCodeRow>()
    : null
  if (!code) return fail(new ApiError('invalid_code', 'This access code is not valid. Check for typos and try again.'))

  try {
    assertCodeUsable(code, now)
  } catch (err) {
    return fail(err as ApiError)
  }

  // When the code already has max_sessions active sessions, its least recently used
  // session is revoked to make room (a reload or a new device must never lock the
  // learner out). Both statements run in one D1 batch (a transaction), so parallel
  // activations never leave more than max_sessions sessions active.
  const token = newSessionToken()
  const sessionId = await sessionIdFromToken(token)
  const ttlEnd = now + cfg.sessionTtlMinutes * 60_000
  const expiresAt = code.expires_at !== null ? Math.min(ttlEnd, code.expires_at) : ttlEnd
  const active = `access_code_id = ?1 AND ${activeSessionSql('?2', '?3')}`
  const [, inserted] = await env.DB.batch<SessionRow>([
    env.DB.prepare(
      `UPDATE sessions SET revoked_at = ?2
        WHERE id IN (
          SELECT id FROM sessions WHERE ${active}
           ORDER BY last_activity_at ASC, created_at ASC
           LIMIT MAX(0, (SELECT COUNT(*) FROM sessions WHERE ${active})
                        - (SELECT max_sessions FROM access_codes WHERE id = ?1) + 1))`,
    ).bind(code.id, now, idleCutoff(cfg, now)),
    env.DB.prepare(
      `INSERT INTO sessions (id, access_code_id, created_at, expires_at, revoked_at, last_activity_at)
       VALUES (?1, ?2, ?3, ?4, NULL, ?3)
       RETURNING *`,
    ).bind(sessionId, code.id, now, expiresAt),
  ])
  const session = inserted?.results?.[0] as SessionRow | undefined

  await giveBackSlot()
  if (!session) throw new ApiError('internal', 'The session could not be created.')
  await env.DB.prepare('UPDATE access_codes SET last_used_at = ?2 WHERE id = ?1').bind(code.id, now).run()

  const res: ActivateResponse = { token, session: sessionInfo(session, code, cfg, c.lab) }
  return json(res)
}
