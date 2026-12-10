import { describe, expect, it } from 'vitest'

import { hullEdgeContact, hullWallStep, segmentsCross } from '../hull'
import type { Point } from '../navMesh'

/** A square hull 20 across, its vertices round the way `.VOLCOLISION` gives them. */
const square: Point[] = [
  [-10, -10],
  [10, -10],
  [10, 10],
  [-10, 10],
]

/** A long hull: 40 along its facing, 10 across. */
const long: Point[] = [
  [-20, -5],
  [20, -5],
  [20, 5],
  [-20, 5],
]

describe('segmentsCross (FUN_00437540)', () => {
  it('crosses strictly inside both, and says where along each', () => {
    expect(segmentsCross([0, 0], [10, 0], [5, -5], [0, 10])).toEqual({
      crosses: true,
      t: 0.5,
      s: 0.5,
    })
    expect(segmentsCross([0, 0], [10, 0], [5, 5], [0, -10])).toMatchObject({ crosses: true })
  })

  it('does not cross at an end, nor when parallel', () => {
    expect(segmentsCross([0, 0], [10, 0], [10, -5], [0, 10]).crosses).toBe(false)
    expect(segmentsCross([0, 0], [10, 0], [0, 5], [10, 0])).toEqual({
      crosses: false,
      t: 0,
      s: 0,
    })
  })
})

describe('hullEdgeContact (FUN_0043a460, a polygon)', () => {
  it('a side, when the edge crosses it within its middle', () => {
    // The first side tested goes from the last vertex to the first: x = −10, y 10 → −10.
    expect(hullEdgeContact(0, 0, 0, square, [-20, 5], [20, 5])).toEqual({
      kind: 'hullSide',
      a: [-10, -10],
      b: [-10, 10],
    })
    expect(hullEdgeContact(0, 0, 0, square, [0, -20], [0, 20])).toEqual({
      kind: 'hullSide',
      a: [10, -10],
      b: [-10, -10],
    })
  })

  it('the nearer vertex, when it crosses a side near one of its ends', () => {
    expect(hullEdgeContact(0, 0, 0, square, [-20, 9], [20, 9])).toEqual({
      kind: 'hullVertex',
      x: -10,
      y: 10,
    })
    expect(hullEdgeContact(0, 0, 0, square, [-20, -9], [20, -9])).toEqual({
      kind: 'hullVertex',
      x: -10,
      y: -10,
    })
  })

  it('inside, when the whole edge is within the hull; none when it is out of it', () => {
    expect(hullEdgeContact(0, 0, 0, square, [-5, 0], [5, 0])).toEqual({ kind: 'inside' })
    expect(hullEdgeContact(0, 0, 0, square, [20, 0], [30, 0])).toBeNull()
    expect(hullEdgeContact(0, 0, 0, square.slice(0, 2), [-5, 0], [5, 0])).toBeNull()
  })

  it('turns the hull by its angle, clockwise, about its point', () => {
    // Facing east it reaches x = 120; facing south (90°) y = 120, and no longer x = 115.
    const across: [Point, Point] = [
      [115, 0],
      [115, 200],
    ]
    expect(hullEdgeContact(100, 100, 0, long, ...across)).not.toBeNull()
    expect(hullEdgeContact(100, 100, 90, long, ...across)).toBeNull()
    const contact = hullEdgeContact(100, 100, 90, long, [0, 105], [200, 105])
    expect(contact?.kind).toBe('hullSide')
    if (contact?.kind !== 'hullSide') return
    expect(contact.a[0]).toBeCloseTo(105, 4)
    expect(contact.a[1]).toBeCloseTo(120, 4)
    expect(contact.b[0]).toBeCloseTo(105, 4)
    expect(contact.b[1]).toBeCloseTo(80, 4)
  })
})

describe('hullWallStep (FUN_0043c720)', () => {
  // A wall along y = 0, its normal into the sector (y > 0).
  const p: Point = [0, 0]
  const n: Point = [0, 1]

  it('takes the whole step away when the edge is inside the hull', () => {
    expect(hullWallStep({ kind: 'inside' }, [0, 10], { dx: 2, dy: -3, turn: 4 }, p, n)).toEqual({
      dx: 0,
      dy: 0,
      turn: 0,
    })
  })

  it('a side: back to 0.25 in front of the wall, at least 1 out of it, and no turn', () => {
    const side = { kind: 'hullSide' as const, a: [-10, 0.1] as Point, b: [10, 0.1] as Point }
    const step = hullWallStep(side, [0, 5], { dx: 2, dy: -3, turn: 4 }, p, n)
    expect(step.dx).toBe(2)
    expect(step.dy).toBeCloseTo(1, 12)
    expect(step.turn).toBe(0)
  })

  it('a side, a step nearly along the wall: half its part along it again', () => {
    const side = { kind: 'hullSide' as const, a: [-10, 1] as Point, b: [10, 1] as Point }
    expect(hullWallStep(side, [0, 5], { dx: 2, dy: 0.1, turn: 0 }, p, n)).toEqual({
      dx: 3,
      dy: 1,
      turn: 0,
    })
  })

  it('a vertex off the centre: a step into the wall turns the hull, if by less than 15°', () => {
    const vertex = { kind: 'hullVertex' as const, x: 5, y: 0 }
    // Lever −5; not turning, it first loses half of the step into the wall.
    const still = hullWallStep(vertex, [0, 10], { dx: 0, dy: -2, turn: 0 }, p, n)
    expect(still.dx).toBe(0)
    expect(still.dy).toBeCloseTo(-0.75, 12)
    expect(still.turn).toBeCloseTo((1 / 5) * 57.29578, 4)
    // Turning, the whole step: 22.9°, too much, so it keeps its turn.
    expect(hullWallStep(vertex, [0, 10], { dx: 0, dy: -2, turn: 1 }, p, n)).toEqual({
      dx: 0,
      dy: -1.75,
      turn: 1,
    })
  })

  it('a vertex in line with the centre, or a step out of the wall: only 0.25 out', () => {
    const below = { kind: 'hullVertex' as const, x: 0, y: 0 }
    expect(hullWallStep(below, [0, 10], { dx: 1, dy: -2, turn: 3 }, p, n)).toEqual({
      dx: 1,
      dy: -1.75,
      turn: 3,
    })
    const off = { kind: 'hullVertex' as const, x: 5, y: 0 }
    expect(hullWallStep(off, [0, 10], { dx: 1, dy: 2, turn: 3 }, p, n)).toEqual({
      dx: 1,
      dy: 2.25,
      turn: 3,
    })
  })
})
