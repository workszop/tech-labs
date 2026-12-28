/**
 * Rough token estimate used for budgeting and limits only (never shown as the
 * provider's count). ASCII text is about 4 characters per token. A Polish letter
 * with a diacritic breaks its word into several tokens, so every non-ASCII
 * character counts as 2.5 tokens: measured on the labs' own texts this lands
 * within about 10% for Polish (cl100k and o200k), where characters / 4 was
 * 22 to 33% too low, and leaves plain ASCII text at characters / 4.
 */
export function estimateTokens(text: string): number {
  let nonAscii = 0
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) > 127) nonAscii++
  return Math.ceil((text.length - nonAscii) / 4 + nonAscii * 2.5)
}
