/**
 * Rarely a model ends a correct answer with a few stray characters of another
 * script or a repeated symbol ("... of the order. \u0417\u0430\u043c\u2640\u2640\u2640"). Cuts such an ending off.
 *
 * Only a short ending goes, and only when nothing else in the answer and nothing in
 * the question uses that script: an answer in another language stays as it is.
 */
const MAX_TAIL = 40
const FOREIGN = /(?!\p{Script=Latin})\p{L}/u
const STRAY = /(?:(?!\p{Script=Latin})\p{L}){2}|(\p{So})\1{2}/u

export function withoutStrayTail(answer: string, question: string): string {
  // The end of the answer after its last Latin letter or digit.
  const tail = /[^\p{Script=Latin}\p{N}]*$/u.exec(answer)![0]
  const at = tail.search(STRAY)
  if (at < 0 || tail.length - at > MAX_TAIL) return answer
  const kept = answer.slice(0, answer.length - tail.length + at).trimEnd()
  return kept && !FOREIGN.test(kept) && !FOREIGN.test(question) ? kept : answer
}
