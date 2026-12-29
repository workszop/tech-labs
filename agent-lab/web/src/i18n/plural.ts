/**
 * Polish plural forms after a number: 1 plik, 2 pliki, 5 plików. In its own file,
 * without imports, so the dictionaries can use it (`@/i18n` itself imports them).
 */
export function pluralPl(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10
  const m100 = n % 100
  if (n === 1) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
  return many
}
