import { describe, expect, it } from 'vitest'

import { differenceGain } from '../audio-preview.ts'
import { matchLevels } from '../audio-processing.ts'

describe('audio preview', () => {
  it('matches RMS to the original without flattening the dynamics', () => {
    const reference = Float32Array.of(0, 0.25, -0.5)
    expect(matchLevels([reference, reference.map((x) => x / 2)])).toEqual([1, 2])
  })

  it('reduces all versions together when matching would clip a transient', () => {
    const gains = matchLevels([Float32Array.of(1, -1, 1, -1), Float32Array.of(0, 2, 0, 0)])
    expect(gains).toEqual([0.475, 0.475])
  })

  it('rejects mismatched lengths, silence and corrupt samples', () => {
    const original = Float32Array.of(0.5, 0.1)
    expect(() => matchLevels([original, Float32Array.of(0.5)])).toThrow(/Duraciones/)
    expect(() => matchLevels([original, Float32Array.of(0, 0)])).toThrow(/Audio/)
    expect(() => matchLevels([original, Float32Array.of(0, NaN)])).toThrow(/Audio/)
  })

  it('subtracts after level matching and keeps a silent difference finite', () => {
    const original = Float32Array.of(0.5, -0.5)
    expect(differenceGain(original, Float32Array.of(1, -1), 1, 0.5)).toBe(1)
    expect(differenceGain(original, Float32Array.of(0.75, -0.75), 1, 0.5)).toBeCloseTo(10 ** 0.6)
  })

  it('bounds the difference by the reference RMS and by individual peaks', () => {
    const original = Float32Array.of(0.5, -0.5, 0.5, -0.5)
    expect(
      differenceGain(
        original,
        original.map((n) => -n),
        1,
        1,
      ),
    ).toBe(0.5)
    expect(differenceGain(original, Float32Array.of(-0.5, -0.5, 0.5, -0.5), 1, 1)).toBe(0.95)
  })
})
