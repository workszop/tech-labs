import { describe, expect, it } from 'vitest'
import { answerParts } from './answerParts'

const text = (s: string) => answerParts(s).map((p) => p.text).join('')

describe('answerParts', () => {
  it('turns ** pairs into bold and keeps the citations apart, also inside bold', () => {
    expect(answerParts('Macie **7 dni od dostawy [1]** na to [2].')).toEqual([
      { text: 'Macie ', bold: false },
      { text: '7 dni od dostawy ', bold: true },
      { text: '[1]', bold: true, cite: 1 },
      { text: ' na to ', bold: false },
      { text: '[2]', bold: false, cite: 2 },
      { text: '.', bold: false },
    ])
  })
  it('leaves no asterisks from bold, an unfinished pair (streaming) or list items', () => {
    for (const s of ['**a** b', 'a **b', '* **Karton:** 7 dni\n  * Puszka\n** x**']) expect(text(s)).not.toContain('*')
    expect(text('* a\n* b')).toBe('• a\n• b')
  })
  it('keeps an asterisk that is not formatting', () => {
    expect(text('2 * 3 = 6')).toBe('2 * 3 = 6')
  })
})
