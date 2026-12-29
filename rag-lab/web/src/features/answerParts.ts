/** An answer cut into plain text, **bold** text and [n] citations (also inside bold). */
export interface AnswerPart {
  text: string
  bold: boolean
  /** The number of a citation; `text` is then its "[n]". */
  cite?: number
}

/**
 * The models write bold as ** pairs and sometimes start list items with an asterisk: the asterisks become bold
 * text and bullets. While an answer is still streaming, a pair without its end is already shown bold.
 */
export function answerParts(answer: string): AnswerPart[] {
  const parts: AnswerPart[] = []
  answer.replace(/^([ \t]*)\*[ \t]+/gm, '$1• ').split('**').forEach((run, i) => {
    for (const text of run.split(/(\[\d+\])/g)) {
      if (!text) continue
      const m = /^\[(\d+)\]$/.exec(text)
      parts.push({ text, bold: i % 2 === 1, ...(m ? { cite: Number(m[1]) } : {}) })
    }
  })
  return parts
}
