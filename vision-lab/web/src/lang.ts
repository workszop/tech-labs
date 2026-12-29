export type Lang = 'pl' | 'en'
export const isLang = (x: unknown): x is Lang => x === 'pl' || x === 'en'

// The start page and the labs share the language choice through this key (same origin).
const KEY = 'tech-labs-lang'
export function readSharedLang(): Lang | null {
  try { const v = localStorage.getItem(KEY); return isLang(v) ? v : null } catch { return null }
}
export function writeSharedLang(lang: Lang) { try { localStorage.setItem(KEY, lang) } catch { /* storage blocked: the lab keeps its own copy */ } }

/** `?lang=` first, then the language saved by this lab, then the one chosen elsewhere on the site, then Polish. */
export function startLang(search: string, own: unknown): Lang {
  const url = new URLSearchParams(search).get('lang')
  return isLang(url) ? url : isLang(own) ? own : readSharedLang() ?? 'pl'
}
