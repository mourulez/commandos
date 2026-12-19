import { describe, expect, it } from 'vitest'

import { driveRound, freshGotoMotor, planCircle, planEdge, type GotoMotor } from '../goRound'

const DEG = 180 / Math.PI

function going(objective: [number, number]): GotoMotor {
  const m = freshGotoMotor(0, 0)
  m.pending = true
  m.objective = objective
  m.target = [...objective]
  return m
}

const body = (x: number, y: number, angle = 0) => ({ x, y, angle, radius: 10 })
const always = () => true

describe('the motor going round a circle (FUN_00449270)', () => {
  it('leaves it where the line from the objective touches it, on the side the body is on', () => {
    const m = going([100, 0])
    planCircle(m, body(0, -1), 30, 0, 5, always)
    const g = m.round
    expect(g).toMatchObject({ mode: 2, active: true, cx: 30, cy: 0, rho: 17, side: 0 })
    // θ = acos(ρ/D), D = 70, on the side of the line the body is not on.
    expect(g.exit).toBeCloseTo(-Math.acos(17 / 70) * DEG, 6)
    // Forgotten (more than 11 ticks later), with the body on the other side.
    m.round.mode = 0
    planCircle(m, body(0, 1), 30, 0, 5, always)
    expect(m.round.side).toBe(1)
    expect(m.round.exit).toBeCloseTo(Math.acos(17 / 70) * DEG, 6)
    // The target is still the objective.
    expect(m.target).toEqual([100, 0])
    expect(m.intermediate).toBe(false)
  })

  it('keeps the way it went round last while it remembers it', () => {
    const m = going([100, 0])
    planCircle(m, body(0, 1), 30, 0, 5, always)
    expect(m.round.side).toBe(1)
    // Another centre, with the body on the other side: the way remembered wins.
    planCircle(m, body(0, -1), 30, 1, 5, always)
    expect(m.round.side).toBe(1)
  })

  it('gives up on touching the same centre again: its target is where it stands', () => {
    const m = going([100, 0])
    planCircle(m, body(0, -1), 30, 0, 5, always)
    planCircle(m, body(4, -3), 30, 0, 5, always)
    expect(m.target).toEqual([4, -3])
    expect(m.intermediate).toBe(true)
    expect(m.facing).toBe(0)
    // It goes on round (the state does not change).
    expect(m.round.active).toBe(true)
  })

  it('tries the body at the centre ± ρ·(cos φ, −sin φ) for a circle of radius 2 or more', () => {
    const tried: [number, number][] = []
    const m = going([30, 100])
    // φ = 90°: the game's points are (cx, cy ∓ ρ), on the line centre–objective.
    planCircle(m, body(-5, -20), 30, 0, 5, (x, y) => {
      tried.push([x, y])
      return true
    })
    expect(tried[0]![0]).toBeCloseTo(30, 9)
    expect(tried[0]![1]).toBeCloseTo(-17, 9)
    expect(tried[1]![0]).toBeCloseTo(30, 9)
    expect(tried[1]![1]).toBeCloseTo(17, 9)
    // Only the second fits: side 1; the second does not: side 0.
    const one = going([30, 100])
    planCircle(one, body(-5, -20), 30, 0, 5, (_, y) => y > 0)
    expect(one.round.side).toBe(1)
    const two = going([30, 100])
    planCircle(two, body(5, -20), 30, 0, 5, (_, y) => y < 0)
    expect(two.round.side).toBe(0)
    // Below radius 2 (a vertex), none is tried.
    tried.length = 0
    planCircle(going([30, 100]), body(-5, -20), 30, 0, 0, (x, y) => {
      tried.push([x, y])
      return true
    })
    expect(tried).toEqual([])
  })

  it('with the objective inside the circle, pushes its target out as the game computes it', () => {
    const m = going([35, 0])
    planCircle(m, body(0, -1), 30, 0, 5, always)
    // ρ/D = 17/5: objective + (ρ/D)·(objective − centre).
    expect(m.target[0]).toBeCloseTo(35 + (17 / 5) * 5, 9)
    expect(m.target[1]).toBe(0)
    expect(m.round.exit).toBe(0)
  })
})

describe('the motor going along an edge (FUN_00448d40)', () => {
  // The edge y = 0 from A (100, 0) to B (0, 0), its normal (0, −1) out towards the body.
  const edge = [100, 0, 0, 0, 0, -1] as const

  it('does nothing with the objective more than its clearance out in front', () => {
    const m = going([50, -40])
    expect(planEdge(m, body(20, -11), ...edge)).toBe('none')
    expect(m.round.mode).toBe(0)
  })

  it('with the objective behind the edge, walks along it to the objective and fails there', () => {
    const m = going([50, 40])
    expect(planEdge(m, body(20, -11), ...edge)).toBe('round')
    const g = m.round
    // From B's end, c = radius + 2 out, towards A, up to the objective's place.
    expect(g).toMatchObject({ mode: 1, active: true, edgeSide: 0, bx: 0, by: -12, tx: 1, end: 50 })
    expect(g.ty === 0).toBe(true)
    // Along A → B is 180° (atan2(−0, −1) = −180°); towards A, 180° more.
    expect(g.heading).toBeCloseTo(0, 9)
    // Its target is in front of the objective's place, intermediate, facing the objective then.
    expect(m.target).toEqual([50, -12])
    expect(m.intermediate).toBe(true)
    expect(m.facing).toBe(1)
  })

  it('with the objective past an end, walks past that end; then its target is the objective', () => {
    const m = going([-30, 5])
    expect(planEdge(m, body(20, -11), ...edge)).toBe('round')
    expect(m.round).toMatchObject({ edgeSide: 1, bx: 100, by: -12, end: 112 })
    expect(m.round.tx).toBe(-1)
    expect(m.target).toEqual([-30, 5])
    expect(m.intermediate).toBe(false)
  })

  it('stops the GOTO when that leaves less than 2.5 to walk', () => {
    const m = going([50, 40])
    // The body right in front of the objective's place.
    expect(planEdge(m, body(50, -11), ...edge)).toBe('stop')
    expect(m.round.active).toBe(false)
    expect(m.round.mode).toBe(1)
  })
})

describe('driving round (FUN_00448210)', () => {
  it('steps along the circle by speed/ρ and faces along it', () => {
    const m = going([100, 0])
    planCircle(m, body(13, -1), 30, 0, 5, always)
    const step = driveRound(m.round, body(13, 0, 0), 2)!
    const x = 13 + step.dx
    const y = step.dy
    expect(Math.hypot(x - 30, y)).toBeCloseTo(17, 9)
    // Side 0: the polar angle grows (from 180°).
    expect(Math.atan2(y, x - 30) * DEG + 360).toBeCloseTo(180 + (2 / 17) * DEG, 6)
    expect(step.turn).toBeCloseTo(-90 + (2 / 17) * DEG, 6)
    expect(m.round.active).toBe(true)
  })

  it('is over once the polar angle crosses the exit angle, and still takes that step', () => {
    const m = going([100, 0])
    planCircle(m, body(13, -1), 30, 0, 5, always)
    const exit = m.round.exit
    const a = (exit - 1) / DEG
    const step = driveRound(m.round, body(30 + 17 * Math.cos(a), 17 * Math.sin(a)), 2)
    expect(m.round.active).toBe(false)
    expect(step).not.toBeNull()
  })

  it('steps along the edge and is over past its end', () => {
    const m = going([50, 40])
    planEdge(m, body(20, -11), 100, 0, 0, 0, 0, -1)
    const step = driveRound(m.round, body(20, -11, 0), 2)!
    expect(step.dx).toBeCloseTo(2, 9)
    expect(step.dy).toBeCloseTo(-1, 9)
    expect(m.round.active).toBe(true)
    driveRound(m.round, body(51, -12, 0), 2)
    expect(m.round.active).toBe(false)
  })

  it('asks for nothing when it remembers nothing', () => {
    expect(driveRound(freshGotoMotor(0, 0).round, body(0, 0), 2)).toBeNull()
  })
})
