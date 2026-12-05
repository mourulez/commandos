import { describe, expect, it } from 'vitest'

import { buildNavMesh, type Point } from '../navMesh'
import { correctDestination, findPath } from '../path'
import { gridSec, ringSec } from './fixtures'

/** Points every `step` units along the polyline start → points. */
function sample(start: Point, points: Point[], step = 1): Point[] {
  const out: Point[] = []
  let prev = start
  for (const p of points) {
    const d = Math.hypot(p[0] - prev[0], p[1] - prev[1])
    for (let t = 0; t <= d; t += step) {
      out.push([prev[0] + ((p[0] - prev[0]) * t) / d, prev[1] + ((p[1] - prev[1]) * t) / d])
    }
    prev = p
  }
  return out
}

describe('findPath', () => {
  it('goes straight across open ground, one route point per edge just past it', () => {
    const mesh = buildNavMesh(ringSec())
    const route = findPath(mesh, [20, 50], 0, [280, 60])!
    expect(route.sectors).toEqual([0, 1, 2])
    expect(route.exact).toBe(true)
    expect(route.points).toHaveLength(3)
    // Where the straight line meets x = 100 and x = 200, one unit into the next sector.
    expect(route.points[0]![0]).toBeCloseTo(101)
    expect(route.points[0]![1]).toBeCloseTo(20 + 30 + (10 * 80) / 260, 1)
    expect(route.points[1]![0]).toBeCloseTo(201)
    expect(route.points[2]).toEqual([280, 60])
  })

  it('goes around a rock, 11 off its corners', () => {
    const mesh = buildNavMesh(ringSec())
    const start: Point = [50, 150]
    const route = findPath(mesh, start, 3, [250, 150])!
    expect(route.sectors[0]).toBe(3)
    expect(route.sectors[route.sectors.length - 1]).toBe(5)
    // Never inside the rock (100..200 × 100..200).
    for (const [x, y] of sample(start, route.points)) {
      expect(x > 100 && x < 200 && y > 100 && y < 200).toBe(false)
    }
    // One point per edge crossed (3→0→1→2→5) and the goal. Each edge end at the rock is cut
    // by 11, so the path turns 11 away from its corners.
    expect(route.points).toHaveLength(5)
    expect(route.points).toContainEqual([89, 100])
    expect(route.points).toContainEqual([100, 89])
    expect(route.points).toContainEqual([200, 89])
    expect(route.points).toContainEqual([211, 100])
  })

  it('moves an order into a rock to the nearest edge, 8 into the sector beyond', () => {
    const mesh = buildNavMesh(ringSec())
    const route = findPath(mesh, [50, 50], 0, [150, 120])!
    expect(route.exact).toBe(false)
    expect(route.goal).toEqual([150, 92])
    expect(route.sectors).toEqual([0, 1])
  })

  it('stops at the shore of deep water', () => {
    const mesh = buildNavMesh(
      gridSec(
        [
          { c: 0, r: 0 },
          { c: 1, r: 0, typeId: 3 },
        ],
        2,
        1,
      ),
    )
    const route = findPath(mesh, [50, 50], 0, [180, 50])!
    expect(route.exact).toBe(false)
    expect(route.points).toEqual([[92, 50]])
  })

  it('has no route to another island, nor off the sectors', () => {
    const mesh = buildNavMesh(
      gridSec(
        [
          { c: 0, r: 0 },
          { c: 2, r: 0 },
        ],
        3,
        1,
      ),
    )
    expect(findPath(mesh, [50, 50], 0, [250, 50])).toBeNull()
    expect(findPath(mesh, [50, 50], 0, [350, 50])).toBeNull()
  })

  it('turns at the inner corner of an L, on the two edges next to it', () => {
    const mesh = buildNavMesh(
      gridSec([
        { c: 0, r: 0 },
        { c: 1, r: 0 },
        { c: 2, r: 0 },
        { c: 2, r: 1 },
        { c: 2, r: 2 },
      ]),
    )
    const route = findPath(mesh, [50, 50], 0, [250, 250])!
    expect(route.sectors).toEqual([0, 1, 2, 3, 4])
    // The inner corner is (200, 100). Each edge end next to it is cut by 11: the funnel turns at
    // (200, 89) on the edge x = 200 and at (211, 100) on the edge y = 100, both unshifted. The
    // edges before and after get the crossing of the straight line, one unit past them.
    const [a, b, c, d, goal] = route.points
    // (50, 50) → (200, 89) meets x = 100 at y = 63; (211, 100) → (250, 250) meets y = 200 at x = 237.
    expect(a![0]).toBeCloseTo(101)
    expect(a![1]).toBeCloseTo(63)
    expect(b).toEqual([200, 89])
    expect(c).toEqual([211, 100])
    expect(d![0]).toBeCloseTo(237)
    expect(d![1]).toBeCloseTo(201)
    expect(goal).toEqual([250, 250])
  })

  it('wades straight across shallow water: the cost factor of every sector is 1', () => {
    // Row 0 has water in the middle, row 1 is land. The game's route search costs water like
    // land (`sector+0x1c` = 1.0 as loaded), so the route goes through it.
    const cells = [
      { c: 0, r: 0 },
      { c: 1, r: 0, typeId: 1 },
      { c: 2, r: 0 },
      { c: 0, r: 1 },
      { c: 1, r: 1 },
      { c: 2, r: 1 },
    ]
    const mesh = buildNavMesh(gridSec(cells, 3, 2))
    const route = findPath(mesh, [90, 95], 0, [210, 95])!
    expect(route.sectors).toEqual([0, 1, 2])
  })
})

describe('correctDestination', () => {
  /** A 3 × 3 field with a 2 × 2 rock in its bottom-right corner (cells 4, 5, 7, 8). */
  function cornerRock() {
    const rock = 388
    return buildNavMesh(
      gridSec([
        { c: 0, r: 0 },
        { c: 1, r: 0 },
        { c: 2, r: 0 },
        { c: 0, r: 1 },
        { c: 1, r: 1, flags: rock },
        { c: 2, r: 1, flags: rock },
        { c: 0, r: 2 },
        { c: 1, r: 2, flags: rock },
        { c: 2, r: 2, flags: rock },
      ]),
    )
  }

  it('keeps 4 off the ends of the edge it moves the destination to', () => {
    const mesh = buildNavMesh(ringSec())
    // (200, 199) and (199, 200) tie: the first edge in order, x = 200 towards cell 5, wins. The
    // point is 99 along an edge of 100, so it goes back to 96, then 8 into cell 5.
    expect(correctDestination(mesh, 4, [199, 199], [50, 50])).toEqual({
      point: [208, 196],
      sector: 5,
    })
  })

  it('crosses rock sectors towards the character with the game test, which is no intersection', () => {
    const mesh = cornerRock()
    // From (250, 250) towards (50, 150) the edge test first passes on the top edge of cell 4:
    // the point lands at x = 175 there, which is not on the line, and 8 into cell 1.
    expect(correctDestination(mesh, 8, [250, 250], [50, 150])).toEqual({
      point: [175, 92],
      sector: 1,
    })
    // A straight line in x or y never passes it: den = ex·dx − ey·dy is 0 on every edge.
    expect(correctDestination(mesh, 8, [250, 250], [50, 250])).toBeNull()
    expect(correctDestination(mesh, 8, [250, 250], [250, 50])).toBeNull()
  })
})
