import { describe, expect, it } from 'vitest'

import { buildNavMesh, type Point } from '../navMesh'
import { findPath, funnel } from '../path'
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
  it('goes straight across open ground, without zigzagging between sector centres', () => {
    const mesh = buildNavMesh(ringSec())
    const route = findPath(mesh, [20, 50], 0, [280, 60])!
    expect(route.points).toEqual([[280, 60]])
    expect(route.sectors).toEqual([0, 1, 2])
    expect(route.exact).toBe(true)
  })

  it('goes around a rock, keeping clear of its corners', () => {
    const mesh = buildNavMesh(ringSec())
    const start: Point = [50, 150]
    const route = findPath(mesh, start, 3, [250, 150], { clearance: 5 })!
    expect(route.sectors[0]).toBe(3)
    expect(route.sectors[route.sectors.length - 1]).toBe(5)
    // Never inside the rock (100..200 × 100..200).
    for (const [x, y] of sample(start, route.points)) {
      expect(x > 100 && x < 200 && y > 100 && y < 200).toBe(false)
    }
    // Every corner keeps about 5 units off the rock (each narrowed portal chamfers a corner).
    const corners = route.points.slice(0, -1)
    expect(corners.length).toBeGreaterThanOrEqual(2)
    expect(corners.length).toBeLessThanOrEqual(4)
    for (const [x, y] of corners) {
      const dx = Math.max(100 - x, 0, x - 200)
      const dy = Math.max(100 - y, 0, y - 200)
      expect(Math.hypot(dx, dy)).toBeGreaterThan(3.5)
    }
  })

  it('sends an order into a rock to the nearest walkable point', () => {
    const mesh = buildNavMesh(ringSec())
    const route = findPath(mesh, [50, 50], 0, [150, 120])!
    expect(route.exact).toBe(false)
    const end = route.points[route.points.length - 1]!
    expect(end[1]).toBeLessThan(100)
    expect(end[0]).toBeCloseTo(150)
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
    expect(route.points[0]![0]).toBeLessThan(100)
    expect(route.points[0]![0]).toBeGreaterThan(99)
  })

  it('sends an order to another island to the nearest point of its own', () => {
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
    const route = findPath(mesh, [50, 50], 0, [250, 50])!
    expect(route.exact).toBe(false)
    expect(route.sectors).toEqual([0])
    expect(route.points[0]![0]).toBeLessThan(100)
  })

  it('prefers dry land when wading costs more', () => {
    // Row 0 has water in the middle, row 1 is land: wading across is shorter, the detour over
    // land is cheaper when water costs enough.
    const cells = [
      { c: 0, r: 0 },
      { c: 1, r: 0, typeId: 1 },
      { c: 2, r: 0 },
      { c: 0, r: 1 },
      { c: 1, r: 1 },
      { c: 2, r: 1 },
    ]
    const mesh = buildNavMesh(gridSec(cells, 3, 2))
    const route = findPath(mesh, [90, 95], 0, [210, 95], { clearance: 0, waterCost: 4 })!
    expect(route.sectors).toContain(4)
    expect(route.sectors).not.toContain(1)
  })
})

describe('funnel', () => {
  it('pulls the string around an L-shaped corridor corner', () => {
    // Corridor going east along y 0..10, then south along x 90..100.
    const points = funnel(
      [5, 5],
      [95, 95],
      [
        // Left/right in the y-up convention of `cross`: +y going east, −x going south.
        { left: [50, 10], right: [50, 0] },
        { left: [90, 10], right: [90, 0] },
        { left: [90, 10], right: [100, 10] },
        { left: [90, 50], right: [100, 50] },
      ],
    )
    expect(points).toEqual([
      [90, 10],
      [95, 95],
    ])
  })

  it('is a single segment when nothing is in the way', () => {
    expect(funnel([0, 0], [10, 0], [{ left: [5, 5], right: [5, -5] }])).toEqual([[10, 0]])
  })

  it('still ends at the destination when it is the start', () => {
    expect(funnel([3, 4], [3, 4], [])).toEqual([[3, 4]])
  })
})
