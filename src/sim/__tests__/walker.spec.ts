import { describe, expect, it } from 'vitest'

import {
  answersWalls,
  asksToMove,
  closeWalkerTick,
  freshWalkerSim,
  integrateWalker,
  makeWay,
  setPhaseMask,
  standOff,
} from '../walker'

/** One tick of the simulator with nothing in the way: integrate, then close the tick. */
function tick(sim: ReturnType<typeof freshWalkerSim>, mx: number, my: number) {
  sim.moving = asksToMove(mx, my, 0)
  integrateWalker(sim, mx, my)
  return closeWalkerTick(sim, false)
}

describe('the pedestrian simulator (SimPeaton method 15)', () => {
  it('speeds up from a standstill: 0.8, 0.96, 0.992… of the step asked', () => {
    const sim = freshWalkerSim()
    const speeds: number[] = []
    for (let i = 0; i < 4; i++) {
      tick(sim, 2.5, 0)
      speeds.push(sim.vx)
    }
    expect(speeds[0]).toBeCloseTo(2)
    expect(speeds[1]).toBeCloseTo(2.4)
    expect(speeds[2]).toBeCloseTo(2.48)
    expect(speeds[3]).toBeCloseTo(2.496)
    expect(sim.vy).toBe(0)
  })

  it('keeps 0.44 of its speed a tick when nothing is asked, and stops below 0.1', () => {
    const sim = freshWalkerSim()
    for (let i = 0; i < 20; i++) tick(sim, 2.5, 0)
    expect(sim.vx).toBeCloseTo(2.5)
    let run = 0
    const speeds: number[] = []
    for (let i = 0; i < 10; i++) {
      tick(sim, 0, 0)
      speeds.push(sim.vx)
      run += sim.vx
    }
    // 0.3·2.5·0.8 + 0.2·2.5 = 1.1, then 0.44 of that while 0.3 of it is over 0.1.
    expect(speeds[0]).toBeCloseTo(1.1)
    expect(speeds[1]).toBeCloseTo(0.484)
    expect(speeds[2]).toBeCloseTo(0.21296)
    // 0.3·0.21296 < 0.1: only 0.2 of the last is left, then the same again, then nothing.
    expect(speeds[3]).toBeCloseTo(0.042592)
    expect(speeds.slice(-3)).toEqual([0, 0, 0])
    expect(run).toBeGreaterThan(1.8)
    expect(run).toBeLessThan(1.9)
  })

  it('makes the velocity up along the step asked, and leaves one that already goes faster', () => {
    const sim = freshWalkerSim()
    sim.vx = 10
    sim.lastX = 10
    integrateWalker(sim, 2, 0)
    // 0.3·10 = 3 is already more than 2 that way: nothing is added; 0.8·3 + 0.2·10.
    expect(sim.vx).toBeCloseTo(4.4)
    // Across: what it had across is damped, and the step asked made up in full.
    const turn = freshWalkerSim()
    turn.vx = 2.5
    turn.lastX = 2.5
    integrateWalker(turn, 0, 2.5)
    expect(turn.vy).toBeCloseTo(0.8 * 2.5)
    expect(turn.vx).toBeCloseTo(0.8 * 0.75 + 0.2 * 2.5)
  })

  it('counts a tick as stuck when it was blocked, or asked to move and nothing moved it', () => {
    const sim = freshWalkerSim()
    sim.moving = true
    expect(closeWalkerTick(sim, true)).toBe(true)
    sim.moving = true
    expect(closeWalkerTick(sim, false)).toBe(true)
    // Asking nothing, standing still is no stall.
    expect(closeWalkerTick(sim, false)).toBe(false)
    expect(sim.moving).toBe(false)
    // Moving, it is not stuck, and its velocity is kept as the last one.
    expect(tick(sim, 2.5, 0)).toBe(false)
    expect([sim.lastX, sim.lastY]).toEqual([sim.vx, sim.vy])
  })

  it('asks to move over a step of 0.015 (|x| + |y|) or a turn of 0.01°', () => {
    expect(asksToMove(0.01, 0.005, 0)).toBe(false)
    expect(asksToMove(0.01, 0.006, 0)).toBe(true)
    expect(asksToMove(0, 0, 0.01)).toBe(false)
    expect(asksToMove(0, 0, 0.011)).toBe(true)
  })
})

describe('the phase mask (FUN_00460980)', () => {
  it('turns the walls off along a route, and keeps them off after it while one is touched', () => {
    const sim = freshWalkerSim()
    expect(answersWalls(sim)).toBe(true)
    setPhaseMask(sim, true)
    expect(answersWalls(sim)).toBe(false)
    // Turned on again: bit 4 goes to `sim+0xbc`.
    setPhaseMask(sim, false)
    expect(answersWalls(sim)).toBe(false)
    // Method 10 keeps it while a wall would stop the body…
    sim.wallTouched = true
    closeWalkerTick(sim, false)
    setPhaseMask(sim, false)
    expect(answersWalls(sim)).toBe(false)
    // …and clears it on the first tick with none.
    closeWalkerTick(sim, false)
    setPhaseMask(sim, false)
    expect(answersWalls(sim)).toBe(true)
  })

  it('forgets the held bit when the mask turns the walls off again', () => {
    const sim = freshWalkerSim()
    setPhaseMask(sim, true)
    setPhaseMask(sim, false)
    setPhaseMask(sim, true)
    expect(sim.wallsHeld).toBe(false)
    setPhaseMask(sim, false)
    expect(sim.wallsHeld).toBe(true)
  })
})

describe('the contacts between pedestrians (SimPeaton methods 21 and 22)', () => {
  it('asks one that stands to step aside, across the way of the one that touches it', () => {
    // The other heads east at 4 with this one ahead and south of its way: it goes on south,
    // k·(−vy, vx) with k = 1/(0.3·4 + 1).
    const k = 1 / (0.3 * 4 + 1)
    const south = freshWalkerSim()
    makeWay(south, 4, 0, 10, 3, 0, 0.1)
    expect(south.pushX).toBeCloseTo(0)
    expect(south.pushY).toBeCloseTo(4 * k)
    // North of its way, north.
    const north = freshWalkerSim()
    makeWay(north, 4, 0, 10, -3, 0, 0.1)
    expect(north.pushX).toBeCloseTo(0)
    expect(north.pushY).toBeCloseTo(-4 * k)
  })

  it('does not ask it again past k, nor one whose motor asks to move', () => {
    const sim = freshWalkerSim()
    makeWay(sim, 4, 0, 10, 3, 0, 0.1)
    makeWay(sim, 4, 0, 10, 3, 0, 0.1)
    expect(sim.pushY).toBeCloseTo(4 / 2.2)
    const moving = freshWalkerSim()
    moving.moving = true
    makeWay(moving, 4, 0, 10, 3, 0, 0.1)
    expect([moving.pushX, moving.pushY]).toEqual([0, 0])
  })

  it('adds the tie on both axes on the same spot, and k is 1 for one that stands', () => {
    const sim = freshWalkerSim()
    makeWay(sim, 0, 0, 0, 0, 0, -0.1)
    expect(sim.pushX).toBeCloseTo(-0.1)
    expect(sim.pushY).toBeCloseTo(-0.1)
  })

  it('asks one that stands, slow, to get 7.5 away from the other pedestrian', () => {
    const sim = freshWalkerSim()
    standOff(sim, 3, 4, 0.1)
    expect(sim.pushX).toBeCloseTo(-4.5)
    expect(sim.pushY).toBeCloseTo(-6)
    // Right on it, along (tie, tie).
    const same = freshWalkerSim()
    standOff(same, 0, 0.005, -0.1)
    expect(same.pushX).toBeCloseTo(7.5 / Math.SQRT2)
    expect(same.pushY).toBeCloseTo(7.5 / Math.SQRT2)
  })

  it('does not ask one that asked to move, or that goes at 0.1 or more', () => {
    const moving = freshWalkerSim()
    moving.moving = true
    standOff(moving, 3, 4, 0.1)
    const fast = freshWalkerSim()
    fast.vx = 0.1
    standOff(fast, 3, 4, 0.1)
    for (const sim of [moving, fast]) expect([sim.pushX, sim.pushY]).toEqual([0, 0])
  })

  it('moves it by what was asked on its next tick, with the motor step, and forgets it', () => {
    const sim = freshWalkerSim()
    sim.pushY = 2
    tick(sim, 2.5, 0)
    expect(sim.vx).toBeCloseTo(0.8 * 2.5)
    expect(sim.vy).toBeCloseTo(0.8 * 2)
    expect([sim.pushX, sim.pushY]).toEqual([0, 0])
    // Asked alone it does not count as the motor asking to move.
    const pushed = freshWalkerSim()
    pushed.pushX = 7.5
    expect(tick(pushed, 0, 0)).toBe(false)
    expect(pushed.vx).toBeCloseTo(6)
  })
})
