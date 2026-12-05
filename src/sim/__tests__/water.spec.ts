import { describe, expect, it } from 'vitest'

import { createWater, stepWater, waterDrift } from '../water'

describe('water clock', () => {
  it('MAPA0000 (.VELINC 0 .ANGINC 220 .SININC 1): ripples without drifting', () => {
    const water = createWater({ velInc: 0, angInc: 220, sinInc: 1 })
    for (let i = 0; i < 300; i++) stepWater(water)
    expect(water.phase).toBe(300)
    expect(waterDrift(water)).toEqual({ x: 0, y: 0 })
  })

  it('drifts VELINC pixels per tick along ANGINC, in floats, truncated towards zero', () => {
    // MAPA0010: .VELINC 3 .ANGINC 315 .SININC 5 → (+2.12, −2.12) per tick.
    const water = createWater({ velInc: 3, angInc: 315, sinInc: 5 })
    stepWater(water)
    expect(water.phase).toBe(5)
    expect(water.driftX).toBeCloseTo(2.1213, 4)
    expect(water.driftY).toBeCloseTo(-2.1213, 4)
    expect(waterDrift(water)).toEqual({ x: 2, y: -2 })
    stepWater(water)
    expect(waterDrift(water)).toEqual({ x: 4, y: -4 })
    expect(water.driftX).toBe(Math.fround(water.driftX))
  })

  it('does not depend on anything but the ticks', () => {
    const a = createWater({ velInc: 8, angInc: 150, sinInc: 3 })
    const b = createWater({ velInc: 8, angInc: 150, sinInc: 3 })
    for (let i = 0; i < 50; i++) {
      stepWater(a)
      stepWater(b)
    }
    expect(b).toEqual(a)
  })
})
