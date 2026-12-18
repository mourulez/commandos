import { describe, expect, it } from 'vitest'

import { CLIMB_BODY, stepClimb, turnClimb, type ClimbBody, type ClimbMotor } from '../climb'

/** An edge along x at y = 0, its sector at y > 0 (normal +y). */
const edge = {
  sector: 0,
  edge: 0,
  neighbour: 1,
  p: [0, 0],
  q: [100, 0],
  nx: 0,
  ny: 1,
  c: 0,
} as const

function motor(
  phase: ClimbMotor['phase'],
  to: [number, number, number],
  from: [number, number, number],
): ClimbMotor {
  return {
    phase,
    edge: { ...edge, p: [0, 0], q: [100, 0] },
    to,
    from,
    angle: 270,
    body: CLIMB_BODY,
  }
}

const body = (z: number, angle = 270): ClimbBody => ({
  x: 50,
  y: 10,
  z,
  angle,
  radius: 10,
  sector: 0,
})

/** Steps until over; the heights after each tick. */
function run(m: ClimbMotor, b: ClimbBody): number[] {
  const zs: number[] = []
  for (let i = 0; i < 100; i++) {
    const over = stepClimb(m, b)
    zs.push(b.z)
    if (over) break
  }
  return zs
}

describe('stepClimb', () => {
  it('up a wall of 70: 2 a tick until its top is 15 over, then 4, then it stands up', () => {
    const m = motor(6, [50, -10.25, 70], [50, 10, 0])
    const b = body(0)
    const zs = run(m, b)
    // Phase 7: 0 → 46 (23 ticks), back to 45; phase 8: 4 a tick, over 70 and back; phase 9: 4.
    expect(zs.slice(0, 2)).toEqual([0, 2])
    expect(zs).toContain(46)
    expect(zs).toContain(45)
    expect(zs).toContain(73)
    expect(zs.length).toBe(1 + 23 + 1 + 7 + 1 + 4)
    expect([b.x, b.y, b.z]).toEqual([50, -10.25, 72])
    expect(m.body).toBe(CLIMB_BODY)
  })

  it('turns to the wall first, at most 45° a tick', () => {
    const m = motor(6, [50, -10.25, 70], [50, 10, 0])
    const b = body(0, 180)
    stepClimb(m, b)
    expect(b.angle).toBe(225)
    stepClimb(m, b)
    expect(b.angle).toBe(270)
    expect(m.phase).toBe(6)
    // Facing it (< 0.001°), the next tick climbs.
    stepClimb(m, b)
    expect(m.phase).toBe(7)
    expect(b.z).toBe(0)
  })

  it('down a wall of 70: it backs to the edge, steps over it and goes down', () => {
    // On top (y > 0, z 70), its back to the drop (y < 0): it backs towards −y.
    const m = motor(10, [50, -10.25, 0], [50, 20, 70])
    m.angle = 90
    const b = body(70, 90)
    b.y = 20
    const zs = run(m, b)
    expect(b.y).toBe(-10.25)
    expect(b.z).toBe(0)
    expect(zs[zs.length - 1]).toBe(0)
  })
})

describe('turnClimb', () => {
  it('reverses going up and going down, swapping the ends', () => {
    const m = motor(7, [50, -10.25, 70], [50, 10, 0])
    expect(turnClimb(m, false, 20)).toBe('turned')
    expect(m.phase).toBe(12)
    expect(m.to).toEqual([50, 10, 0])
    expect(turnClimb(m, true, 18)).toBe('turned')
    expect(m.phase).toBe(7)
  })

  it('from getting over the top: down again by how high it is', () => {
    const high = motor(8, [50, -10.25, 70], [50, 10, 0])
    turnClimb(high, false, 60)
    expect(high.phase).toBe(11)
    const low = motor(8, [50, -10.25, 70], [50, 10, 0])
    turnClimb(low, false, 50)
    expect(low.phase).toBe(12)
  })

  it('down while it still turns calls it off; the same way changes nothing', () => {
    expect(turnClimb(motor(6, [0, 0, 70], [0, 0, 0]), false, 0)).toBe('over')
    expect(turnClimb(motor(7, [0, 0, 70], [0, 0, 0]), true, 10)).toBeNull()
    expect(turnClimb(motor(12, [0, 0, 0], [0, 0, 70]), false, 10)).toBeNull()
  })
})
