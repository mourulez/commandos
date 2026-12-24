import { describe, expect, it } from 'vitest'

import {
  bodyWallContact,
  buildNavMesh,
  containsPoint,
  inwardNormal,
  isTargetSector,
  isWalkableSector,
  locate,
  navMeshFor,
  nearestWalkablePoint,
  overlapsType,
  sectorZ,
  sectorsUnder,
  steppedSectors,
  traceCentre,
  wallContact,
  type WallTouch,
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

  it('diving, only water, shallow or deep, and still never flag 4', () => {
    expect(isWalkableSector({ flags: 384, typeId: 1 }, true)).toBe(true)
    expect(isWalkableSector({ flags: 384, typeId: 3 }, true)).toBe(true)
    expect(isWalkableSector({ flags: 384, typeId: 0 }, true)).toBe(false)
    expect(isWalkableSector({ flags: 384, typeId: 2 }, true)).toBe(false)
    expect(isWalkableSector({ flags: 388, typeId: 3 }, true)).toBe(false)
    expect(isTargetSector({ flags: 384, typeId: 3 }, true)).toBe(true)
    expect(isTargetSector({ flags: 392, typeId: 3 }, true)).toBe(false)
  })
})

describe('navMeshFor', () => {
  /** Ground, shallow water, deep water, ground. */
  const strip = () =>
    buildNavMesh(
      gridSec(
        [0, 1, 3, 0].map((typeId, c) => ({ c, r: 0, typeId })),
        4,
        1,
      ),
    )

  it("a diver's graph links the water and leaves the land out", () => {
    const walker = strip()
    expect(walker.sectors.map((s) => s.portals.map((p) => p.to))).toEqual([[1], [0], [], []])
    const diver = navMeshFor(walker, true)
    expect(diver.diving).toBe(true)
    expect(diver.sectors.map((s) => s.walkable)).toEqual([false, true, true, false])
    expect(diver.sectors.map((s) => s.portals.map((p) => p.to))).toEqual([[], [2], [1], []])
    expect(diver.grid).toBe(walker.grid)
    // The walker's own graph is left as it was, and asking for it again gives it back.
    expect(walker.sectors[2]!.walkable).toBe(false)
    expect(navMeshFor(walker, false)).toBe(walker)
  })
})

describe('sectorsUnder', () => {
  it('the sectors a body overlaps', () => {
    const mesh = buildNavMesh(
      gridSec(
        [0, 1, 3].map((typeId, c) => ({ c, r: 0, typeId })),
        3,
        1,
      ),
    )
    expect(sectorsUnder(mesh, 150, 50, 10)).toEqual([1])
    expect(sectorsUnder(mesh, 195, 50, 10)).toEqual([1, 2])
    expect(sectorsUnder(mesh, 105, 50, 10)).toEqual([0, 1])
    expect(sectorsUnder(mesh, 500, 50, 10)).toEqual([])
  })
})

describe('steppedSectors', () => {
  /** Land, shallow water, deep water, each 100 wide; the land may be up a wall. */
  const strip = (up = 0) =>
    buildNavMesh(
      gridSec(
        [0, 1, 3].map((typeId, c) => ({ c, r: 0, typeId, ...(c === 0 && up ? { bz: up } : {}) })),
        3,
        1,
      ),
    )

  it("a diver's: not the land, however much his body is over it, but the deep water, yes", () => {
    const mesh = navMeshFor(strip(), true)
    expect(steppedSectors(mesh, 101, 50, 0, 10, 1)).toEqual([1])
    expect(steppedSectors(mesh, 150, 50, 0, 10, 1)).toEqual([1])
    expect(steppedSectors(mesh, 195, 50, 0, 10, 1)).toEqual([2, 1])
  })

  it("a walker's: the land he can step on, not what is a wall to him", () => {
    expect(steppedSectors(strip(), 105, 50, 0, 10, 1)).toEqual([0, 1])
    expect(steppedSectors(strip(16), 105, 50, 0, 10, 1)).toEqual([1])
    expect(steppedSectors(strip(), 195, 50, 0, 10, 1)).toEqual([1])
  })

  it('nothing off the map', () => {
    expect(steppedSectors(strip(), 500, 50, 0, 10, -1)).toEqual([])
  })
})

describe('overlapsType', () => {
  it('a body over a sector of that type, whoever could step on it', () => {
    const mesh = buildNavMesh(
      gridSec(
        [0, 1, 3].map((typeId, c) => ({ c, r: 0, typeId })),
        3,
        1,
      ),
    )
    expect(overlapsType(mesh, 0, 105, 50, 10)).toBe(true)
    expect(overlapsType(mesh, 0, 111, 50, 10)).toBe(false)
    expect(overlapsType(mesh, 3, 195, 50, 10)).toBe(true)
    expect(overlapsType(mesh, 3, 105, 50, 10)).toBe(false)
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

describe('wallContact', () => {
  const ring = buildNavMesh(ringSec())

  it('touches the edge of a rock within the radius + 0.01', () => {
    // Cell 1 (x 100..200, y 0..100) goes round to (200,100) → (100,100), the edge on the rock.
    const contact = wallContact(ring, 150, 92, 0, 10, 1, 1)!
    expect(contact).toMatchObject({ kind: 'edge', x: 200, y: 100, ny: -1 })
    expect(contact.kind === 'edge' && Math.abs(contact.nx)).toBe(0)
    expect(wallContact(ring, 150, 89.9, 0, 10, 1, 1)).toBeNull()
  })

  it('is not stopped by an edge it can cross, and finds the corner behind it', () => {
    // Near (100,100) the edges of cell 0 lead to cells 1 and 3; from cell 1 the corner of the
    // rock is closer than the radius.
    expect(wallContact(ring, 95, 95, 0, 10, 0, 0)).toEqual({ kind: 'vertex', x: 100, y: 100 })
    expect(wallContact(ring, 50, 95, 0, 10, 0, 0)).toBeNull()
  })

  it('lets the body into a sector it is already in', () => {
    expect(wallContact(ring, 150, 92, 0, 10, 1, 4)).toBeNull()
  })

  it('stops a step up of more than 15, not a step down', () => {
    const mesh = buildNavMesh(
      gridSec(
        [
          { c: 0, r: 0 },
          { c: 1, r: 0, bz: 18 },
        ],
        2,
        1,
      ),
    )
    expect(wallContact(mesh, 95, 50, 0, 10, 0, 0)).toEqual({
      kind: 'edge',
      x: 100,
      y: 0,
      nx: -1,
      ny: 0,
    })
    expect(wallContact(mesh, 105, 50, 18, 10, 1, 1)).toBeNull()
  })
})

describe('traceCentre', () => {
  // Three cells in a row; the middle one has flag 4.
  const mesh = buildNavMesh(
    gridSec(
      [
        { c: 0, r: 0, typeId: 1 },
        { c: 1, r: 0, typeId: 1, flags: 388 },
        { c: 2, r: 0, typeId: 0 },
      ],
      3,
      1,
    ),
  )
  const open = () => true
  const noFlag4 = (s: { flags: number }) => (s.flags & 4) === 0

  it('crosses into the sectors its rule lets it, and stops at the first it does not', () => {
    expect(traceCentre(mesh, [50, 50], [250, 50], 0, open)).toBeNull()
    expect(traceCentre(mesh, [50, 50], [150, 50], 0, noFlag4)).toEqual({ t: 0.5, nx: -1, ny: 0 })
  })

  it('stops at an edge with nothing behind it; does nothing out of the mesh', () => {
    expect(traceCentre(mesh, [250, 50], [350, 50], 2, open)).toEqual({ t: 0.5, nx: -1, ny: 0 })
    expect(traceCentre(mesh, [50, 50], [60, 50], -1, open)).toBeUndefined()
  })
})

describe('bodyWallContact', () => {
  // Water, water, land.
  const mesh = buildNavMesh(
    gridSec(
      [
        { c: 0, r: 0, typeId: 1 },
        { c: 1, r: 0, typeId: 1 },
        { c: 2, r: 0, typeId: 0 },
      ],
      3,
      1,
    ),
  )
  const hull = {
    kind: 'polygon' as const,
    radius: Math.hypot(20, 5),
    vertices: [
      [-20, -5],
      [20, -5],
      [20, 5],
      [-20, 5],
    ] as [number, number][],
  }
  const intoLand = (t: WallTouch) => mesh.sectors[t.neighbour]?.typeId !== 1

  it("stops a hull at the first edge its bumper says, with the hull's half of the contact", () => {
    // The bow's corner (205, 45) is across x = 200, the edge into the land.
    expect(bodyWallContact(mesh, 185, 50, 0, hull, 1, intoLand)).toMatchObject({
      sector: 1,
      neighbour: 2,
      p: [200, 0],
      nx: -1,
      contact: { kind: 'hullVertex', x: 205, y: 45 },
    })
    // Turned across, the same hull is short of it.
    expect(bodyWallContact(mesh, 185, 50, 90, hull, 1, intoLand)).toBeNull()
  })

  it('goes on through the edges it is let across, and tells of every edge it touches', () => {
    const touched: [number, boolean][] = []
    const found = bodyWallContact(mesh, 115, 50, 0, hull, 1, intoLand, (t, stopped) =>
      touched.push([t.neighbour, stopped]),
    )
    expect(found).toBeNull()
    expect(touched).toEqual([[0, false]])
  })

  it('touches with a round body as a walker does', () => {
    const round = { kind: 'circle' as const, radius: 10 }
    expect(bodyWallContact(mesh, 192, 50, 0, round, 1, intoLand)?.contact).toEqual({
      kind: 'edge',
      x: 200,
      y: 0,
      nx: -1,
      ny: 0,
    })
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
