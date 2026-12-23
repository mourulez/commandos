import { describe, expect, it } from 'vitest'

import { backToPathSectors, GRID_CELL, seekBackToPath, seekToPoint } from '../gridSeek'
import { buildNavMesh, segmentWalkable, traceSegment, type Point } from '../navMesh'
import {
  deflect,
  obstaclesFromVol,
  ObstacleField,
  orbit,
  polygonContact,
  slide,
  type Obstacle,
} from '../obstacles'
import { gridSec, ringSec } from './fixtures'

/** The commando's cylinder (`.VOLCOLISION [ CILINDRO [ .R 10 .H 40 ] ]`). */
const BODY = { radius: 10, height: 40 }

/** A field of 1000 × 300 (three rows of ten sectors). */
const field3 = () => {
  const cells = []
  for (let r = 0; r < 3; r++) for (let c = 0; c < 10; c++) cells.push({ c, r })
  return buildNavMesh(gridSec(cells, 10, 3))
}

/** A tree trunk as in CHOQ0000.VOL: a circle of radius 5, 159 high. */
const trunk = (x: number, y: number, z = 0): Obstacle => ({
  x,
  y,
  z,
  height: 159,
  polygon: null,
  radius: 5,
})

const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])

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
    expect(circle).toEqual({
      id: 'choq:0',
      x: 1400,
      y: 3053,
      z: 0,
      height: 159,
      polygon: null,
      radius: 5,
    })
    expect(poly!.id).toBe('choq:1')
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

describe('traceSegment', () => {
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
  })

  it('says where a step meets a wall, with the normal pointing back in', () => {
    const mesh = buildNavMesh(ringSec())
    const hit = traceSegment(mesh, [80, 150], [120, 150])!
    expect(hit.t).toBeCloseTo(0.5)
    expect(hit.nx).toBeCloseTo(-1)
    expect(hit.ny).toBeCloseTo(0)
    expect(traceSegment(mesh, [20, 50], [80, 50])).toBeNull()
  })
})

describe('contact', () => {
  it('touches a trunk when closer than the two radii, and only at its height', () => {
    const field = new ObstacleField([trunk(300, 50), trunk(500, 50, 60)])
    expect(field.contact(285, 50, 0, BODY)).toBeNull()
    expect(field.contact(286, 50, 0, BODY)).toMatchObject({
      obstacle: 0,
      kind: 'circle',
      radius: 5,
    })
    // The second trunk starts at 60, above a 40-high body on the ground.
    expect(field.contact(500, 45, 0, BODY)).toBeNull()
    expect(field.contact(500, 45, 30, BODY)).toMatchObject({ obstacle: 1 })
  })

  it('tells a polygon edge from a vertex', () => {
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
    const field = new ObstacleField([square])
    const edge = field.contact(282, 50, 0, BODY)
    expect(edge).toMatchObject({ kind: 'edge', x: 290, y: 50, nx: -1 })
    expect(edge?.kind === 'edge' && edge.ny).toBeCloseTo(0)
    expect(field.contact(284, 34, 0, BODY)).toMatchObject({ kind: 'vertex', x: 290, y: 40 })
  })
})

describe('a circle against a polygon (FUN_0043db30)', () => {
  // The truck of MAPA0000 in its place (docs/motor/obstaculos-choq.md, example 1).
  const HULL: Point[] = [
    [1105.661, 2937.024],
    [1228.228, 3039.87],
    [1189.66, 3085.832],
    [1067.093, 2982.986],
  ]

  it('is the edge in front of the centre, with its ends as the game writes them', () => {
    const edge = polygonContact(HULL, 1077.24, 2957.42, 10)
    if (edge?.kind !== 'edge') throw new Error('not an edge')
    expect([edge.ax, edge.ay, edge.bx, edge.by]).toEqual([1105.661, 2937.024, 1067.093, 2982.986])
    expect(edge.nx).toBeCloseTo(-0.766, 3)
    expect(edge.ny).toBeCloseTo(-0.643, 3)
    expect(Math.hypot(edge.x - 1077.24, edge.y - 2957.42)).toBeCloseTo(8.66, 2)
  })

  it('is the vertex past the ends of the edges, nearer than the radius', () => {
    expect(polygonContact(HULL, 1109.3, 2928.6, 10)).toEqual({
      kind: 'vertex',
      x: 1105.661,
      y: 2937.024,
    })
    expect(polygonContact(HULL, 1109.3, 2926, 10)).toBeNull()
  })

  it('with the centre inside, is a vertex near it or neither, and that leaves no step', () => {
    expect(polygonContact(HULL, 1140, 3005, 10)).toEqual({ kind: 'inside' })
    expect(polygonContact(HULL, 1105.8, 2938, 10)).toMatchObject({ kind: 'vertex' })
    expect(deflect({ kind: 'inside' }, [1140, 3005], 2, 1, BODY)).toEqual([0, 0])
  })
})

describe('step correction', () => {
  it('orbits a trunk: onto the circle, as far as the step was long, on its side', () => {
    const p: Point = [285, 50]
    const [vx, vy] = orbit(p, 2.5, 0.5, 300, 50, 15.01)
    const next: Point = [p[0] + vx, p[1] + vy]
    expect(dist(next, [300, 50])).toBeCloseTo(15.01)
    expect(Math.hypot(vx, vy)).toBeCloseTo(Math.hypot(2.5, 0.5))
    // Heading slightly down (+y): it goes round that way.
    expect(next[1]).toBeGreaterThan(50)
    expect(orbit(p, 2.5, -0.5, 300, 50, 15.01)[1]).toBeLessThan(0)
  })

  it('goes straight out to the circle when the step is too short to reach round it', () => {
    const [vx, vy] = orbit([290, 50], 0.5, 0, 300, 50, 15.01)
    expect(vx).toBeCloseTo(-5.01)
    expect(vy).toBeCloseTo(0)
  })

  it('right on the centre, takes the way from three numbers of the physics generator', () => {
    // FUN_0043cd70: d² < 0.0001 counts as 0.01 away; the step gets r·0.5/32767 − 0.25 and each
    // component of the direction r·0.2/32767 − 0.1, not made unit again. On the circle (c = 1),
    // the point is the centre plus ρ times that direction.
    const draws = [32767, 32767, 0]
    let used = 0
    const random = () => draws[used++]!
    const [vx, vy] = orbit([300, 50], 0, 0, 300, 50, 20.01, random)
    expect(used).toBe(3)
    expect(vx).toBeCloseTo(20.01 * 0.1)
    expect(vy).toBeCloseTo(-20.01 * 0.1)
    // Without a generator (OURS): out to the east, the whole radius.
    const [ex, ey] = orbit([300, 50], 0, 0, 300, 50, 20.01)
    expect(ex).toBeCloseTo(20.01)
    expect(ey).toBeCloseTo(0)
  })

  it('slides along an edge at the radius + 0.1, no further than the step', () => {
    const edge = { x: 290, y: 50, nx: -1, ny: 0 }
    const [vx, vy] = slide([281, 50], 2, 3, edge, 10)
    expect(281 + vx).toBeCloseTo(279.9)
    expect(50 + vy).toBeCloseTo(53)
    // Hardly any progress along the edge: no step.
    expect(slide([281, 50], 2, 0.05, edge, 10)).toEqual([0, 0])
    // A vertex is orbited like a point.
    const [ox, oy] = deflect({ kind: 'vertex', x: 290, y: 40 }, [282, 34], 2, 0, BODY)
    expect(dist([282 + ox, 34 + oy], [290, 40])).toBeCloseTo(10.01)
  })
})

describe('grid search', () => {
  it('SeekToPoint gets round a trunk through free cells, ending on the cell of the goal', () => {
    const mesh = field3()
    const field = new ObstacleField([trunk(300, 150)])
    const from: Point = [285, 150]
    const to: Point = [400, 150]
    const cells = seekToPoint(mesh, field, from, to)!
    expect(cells).not.toBeNull()
    // The goal falls on a cell corner: the path ends at that cell's centre.
    expect(cells[cells.length - 1]).toEqual([to[0] + GRID_CELL / 2, to[1] + GRID_CELL / 2])
    for (const c of cells) expect(dist(c, [300, 150])).toBeGreaterThanOrEqual(14.75 + 5)
  })

  it('SeekToPoint leaves out an obstacle on the destination when asked', () => {
    const mesh = field3()
    const field = new ObstacleField([trunk(300, 150), trunk(402, 152)])
    expect(seekToPoint(mesh, field, [285, 150], [400, 150])).toBeNull()
    expect(seekToPoint(mesh, field, [285, 150], [400, 150], true)).not.toBeNull()
  })

  it('SeekBackToPath reaches a cell well inside a route sector past the obstacle', () => {
    const mesh = field3()
    const field = new ObstacleField([{ ...trunk(300, 150), radius: 30 }])
    // Middle row: sectors 10..19, x 0..1000. Bumped at x 255; the route goes on east.
    const route = [12, 13, 14, 15]
    const aims = backToPathSectors(mesh, route, 2, field.obstacles[0]!)
    expect(aims).toEqual([14, 15])
    const cells = seekBackToPath(mesh, field, [255, 150], 0, [13, 14, 15])!
    expect(cells).not.toBeNull()
    const [x, y] = cells[cells.length - 1]!
    expect(x).toBeGreaterThanOrEqual(305)
    expect(y).toBeGreaterThan(100)
  })
})
