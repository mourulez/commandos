import { describe, expect, it } from 'vitest'

import {
  buildNavMesh,
  containsPoint,
  inwardNormal,
  isTargetSector,
  isWalkableSector,
  locate,
  nearestWalkablePoint,
  sectorZ,
} from '../navMesh'
import { gridSec, ringSec } from './fixtures'

describe('isWalkableSector', () => {
  it('follows the game: not flag 4 and not deep water', () => {
    expect(isWalkableSector({ flags: 384, typeId: 0 })).toBe(true)
    expect(isWalkableSector({ flags: 384, typeId: 1 })).toBe(true)
    expect(isWalkableSector({ flags: 384, typeId: 2 })).toBe(true)
    expect(isWalkableSector({ flags: 384, typeId: 4 })).toBe(true)
    expect(isWalkableSector({ flags: 384, typeId: 3 })).toBe(false)
    expect(isWalkableSector({ flags: 388, typeId: 0 })).toBe(false)
  })
})

describe('buildNavMesh', () => {
  it('links walkable neighbours through their shared edge, never into a rock', () => {
    const mesh = buildNavMesh(ringSec())
    const corner = mesh.sectors[0]!
    expect(corner.portals.map((p) => p.to).sort()).toEqual([1, 3])
    const north = mesh.sectors[1]!
    expect(north.portals.map((p) => p.to).sort()).toEqual([0, 2])
    expect(mesh.sectors[4]!.walkable).toBe(false)
    expect(mesh.sectors[4]!.portals).toEqual([])
  })

  it('keeps 11 off a portal end near a wall and 4 elsewhere', () => {
    const ring = buildNavMesh(ringSec())
    // Edge between cells (0,0) and (1,0): x = 100, y 0..100. (100,100) is a corner of the rock,
    // (100,0) is on the outer border of the map.
    const portal = ring.sectors[0]!.portals.find((p) => p.to === 1)!
    expect([portal.pClearance, portal.qClearance]).toEqual([11, 11])
    expect(portal.route).toBe(true)
    // In the middle of a 3 × 3 field, nothing that cannot be crossed is within 11.
    const cells = []
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cells.push({ c, r })
    const field = buildNavMesh(gridSec(cells))
    const inner = field.sectors[4]!.portals.find((p) => p.to === 5)!
    expect([inner.pClearance, inner.qClearance]).toEqual([4, 4])
  })

  it('leaves out of routes a portal narrower than its two clearances', () => {
    // A corridor 20 wide: both ends of the shared edge are on walls, 11 + 11 > 20.
    const mesh = buildNavMesh(
      gridSec(
        [
          { c: 0, r: 0 },
          { c: 1, r: 0 },
        ],
        2,
        1,
        20,
      ),
    )
    expect(mesh.sectors[0]!.portals[0]!.route).toBe(false)
  })

  it('keeps the ends of a portal in the order of its sector, and every neighbour', () => {
    const mesh = buildNavMesh(
      gridSec(
        [
          { c: 0, r: 0 },
          { c: 1, r: 0 },
        ],
        2,
        1,
      ),
    )
    // Cell 0 goes (0,0) → (100,0) → (100,100) → (0,100): its edge 1 is the shared one.
    const portal = mesh.sectors[0]!.portals[0]!
    expect(portal.edge).toBe(1)
    expect(portal.p).toEqual([100, 0])
    expect(portal.q).toEqual([100, 100])
    expect(mesh.sectors[0]!.neighbours).toEqual([-1, 1, -1, -1])
    expect(mesh.sectors[1]!.neighbours).toEqual([-1, -1, -1, 0])
  })

  it('steps up at most 15 and down at most 20', () => {
    const stepped = buildNavMesh(
      gridSec(
        [
          { c: 0, r: 0 },
          { c: 1, r: 0, bz: 18 },
        ],
        2,
        1,
      ),
    )
    expect(stepped.sectors[0]!.portals).toEqual([])
    expect(stepped.sectors[1]!.portals.map((p) => p.to)).toEqual([0])
  })

  it('does not link sectors with a step higher than that', () => {
    const mesh = buildNavMesh(
      gridSec(
        [
          { c: 0, r: 0 },
          { c: 1, r: 0, bz: 70 },
        ],
        2,
        1,
      ),
    )
    expect(mesh.sectors[0]!.portals).toEqual([])
    expect(mesh.sectors[1]!.portals).toEqual([])
  })
})

describe('locate', () => {
  it('finds the sector under a point', () => {
    const mesh = buildNavMesh(ringSec())
    expect(locate(mesh, 50, 50)).toBe(0)
    expect(locate(mesh, 250, 250)).toBe(8)
    expect(locate(mesh, 150, 150)).toBe(4)
    expect(locate(mesh, -10, 50)).toBe(-1)
  })
})

describe('isTargetSector', () => {
  it('also rules out flag 8, which the walker cannot step into either', () => {
    expect(isTargetSector({ flags: 384, typeId: 0 })).toBe(true)
    expect(isTargetSector({ flags: 384, typeId: 1 })).toBe(true)
    expect(isTargetSector({ flags: 392, typeId: 0 })).toBe(false)
    expect(isTargetSector({ flags: 388, typeId: 0 })).toBe(false)
    expect(isTargetSector({ flags: 384, typeId: 3 })).toBe(false)
  })
})

describe('inwardNormal', () => {
  it('is the unit normal of an edge pointing into its sector', () => {
    const mesh = buildNavMesh(ringSec())
    const [nx, ny] = inwardNormal(mesh.sectors[0]!, 1)
    expect(nx).toBeCloseTo(-1)
    expect(ny).toBeCloseTo(0)
  })
})

describe('sectorZ', () => {
  it('evaluates the plane z = kx·x + ky·y + bz', () => {
    expect(sectorZ({ kx: 0.5, ky: -1, bz: 10 }, 4, 2)).toBe(10)
  })
})

describe('containsPoint', () => {
  it('includes the edges', () => {
    const square: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ]
    expect(containsPoint(square, 5, 5)).toBe(true)
    expect(containsPoint(square, 10, 5)).toBe(true)
    expect(containsPoint(square, 11, 5)).toBe(false)
  })
})

describe('nearestWalkablePoint', () => {
  it('returns the point itself on walkable ground', () => {
    const mesh = buildNavMesh(ringSec())
    expect(nearestWalkablePoint(mesh, 30, 40)).toEqual({ point: [30, 40], sector: 0 })
  })

  it('moves a point in a rock to the nearest edge, just inside a walkable sector', () => {
    const mesh = buildNavMesh(ringSec())
    const near = nearestWalkablePoint(mesh, 150, 110)!
    expect(near.point[1]).toBeLessThan(100)
    expect(near.point[1]).toBeGreaterThan(99)
    expect(locate(mesh, ...near.point)).toBe(near.sector)
  })
})
