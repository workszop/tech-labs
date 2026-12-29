import { describe, expect, it } from 'vitest'
import { docSegments } from './docSegments'

describe('docSegments', () => {
  const full = 'abcdefghij'
  it('gives the text shared by neighbours a segment of its own', () => {
    const s = docSegments(full, [{ start: 1, end: 6 }, { start: 4, end: 9 }])
    expect(s).toEqual([
      { text: 'a', chunks: [], starts: [] },
      { text: 'bcd', chunks: [0], starts: [0] },
      { text: 'ef', chunks: [0, 1], starts: [1] },
      { text: 'ghi', chunks: [1], starts: [] },
      { text: 'j', chunks: [], starts: [] },
    ])
    expect(s.map((x) => x.text).join('')).toBe(full)
  })
  it('returns the whole text without chunks and clamps offsets outside it', () => {
    expect(docSegments(full, [])).toEqual([{ text: full, chunks: [], starts: [] }])
    expect(docSegments(full, [{ start: 5, end: 99 }]).map((x) => x.text)).toEqual(['abcde', 'fghij'])
    expect(docSegments('', [])).toEqual([])
  })
})
