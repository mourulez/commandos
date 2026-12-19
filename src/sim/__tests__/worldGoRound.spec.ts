// The soldiers' motor on a direct order (MSGO_MOTOR_GOTO, MotorAndante) going round what its body
// touches: a barrel or a trap (method 34), a CHOQ volume (method 33). See goRound.ts.

import { describe, expect, it } from 'vitest'

import type { Obstacle } from '../nav/obstacles'
import type { World } from '../world'
import { barrel, beret, soldier, world } from './fixtures'

const TRUNK: Obstacle = { x: 300, y: 150, z: 0, height: 159, polygon: null, radius: 5 }
const ROCK: Obstacle = {
  x: 300,
  y: 150,
  z: 0,
  height: 159,
  polygon: [
    [280, 130],
    [320, 130],
    [320, 170],
    [280, 170],
  ],
  radius: Math.hypot(20, 20),
}

/** Steps until the soldier's GOTO is over, noting the go-rounds it started. */
function run(w: World, id: string, ticks = 600) {
  const u = w.unit(id)!
  const rounds: { mode: number; cx: number; cy: number }[] = []
  let active = false
  for (let i = 0; i < ticks && u.goto.pending; i++) {
    w.step()
    const g = u.goto.round
    if (g.active && !active) rounds.push({ mode: g.mode, cx: g.cx, cy: g.cy })
    active = g.active
  }
  return { u, rounds }
}

describe('a soldier going round on a direct order', () => {
  it('goes round a barrel in its way (method 34) and reaches its point', () => {
    const w = world([soldier('S', 50)], [barrel('X', 300)])
    w.order({ type: 'moveTo', unit: 'S', x: 550, y: 150, run: false, direct: true })
    const { u, rounds } = run(w, 'S')
    expect(rounds[0]).toEqual({ mode: 2, cx: 300, cy: 150 })
    expect(u.goto.pending).toBe(false)
    expect(u.goto.reached).toEqual([550, 150])
    expect(Math.hypot(u.x - 550, u.y - 150)).toBeLessThan(3)
    expect(w.arrivedAt(u, 550, 150)).toBe(true)
  })

  it('goes round a CHOQ trunk (method 33) and reaches its point', () => {
    const w = world([soldier('S', 50)], [], undefined, { obstacles: [TRUNK] })
    w.order({ type: 'moveTo', unit: 'S', x: 550, y: 150, run: false, direct: true })
    const { u, rounds } = run(w, 'S')
    expect(rounds[0]).toEqual({ mode: 2, cx: 300, cy: 150 })
    expect(u.goto.reached).toEqual([550, 150])
  })

  it('goes along the face of a CHOQ polygon and past its end to a point beyond it', () => {
    const w = world([soldier('S', 200)], [], undefined, { obstacles: [ROCK] })
    w.order({ type: 'moveTo', unit: 'S', x: 550, y: 200, run: false, direct: true })
    const u = w.unit('S')!
    let along = false
    for (let i = 0; i < 600 && u.goto.pending; i++) {
      w.step()
      if (u.goto.round.active && u.goto.round.mode === 1) along = true
      // Never into the rock.
      expect(u.x < 280 - 9 || u.x > 320 + 9 || u.y < 130 - 9 || u.y > 170 + 9).toBe(true)
    }
    expect(along).toBe(true)
    expect(u.goto.reached).toEqual([550, 200])
  })

  it('gives its order up against the face of a polygon with its point behind it', () => {
    const w = world([soldier('S', 50)], [], undefined, { obstacles: [ROCK] })
    w.order({ type: 'moveTo', unit: 'S', x: 550, y: 150, run: false, direct: true })
    const { u } = run(w, 'S')
    expect(u.goto.pending).toBe(false)
    expect(u.goto.reached).toBeNull()
    expect(u.x).toBeLessThan(280)
    expect(w.arrivedAt(u, 550, 150)).toBe(false)
  })

  it('goes on round when it is given the same point again every tick, as a patrol does', () => {
    const w = world([soldier('S', 50)], [barrel('X', 300)])
    const u = w.unit('S')!
    const rounds: number[] = []
    for (let i = 0; i < 600 && !w.arrivedAt(u, 550, 150); i++) {
      w.order({ type: 'moveTo', unit: 'S', x: 550, y: 150, run: false, direct: true })
      w.step()
      if (u.goto.round.active) rounds.push(i)
    }
    expect(rounds.length).toBeGreaterThan(5)
    // Without breaks: one go-round, not one restarted every tick.
    expect(rounds[rounds.length - 1]! - rounds[0]!).toBe(rounds.length - 1)
    expect(w.arrivedAt(u, 550, 150)).toBe(true)
  })

  it('does not go round on a walking order along a route (a commando)', () => {
    const w = world([beret(50)], [barrel('X', 300)])
    w.command({ type: 'moveTo', unit: 'A', x: 550, y: 150, run: false })
    const a = w.unit('A')!
    for (let i = 0; i < 600 && (i === 0 || a.path.length > 0); i++) {
      w.step()
      expect(a.goto.round.active).toBe(false)
    }
  })

  it('reports a point within reach at once and goes on with what it was doing', () => {
    const w = world([soldier('S', 50)])
    w.order({ type: 'moveTo', unit: 'S', x: 550, y: 150, run: false, direct: true })
    w.step()
    const u = w.unit('S')!
    w.order({ type: 'moveTo', unit: 'S', x: u.x + 1, y: 150, run: false, direct: true })
    expect(u.goto.reached).toEqual([u.x + 1, 150])
    expect(u.goto.objective).toEqual([550, 150])
    expect(u.goto.pending).toBe(true)
  })
})
