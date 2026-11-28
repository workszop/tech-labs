import { describe, expect, it } from 'vitest'
import { outward, questionLabelSide } from './EmbeddingMap'

describe('question view label placement', () => {
  it('puts the question label opposite the closest retrieved chunks', () => {
    expect(questionLabelSide([[0, 0.25]])).toBe('bottom center') // chunk straight above
    expect(questionLabelSide([[0, -0.25]])).toBe('top center') // chunk straight below
    // a near chunk above outweighs two farther chunks below
    expect(questionLabelSide([[0.05, 0.22], [0.3, -0.7], [-0.3, -0.7]])).toBe('bottom center')
    expect(questionLabelSide([])).toBe('top center')
  })

  it('points rank numbers away from the centre', () => {
    expect(outward(0, 0.5)).toBe('top center')
    expect(outward(0, -0.5)).toBe('bottom center')
    expect(outward(0.5, 0)).toBe('middle right')
    expect(outward(-0.5, 0)).toBe('middle left')
    expect(outward(0.4, 0.4)).toBe('top right')
  })
})
