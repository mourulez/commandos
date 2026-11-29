import { describe, expect, it } from 'vitest'

import {
  buildNavMesh,
  containsPoint,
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

  it('marks the endpoints that touch a wall', () => {
    const mesh = buildNavMesh(ringSec())
    // Edge between cells (0,0) and (1,0): x = 100, y 0..100. (100,100) is a corner of the rock,
    // (100,0) is on the outer border of the map.
    const portal = mesh.sectors[0]!.portals.find((p) => p.to === 1)!
    expect([portal.left, portal.right]).toContainEqual([100, 100])
    expect(portal.leftWall && portal.rightWall).toBe(true)
  })

  it('orients portals left/right as seen from inside', () => {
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
    // Looking east from cell 0. `cross` uses the y-up convention, so its "left" is +y: on the
    // y-down map that is the south side.
    const portal = mesh.sectors[0]!.portals[0]!
    expect(portal.left).toEqual([100, 100])
    expect(portal.right).toEqual([100, 0])
  })

  it('does not link sectors with a step higher than MAX_STEP', () => {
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
    expect(mesh.sectors[0]!.component).not.toBe(mesh.sectors[1]!.component)
  })

  it('splits the walkable area into connected components', () => {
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
    expect(mesh.sectors[0]!.component).toBe(0)
    expect(mesh.sectors[1]!.component).toBe(1)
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
