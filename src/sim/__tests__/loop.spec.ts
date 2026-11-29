import { describe, expect, it } from 'vitest'

import { TICK_MS, TICKS_PER_SECOND } from '../constants'
import { FixedStepLoop } from '../loop'

describe('FixedStepLoop', () => {
  it('runs 20 ticks per second of real time, whatever the frame rate', () => {
    for (const fps of [30, 60, 144]) {
      let ticks = 0
      const loop = new FixedStepLoop(() => ticks++)
      for (let i = 0; i < fps; i++) loop.advance(1000 / fps)
      expect(ticks).toBeGreaterThanOrEqual(TICKS_PER_SECOND - 1)
      expect(ticks).toBeLessThanOrEqual(TICKS_PER_SECOND)
      expect(loop.tick).toBe(ticks)
    }
  })

  it('accumulates short frames and reports how far the next tick is', () => {
    const loop = new FixedStepLoop(() => {})
    expect(loop.advance(TICK_MS / 4)).toBe(0)
    expect(loop.alpha).toBeCloseTo(0.25)
    expect(loop.advance(TICK_MS)).toBe(1)
    expect(loop.alpha).toBeCloseTo(0.25)
  })

  it('stops while paused, and can still step one tick', () => {
    let ticks = 0
    const loop = new FixedStepLoop(() => ticks++)
    loop.paused = true
    expect(loop.advance(1000)).toBe(0)
    loop.stepOnce()
    expect(ticks).toBe(1)
    expect(loop.tick).toBe(1)
    expect(loop.alpha).toBe(1)
  })

  it('runs faster with a speed multiplier', () => {
    const loop = new FixedStepLoop(() => {})
    loop.speed = 4
    expect(loop.advance(TICK_MS)).toBe(4)
  })

  it('drops what a long stall adds beyond the cap', () => {
    const loop = new FixedStepLoop(() => {}, { maxTicksPerAdvance: 5 })
    expect(loop.advance(10_000)).toBe(5)
    expect(loop.advance(0)).toBe(0)
  })
})
