/** Identity of a tool call: its name and its arguments, whatever the order of the argument keys. */

/** JSON with sorted object keys, so `{a,b}` and `{b,a}` are the same. */
export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`
  if (v && typeof v === 'object') {
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJson((v as Record<string, unknown>)[k])}`)
      .join(',')}}`
  }
  return JSON.stringify(v ?? null)
}

export function callKey(name: string, args: Record<string, unknown>): string {
  return `${name} ${canonicalJson(args)}`
}
