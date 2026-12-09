import { describe, expect, it } from 'vitest'

import { createVision } from '../vision'
import {
  createLookout,
  createWatch,
  LOOKOUT_STEP,
  stepLookout,
  stepWatch,
  sweepRange,
  turnHead,
} from '../watch'

const vision = () =>
  createVision({ range: 800, aperture: 70, head: 0, height: 150, eyes: 29, turn: 90 })

describe('createWatch', () => {
  it('starts the clock from the name: (T[sum & 15] + 20) · 5 (FUN_0053cb90)', () => {
    // "A" = 65 → 65 & 15 = 1 → T[1] = 4.
    expect(createWatch({ sweep: 50, period: 50, elliptic: true }, 'A').clock).toBe(120)
    // "" → T[0] = 0.
    expect(createWatch({ sweep: 50, period: 50, elliptic: true }, '').clock).toBe(100)
  })
})

describe('stepWatch', () => {
  it('aims the head at sin(2π · (clock mod period) / period) · sweep, one tick at a time', () => {
    const watch = { sweep: 50, period: 40, elliptic: false, clock: 9 }
    const v = vision()
    stepWatch(watch, v)
    expect(watch.clock).toBe(10)
    // A quarter of the period: the whole sweep to one side.
    expect(v.headTarget).toBeCloseTo(50, 4)
    for (let i = 0; i < 20; i++) stepWatch(watch, v)
    // Three quarters: the other side, as an angle in [0, 360).
    expect(v.headTarget).toBeCloseTo(310, 4)
    expect(v.range).toBe(800)
  })

  it('does nothing to the head without a sweep or a period', () => {
    for (const params of [
      { sweep: 0, period: 50 },
      { sweep: 50, period: 0 },
    ]) {
      const v = vision()
      stepWatch({ ...params, elliptic: true, clock: 9 }, v)
      expect([v.headTarget, v.range]).toEqual([0, 800])
    }
  })
})

describe('sweepRange', () => {
  it('keeps the range ahead and shrinks it to a third to the sides (FUN_0053cd60)', () => {
    expect(sweepRange(800, 0, true)).toBeCloseTo(800, 3)
    expect(sweepRange(800, 90, true)).toBeCloseTo(800 / 3, 3)
    expect(sweepRange(800, 50, true)).toBeCloseTo(335.24, 2)
    expect(sweepRange(800, 50, false)).toBe(800)
  })

  it('is never elliptic with skill 2, and a quarter shorter with skill 0', () => {
    expect(sweepRange(800, 50, true, 2)).toBe(800)
    expect(sweepRange(800, 0, true, 0)).toBeCloseTo(600, 3)
  })
})

describe('turnHead', () => {
  it('turns the head the short way round, PASO degrees a tick at most (FUN_005b5b80)', () => {
    const v = { ...vision(), turn: 20 }
    v.headTarget = 330
    turnHead(v)
    expect(v.head).toBe(340)
    turnHead(v)
    expect(v.head).toBe(330)
    v.headTarget = 30
    turnHead(v)
    expect(v.head).toBe(350)
  })
})

describe('stepLookout (acLVigilar, the patrol boat)', () => {
  it('turns the head 15° a tick from 0, a whole turn every 24 ticks, with the base range', () => {
    const v = vision()
    v.range = 300
    const lookout = createLookout()
    const heads: number[] = []
    for (let t = 0; t < 25; t++) {
      stepLookout(lookout, v)
      turnHead(v)
      heads.push(v.head)
    }
    expect(LOOKOUT_STEP).toBe(15)
    expect(heads.slice(0, 3)).toEqual([15, 30, 45])
    expect(heads[23]).toBe(0)
    expect(heads[24]).toBe(15)
    expect(v.range).toBe(800)
  })
})
