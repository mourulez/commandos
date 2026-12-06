import { describe, expect, it } from 'vitest'

import { buildNavMesh, type Point } from '../nav/navMesh'
import { gridSec, type CellSpec } from '../nav/__tests__/fixtures'
import { createVision, visionCone } from '../vision'
import { conePieces, sectorVisionFlags, type ConePiece } from '../visionCone'

/** A 10 × 10 field of 100-unit cells, some of them changed. */
function field(changes: CellSpec[] = []) {
  const cells: CellSpec[] = []
  for (let r = 0; r < 10; r++)
    for (let c = 0; c < 10; c++) cells.push(changes.find((x) => x.c === c && x.r === r) ?? { c, r })
  return buildNavMesh(gridSec(cells, 10, 10))
}

const sectorAt = (c: number, r: number) => r * 10 + c

/** Looking east from (150, 550), on the ground, eyes 29 up. */
function cone(range: number, aperture: number) {
  const vision = createVision({ range, aperture, head: 0, height: 150, eyes: 29, turn: 90 })
  return visionCone({ x: 150, y: 550, z: 0, angle: 0 }, vision)
}

const area = (points: readonly Point[]) =>
  Math.abs(
    points.reduce((sum, [x0, y0], i) => {
      const [x1, y1] = points[(i + 1) % points.length]!
      return sum + x0 * y1 - x1 * y0
    }, 0) / 2,
  )

function inside(points: readonly Point[], x: number, y: number) {
  let hit = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i]!
    const [xj, yj] = points[j]!
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit
  }
  return hit
}

const zoneAt = (pieces: ConePiece[], x: number, y: number) =>
  pieces.find((p) => inside(p.points, x, y))?.near ?? null

describe('sectorVisionFlags', () => {
  it('keeps the file flags & 0x3dc, 0x100 only on a sector that is not walkable, 1 on a slope', () => {
    expect(sectorVisionFlags({ kx: 0, ky: 0, flags: 384 })).toBe(0x80)
    expect(sectorVisionFlags({ kx: 0, ky: 0, flags: 388 })).toBe(0x184)
    expect(sectorVisionFlags({ kx: 0, ky: 0, flags: 276 })).toBe(0x114)
    expect(sectorVisionFlags({ kx: 0.1, ky: 0, flags: 385 })).toBe(0x81)
  })
})

describe('conePieces', () => {
  it('fills the triangle on open ground, near up to half the range in depth', () => {
    const pieces = conePieces(field(), cone(400, 40), sectorAt(1, 5))
    const near = pieces.filter((p) => p.near).reduce((s, p) => s + area(p.points), 0)
    const far = pieces.filter((p) => !p.near).reduce((s, p) => s + area(p.points), 0)
    const tan = Math.tan((20 * Math.PI) / 180)
    expect(near).toBeCloseTo(200 * 200 * tan, 1)
    expect(far).toBeCloseTo(400 * 400 * tan - 200 * 200 * tan, 1)
    expect(zoneAt(pieces, 250, 550)).toBe(true)
    expect(zoneAt(pieces, 450, 550)).toBe(false)
    expect(zoneAt(pieces, 549, 550)).toBe(false)
    expect(zoneAt(pieces, 560, 550)).toBeNull()
  })

  it('draws the triangle whole on the eyes’ sector when all the ground is at their height', () => {
    const pieces = conePieces(field(), cone(400, 40), sectorAt(1, 5))
    expect(pieces).toHaveLength(2)
    expect(pieces.every((p) => p.sector === sectorAt(1, 5))).toBe(true)
  })

  it('cuts sector by sector the spans that reach a sector at another height', () => {
    const mesh = field([{ c: 3, r: 5, bz: -10 }])
    const pieces = conePieces(mesh, cone(400, 40), sectorAt(1, 5))
    const lower = pieces.filter((p) => p.sector === sectorAt(3, 5))
    expect(lower.length).toBeGreaterThan(0)
    for (const piece of pieces) {
      const { x0, y0, x1, y1 } = mesh.sectors[piece.sector]!.bounds
      for (const [x, y] of piece.points) {
        expect(x).toBeGreaterThanOrEqual(x0 - 1e-6)
        expect(x).toBeLessThanOrEqual(x1 + 1e-6)
        expect(y).toBeGreaterThanOrEqual(y0 - 1e-6)
        expect(y).toBeLessThanOrEqual(y1 + 1e-6)
      }
    }
    // The same area as uncut.
    const total = pieces.reduce((s, p) => s + area(p.points), 0)
    expect(total).toBeCloseTo(400 * 400 * Math.tan((20 * Math.PI) / 180), 1)
  })

  it('merges a straight wall made of several edges into one span', () => {
    const wall = [4, 5, 6].map((r) => ({ c: 4, r, flags: 276 }))
    const pieces = conePieces(field(wall), cone(800, 40), sectorAt(1, 5))
    // One triangle up to the wall, 250 deep: all of it near.
    expect(pieces).toHaveLength(1)
    expect(pieces[0]!.near).toBe(true)
    expect(area(pieces[0]!.points)).toBeCloseTo(250 * 250 * Math.tan((20 * Math.PI) / 180), 1)
  })

  it('stops at an occluder (16) and casts its shadow behind it', () => {
    const mesh = field([{ c: 4, r: 5, flags: 276 }])
    const pieces = conePieces(mesh, cone(800, 40), sectorAt(1, 5))
    // Straight behind the block, and a line that crosses it: hidden.
    expect(zoneAt(pieces, 700, 550)).toBeNull()
    expect(zoneAt(pieces, 700, 480)).toBeNull()
    // Inside the cone, past the block on a line that misses it: seen.
    expect(zoneAt(pieces, 700, 380)).toBe(false)
    // Nothing drawn on the block itself (not walkable with 256).
    expect(pieces.some((p) => p.sector === sectorAt(4, 5))).toBe(false)
  })

  it('stops at a sector above the eyes, not at one below them', () => {
    const high = conePieces(field([{ c: 4, r: 5, bz: 30 }]), cone(800, 40), sectorAt(1, 5))
    expect(zoneAt(high, 700, 550)).toBeNull()
    const low = conePieces(field([{ c: 4, r: 5, bz: 28 }]), cone(800, 40), sectorAt(1, 5))
    expect(zoneAt(low, 700, 550)).toBe(false)
  })

  it('stops at the edge of the map', () => {
    const pieces = conePieces(field(), cone(2000, 40), sectorAt(1, 5))
    for (const piece of pieces)
      for (const [x] of piece.points) expect(x).toBeLessThanOrEqual(1000 + 1e-6)
    // Half of 2000 is past the map: all of it is near.
    expect(zoneAt(pieces, 950, 550)).toBe(true)
  })

  it('gives nothing off the mesh', () => {
    expect(conePieces(field(), cone(400, 40), -1)).toEqual([])
  })
})
