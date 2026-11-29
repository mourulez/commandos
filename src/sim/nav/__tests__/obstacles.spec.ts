import { describe, expect, it } from 'vitest'

import { buildNavMesh, segmentWalkable, type Point } from '../navMesh'
import { obstaclesFromVol, ObstacleField, type Obstacle } from '../obstacles'
import { findPath } from '../path'
import { gridSec, ringSec } from './fixtures'

/** The commando's cylinder (`.VOLCOLISION [ CILINDRO [ .R 10 .H 40 ] ]`). */
const BODY = { radius: 10, height: 40 }

/** A strip of ground 1000 × 100 (x 0..1000, y 0..100). */
const strip = () =>
  buildNavMesh(
    gridSec(
      Array.from({ length: 10 }, (_, c) => ({ c, r: 0 })),
      10,
      1,
    ),
  )

/** A tree trunk as in CHOQ0000.VOL: a circle of radius 5, 159 high. */
const trunk = (x: number, y: number, z = 0): Obstacle => ({
  x,
  y,
  z,
  height: 159,
  polygon: null,
  radius: 5,
})

/** Points every `step` units along the polyline start → points. */
function sample(start: Point, points: readonly Point[], step = 0.5): Point[] {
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

describe('obstaclesFromVol', () => {
  it('reads a RADIO volume as a circle and one with points as a polygon in world space', () => {
    const [circle, poly, ...rest] = obstaclesFromVol([
      { cx: 1400, cy: 3053, cz: 0, height: 159, points: [], radius: 5 },
      {
        cx: 286,
        cy: 2986,
        cz: 0,
        height: 125,
        points: [
          [-2, -9],
          [9, 3],
          [2, 9],
          [-9, -2],
        ],
      },
      { cx: 0, cy: 0, cz: 0, height: 10, points: [] },
    ])
    expect(circle).toEqual({ x: 1400, y: 3053, z: 0, height: 159, polygon: null, radius: 5 })
    expect(poly!.polygon).toEqual([
      [284, 2977],
      [295, 2989],
      [288, 2995],
      [277, 2984],
    ])
    expect(poly!.radius).toBeCloseTo(Math.hypot(9, 3))
    // Neither points nor radius: nothing to collide with.
    expect(rest).toEqual([])
  })
})

describe('segmentWalkable', () => {
  it('follows the segment from sector to sector', () => {
    const mesh = buildNavMesh(ringSec())
    expect(segmentWalkable(mesh, [20, 50], [280, 60])).toBe(true)
    expect(segmentWalkable(mesh, [50, 20], [50, 280])).toBe(true)
    // Across the rock in the middle.
    expect(segmentWalkable(mesh, [20, 150], [280, 150])).toBe(false)
    // Diagonally, cutting the rock's corner.
    expect(segmentWalkable(mesh, [50, 150], [160, 60])).toBe(false)
    // Exactly through the rock's corner, from a cell to the one that only shares that vertex.
    expect(segmentWalkable(mesh, [50, 150], [150, 50])).toBe(true)
    expect(segmentWalkable(mesh, [50, 50], [250, 50])).toBe(true)
  })
})

describe('routes around obstacles', () => {
  it('goes around a trunk in the way, keeping the body clear of it', () => {
    const mesh = strip()
    const obstacles = new ObstacleField(mesh, [trunk(300, 50)])
    const start: Point = [50, 50]
    const route = findPath(mesh, start, 0, [950, 50], { obstacles, body: BODY })!
    expect(route.exact).toBe(true)
    expect(route.points[route.points.length - 1]).toEqual([950, 50])
    expect(route.points.length).toBeGreaterThan(1)
    for (const [x, y] of sample(start, route.points)) {
      expect(Math.hypot(x - 300, y - 50)).toBeGreaterThanOrEqual(15 - 1e-6)
    }
  })

  it('leaves the route alone when the trunk is off to the side', () => {
    const mesh = strip()
    const obstacles = new ObstacleField(mesh, [trunk(300, 80)])
    const route = findPath(mesh, [50, 50], 0, [950, 50], { obstacles, body: BODY })!
    expect(route.points).toEqual([[950, 50]])
  })

  it('ignores an obstacle above the character', () => {
    const mesh = strip()
    const obstacles = new ObstacleField(mesh, [trunk(300, 50, 60)])
    const route = findPath(mesh, [50, 50], 0, [950, 50], { obstacles, body: BODY })!
    expect(route.points).toEqual([[950, 50]])
  })

  it('stops just outside a trunk when ordered onto it', () => {
    const mesh = strip()
    const obstacles = new ObstacleField(mesh, [trunk(300, 50)])
    const route = findPath(mesh, [50, 50], 0, [302, 50], { obstacles, body: BODY })!
    expect(route.exact).toBe(false)
    const [x, y] = route.points[route.points.length - 1]!
    expect(Math.hypot(x - 300, y - 50)).toBeGreaterThanOrEqual(15)
    expect(Math.hypot(x - 300, y - 50)).toBeLessThan(17)
  })

  it('goes around a polygon', () => {
    const mesh = strip()
    const [poly] = obstaclesFromVol([
      {
        cx: 500,
        cy: 50,
        cz: 0,
        height: 125,
        points: [
          [1, -10],
          [8, 7],
          [-1, 10],
          [-8, -6],
        ],
      },
    ])
    const obstacles = new ObstacleField(mesh, [poly!])
    const start: Point = [50, 50]
    const route = findPath(mesh, start, 0, [950, 50], { obstacles, body: BODY })!
    for (const p of sample(start, route.points)) {
      expect(obstacles.pushOut(p[0], p[1], 0, BODY)).toEqual(p)
    }
  })

  it('finds a way between two trunks too close to pass between', () => {
    const mesh = strip()
    const obstacles = new ObstacleField(mesh, [trunk(300, 40), trunk(300, 62)])
    const start: Point = [50, 50]
    const route = findPath(mesh, start, 0, [950, 50], { obstacles, body: BODY })!
    for (const [x, y] of sample(start, route.points)) {
      expect(Math.hypot(x - 300, y - 40)).toBeGreaterThanOrEqual(15 - 1e-6)
      expect(Math.hypot(x - 300, y - 62)).toBeGreaterThanOrEqual(15 - 1e-6)
      expect(y).toBeGreaterThanOrEqual(0)
      expect(y).toBeLessThanOrEqual(100)
    }
  })
})

describe('pushOut', () => {
  it('moves a body out of a trunk along the shortest way', () => {
    const obstacles = new ObstacleField(strip(), [trunk(300, 50)])
    const [x, y] = obstacles.pushOut(290, 52, 0, BODY)
    expect(Math.hypot(x - 300, y - 50)).toBeCloseTo(15)
    expect(x).toBeLessThan(290)
    expect(obstacles.pushOut(280, 50, 0, BODY)).toEqual([280, 50])
  })

  it('moves a body out of a polygon through the nearest side', () => {
    const square: Obstacle = {
      x: 300,
      y: 50,
      z: 0,
      height: 100,
      polygon: [
        [290, 40],
        [310, 40],
        [310, 60],
        [290, 60],
      ],
      radius: Math.hypot(10, 10),
    }
    const obstacles = new ObstacleField(strip(), [square])
    const [x, y] = obstacles.pushOut(285, 50, 0, BODY)
    expect(x).toBeCloseTo(280)
    expect(y).toBeCloseTo(50)
  })
})
