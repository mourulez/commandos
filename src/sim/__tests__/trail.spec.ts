import { describe, expect, it } from 'vitest'

import { ageTrail, createTrailWalker, leaveTrail, TRAIL_LIFE, type TrailPrint } from '../trail'
import { beret, run, until, world } from './fixtures'

const at = (x: number, y = 0, angle = 0) => ({
  id: 'A',
  name: 'COMANDO',
  x,
  y,
  z: 0,
  angle,
  sector: 0,
})

describe('AcDejarRastro', () => {
  it('leaves one past 80 in a straight line, only on snow', () => {
    const walker = createTrailWalker(at(0))
    expect(leaveTrail(walker, at(80), 2)).toBeNull()
    expect(leaveTrail(walker, at(81), 0)).toBeNull()
    const print = leaveTrail(walker, at(81), 2)!
    expect(print).toMatchObject({ id: 'COMANDO0001', owner: 'A', x: 81, n: 1, life: TRAIL_LIFE })
  })

  it('past 40 when it has turned more than 10°', () => {
    const walker = createTrailWalker(at(0))
    // Heading south (90°) against the 0° it left the last one with.
    expect(leaveTrail(walker, at(0, 41, 90), 2)).not.toBeNull()
    expect(leaveTrail(walker, at(0, 81, 90), 2)).toBeNull()
  })

  it('a footprint lives 500 ticks, and one more to go', () => {
    const prints: TrailPrint[] = [leaveTrail(createTrailWalker(at(0)), at(100), 2)!]
    for (let i = 0; i < TRAIL_LIFE; i++) ageTrail(prints)
    expect(prints).toHaveLength(1)
    ageTrail(prints)
    expect(prints).toHaveLength(0)
  })

  it('the world keeps the footprints of the commandos that carry it', () => {
    const w = world([{ ...beret(150), leavesTrail: true }], [], () => 2)
    w.command({ type: 'moveTo', unit: 'A', x: 850, y: 150, run: false })
    until(w, () => w.unit('A')!.x > 849)
    // One each time it is past 80 from the last (walking at 2.5 at most, it is less than 2.5
    // past), the first from where it set off.
    const xs = w.trail.map((p) => p.x)
    expect(xs).toHaveLength(8)
    xs.forEach((x, i) => {
      const gap = x - (i === 0 ? 150 : xs[i - 1]!)
      expect(gap).toBeGreaterThan(80)
      expect(gap).toBeLessThanOrEqual(82.5)
    })
    run(w, TRAIL_LIFE + 1)
    expect(w.trail).toEqual([])
  })
})
