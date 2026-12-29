/**
 * Human-friendly access codes: `<PREFIX>-XXXX-XXXX-XXXX-XXXX-XXXX`.
 *
 * 20 Crockford base32 symbols × 5 bits = 100 bits of entropy from
 * crypto.getRandomValues (each byte & 31 is uniform because 256 % 32 === 0).
 * Only HMAC-SHA256(CODE_PEPPER, normalized) is stored.
 */
import { hmacSha256Hex, randomBytes } from './crypto'
import type { CodeFormat } from './lab'

export const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
export const CODE_SYMBOLS = 20
export const CODE_GROUP = 4

export function generateCode({ codePrefix }: Pick<CodeFormat, 'codePrefix'>): string {
  const bytes = randomBytes(CODE_SYMBOLS)
  let body = ''
  for (const b of bytes) body += CROCKFORD[b & 31]
  const groups = body.match(new RegExp(`.{${CODE_GROUP}}`, 'g'))!
  return [codePrefix, ...groups].join('-')
}

/**
 * Normalises user input: trim, uppercase, drop spaces / dashes / underscores / dots,
 * map O→0 and I/L→1, strip the optional lab prefix.
 * Returns the 20-symbol body or null when the input cannot be a valid code.
 */
export function normalizeCode({ codePrefix }: Pick<CodeFormat, 'codePrefix'>, input: string): string | null {
  let s = input.trim().toUpperCase().replace(/[\s\-_.‐-―]/g, '')
  if (s.length === codePrefix.length + CODE_SYMBOLS && s.startsWith(codePrefix)) s = s.slice(codePrefix.length)
  s = s.replace(/O/g, '0').replace(/[IL]/g, '1')
  if (s.length !== CODE_SYMBOLS) return null
  for (const ch of s) if (!CROCKFORD.includes(ch)) return null
  return s
}

export function hashCode({ codeHashLabel }: Pick<CodeFormat, 'codeHashLabel'>, pepper: string, normalized: string): Promise<string> {
  return hmacSha256Hex(pepper, `${codeHashLabel}${normalized}`)
}
