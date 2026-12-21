import { describe, expect, it } from 'vitest'

import { armBurst, burstBullet } from '../burst'
import type { Vec3 } from '../shot'

const from = { x: 0, y: 0 }

/** The bullets' ends of a whole burst. */
function fire(n: number, spread: number, moved: [number, number] = [0, 0]) {
  const b = armBurst(from, [100, 0, 40], spread, n, moved, 1234)
  const ends: Vec3[] = []
  for (let more = true; more; ) {
    const shot = burstBullet(b, from)
    ends.push(shot.end)
    more = shot.more
  }
  return { b, ends }
}

describe('armBurst (FUN_005cfdf0)', () => {
  it('lets out n & ~2 | 1 bullets: 5 of 5, 9 of 10', () => {
    expect(armBurst(from, [100, 0, 0], 20, 5, [0, 0], 1).rounds).toBe(5)
    expect(armBurst(from, [100, 0, 0], 15, 10, [0, 0], 1).rounds).toBe(9)
    expect(armBurst(from, [100, 0, 0], 15, 1, [0, 0], 1)).toMatchObject({ rounds: 1, step: 0 })
  })

  it('turns spread/(bullets − 1) after each one, from −spread/2', () => {
    const b = armBurst(from, [100, 0, 0], 15, 10, [0, 0], 1)
    expect(b.step).toBe(1.875)
    const angle = (Math.atan2(b.offset[1], b.offset[0]) * 180) / Math.PI
    expect(angle).toBeCloseTo(-7.5, 9)
  })
})

describe('burstBullet (FUN_005d4100)', () => {
  it('fans the bullets over the arc at the point’s height, the middle one with no jitter', () => {
    const { ends } = fire(10, 15)
    expect(ends).toHaveLength(9)
    for (const end of ends) {
      expect(end[2]).toBe(40)
      expect(Math.hypot(end[0], end[1])).toBeGreaterThan(90)
      expect(Math.hypot(end[0], end[1])).toBeLessThan(110)
    }
    // The fifth of nine faces the point, exactly.
    expect(ends[4]![0]).toBeCloseTo(100, 9)
    expect(ends[4]![1]).toBeCloseTo(0, 9)
    // From −7.5° to +7.5°, give or take the jitter of (rand() & 7) − 4.
    const first = (Math.atan2(ends[0]![1], ends[0]![0]) * 180) / Math.PI
    const last = (Math.atan2(ends[8]![1], ends[8]![0]) * 180) / Math.PI
    expect(first).toBeLessThan(-4)
    expect(last).toBeGreaterThan(4)
  })

  it('follows what the target moved in a tick, every bullet', () => {
    const still = fire(5, 0).ends
    const moving = fire(5, 0, [2, 0]).ends
    moving.forEach((end, i) => expect(end[0] - still[i]![0]).toBeCloseTo(2 * (i + 1), 9))
  })
})
