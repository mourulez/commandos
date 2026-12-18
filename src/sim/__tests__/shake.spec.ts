// The screen's shake: what a bomb sets off (FUN_0062e540(10, 1.0)), its count (FUN_0062e520) and
// its curve as the code reads it (FUN_0062e570).

import { describe, expect, it } from 'vitest'

import { BOMB_SHAKE, shakeAmplitude, shakeOffset, startShake, stepShake } from '../shake'

describe('the shake', () => {
  it("runs a bomb's 10 ticks and stops on the 11th", () => {
    const shake = startShake(BOMB_SHAKE.ticks, BOMB_SHAKE.amplitude)
    for (let i = 0; i < 10; i++) {
      stepShake(shake)
      expect(shake.on).toBe(true)
    }
    stepShake(shake)
    expect(shake).toMatchObject({ on: false, counter: 11 })
    expect(shakeAmplitude(shake)).toBe(0)
  })

  it('gives phase / 10 · amplitude: the phase is counter · 15, and 0 at the counter 0 and 10', () => {
    const shake = startShake(10, 1)
    const values = []
    for (let counter = 0; counter <= 10; counter++) {
      shake.counter = counter
      values.push(shakeAmplitude(shake))
    }
    expect(values).toEqual([0, 1.5, 3, 4.5, 6, 7.5, 9, 10.5, 12, 13.5, 0])
    shake.counter = 4
    shake.amplitude = 2
    expect(shakeAmplitude(shake)).toBe(12)
    expect(shakeAmplitude(null)).toBe(0)
  })

  it('moves the drawing by up to a third of it, truncated, on each axis', () => {
    expect(shakeOffset(0, () => 1)).toEqual([0, 0])
    expect(shakeOffset(13.5, () => 1)).toEqual([4, 4])
    expect(shakeOffset(13.5, () => 0.5)).toEqual([2, 2])
    expect(shakeOffset(1.5, () => 1)).toEqual([0, 0])
  })
})
