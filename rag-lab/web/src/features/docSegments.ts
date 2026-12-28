/** A stretch of a document's text covered by the same chunks. */
export interface DocSegment {
  text: string
  /** Positions (in the given list) of the chunks that cover it; two or more where neighbours overlap. */
  chunks: number[]
  /** Positions of the chunks that start here (their number is shown in front). */
  starts: number[]
}

/** Cut a document at every chunk start and end, so shared (overlapping) text is a segment of its own. */
export function docSegments(full: string, chunks: { start: number; end: number }[]): DocSegment[] {
  const at = (n: number) => Math.min(Math.max(0, n), full.length)
  const cuts = [...new Set([0, full.length, ...chunks.flatMap((c) => [at(c.start), at(c.end)])])].sort((a, b) => a - b)
  return cuts.slice(0, -1).map((from, i) => {
    const to = cuts[i + 1]
    const covering = chunks.flatMap((c, k) => (at(c.start) <= from && at(c.end) >= to ? [k] : []))
    return { text: full.slice(from, to), chunks: covering, starts: covering.filter((k) => at(chunks[k].start) === from) }
  })
}
