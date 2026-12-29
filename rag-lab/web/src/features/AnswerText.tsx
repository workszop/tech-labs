import { answerParts } from './answerParts'

/** An answer as text: bold instead of ** pairs; `cite` draws the [n] citations (without it they stay text). */
export function AnswerText({ text, cite }: { text: string; cite?: (n: number) => React.ReactNode }) {
  return (
    <>
      {answerParts(text).map((p, i) => {
        const node = p.cite !== undefined && cite ? cite(p.cite) : p.text
        return p.bold ? <b key={i} className="font-semibold">{node}</b> : <span key={i}>{node}</span>
      })}
    </>
  )
}
