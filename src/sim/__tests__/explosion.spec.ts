import { describe, expect, it } from 'vitest'

import {
  BARREL_BLAST,
  IMPACT,
  blastAround,
  blastReachesBody,
  blastReachesVolume,
  blastTouches,
  blowsUp,
  bodyTouches,
  explodesBarrel,
  explosionLine,
  impactTypeByName,
  type Blast,
  type Reachable,
} from '../explosion'
import { buildNavMesh, locate } from '../nav/navMesh'
import { gridSec, type CellSpec } from '../nav/__tests__/fixtures'

/** Ten cells of 100 × 100 by three rows; maybe a wall 200 high in a cell, maybe a cell missing. */
function mesh(wall?: [number, number], hole?: [number, number]) {
  const cells: CellSpec[] = []
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 10; c++) {
      if (hole && hole[0] === c && hole[1] === r) continue
      cells.push(wall && wall[0] === c && wall[1] === r ? { c, r, bz: 200 } : { c, r })
    }
  return buildNavMesh(gridSec(cells, 10, 3))
}

const blast = (x: number, y: number, z = 0, radius = 100): Blast => ({
  x,
  y,
  z,
  sector: -1,
  type: IMPACT.minorBlast,
  radius,
  power: 20000,
  from: null,
})
const placed = (m: ReturnType<typeof mesh>, b: Blast): Blast => ({
  ...b,
  sector: locate(m, b.x, b.y, b.z),
})

const cylinder = (x: number, y: number, z = 0, radius = 10, height = 60): Reachable => ({
  x,
  y,
  z,
  sector: -1,
  volume: { kind: 'cylinder', radius, height },
})

describe('the impact types', () => {
  it('are the table at 0x76afc0, by name and case ignored', () => {
    expect(impactTypeByName('BOMBA')).toBe(IMPACT.bomb)
    expect(impactTypeByName('explosionmenor')).toBe(IMPACT.minorBlast)
    expect(impactTypeByName('EXPLOTACASA')).toBe(0x11)
    expect(impactTypeByName('NADA')).toBe(-1)
  })

  it('blow things up: not the knife, the trap, a bite or electricity (FUN_004d5e50)', () => {
    for (const type of [0, 1, 2, 3, 5, 0xa, 0xb, 0x10, 0x11]) expect(blowsUp(type)).toBe(true)
    for (const type of [4, 6, 7, 8, 9, 0xc, 0xd, 0xe, 0xf]) expect(blowsUp(type)).toBe(false)
  })

  it('make a barrel explode: those, electricity and the flamethrower too', () => {
    expect(explodesBarrel(IMPACT.electric)).toBe(true)
    expect(explodesBarrel(IMPACT.flamethrower)).toBe(true)
    expect(explodesBarrel(IMPACT.knife)).toBe(false)
    expect(explodesBarrel(IMPACT.trap)).toBe(false)
    expect(BARREL_BLAST).toEqual({ type: 2, radius: 100, power: 20000 })
  })
})

describe('the explosion touches a volume (FUN_0061efe0)', () => {
  it('a cylinder closer across than the radius: its own radius does not count', () => {
    expect(blastTouches(blast(0, 0), cylinder(99, 0, 0, 50))).toBe(true)
    expect(blastTouches(blast(0, 0), cylinder(100, 0, 0, 50))).toBe(false)
  })

  it('heights: a cylinder of the radius high, its middle at the point', () => {
    // The explosion's volume goes from -50 to 50.
    expect(blastTouches(blast(0, 0), cylinder(0, 0, 50))).toBe(true)
    expect(blastTouches(blast(0, 0), cylinder(0, 0, 51))).toBe(false)
    expect(blastTouches(blast(0, 0), cylinder(0, 0, -110, 10, 60))).toBe(true)
    expect(blastTouches(blast(0, 0), cylinder(0, 0, -111, 10, 60))).toBe(false)
  })

  it('a prism: the point inside, or an edge or a corner closer than the radius', () => {
    const square = (x0: number, y0: number, side: number): Reachable => ({
      x: x0 + side / 2,
      y: y0 + side / 2,
      z: 0,
      sector: -1,
      volume: {
        kind: 'prism',
        height: 80,
        points: [
          [x0, y0],
          [x0 + side, y0],
          [x0 + side, y0 + side],
          [x0, y0 + side],
        ],
      },
    })
    expect(blastTouches(blast(50, 50), square(0, 0, 100))).toBe(true)
    expect(blastTouches(blast(0, 0), square(99, -50, 100))).toBe(true)
    expect(blastTouches(blast(0, 0), square(100, -50, 100))).toBe(false)
    // Off a corner: 71 × √2 ≈ 100.4.
    expect(blastTouches(blast(0, 0), square(70, 70, 100))).toBe(true)
    expect(blastTouches(blast(0, 0), square(71, 71, 100))).toBe(false)
  })
})

describe('the line of an explosion (FUN_00612840)', () => {
  it('crosses flat ground, but not a sector higher than the line', () => {
    const flat = mesh()
    const walled = mesh([3, 1])
    const at = (m: ReturnType<typeof mesh>, x: number) => locate(m, x, 150, 0)
    expect(explosionLine(flat, [250, 150, 0], at(flat, 250), [450, 150, 40], at(flat, 450))).toBe(
      true,
    )
    expect(
      explosionLine(walled, [250, 150, 0], at(walled, 250), [450, 150, 40], at(walled, 450)),
    ).toBe(false)
    // Into the high sector itself, it gets there.
    expect(
      explosionLine(walled, [250, 150, 0], at(walled, 250), [350, 150, 40], at(walled, 350)),
    ).toBe(true)
  })

  it('stops at an edge with nothing behind, and from nowhere', () => {
    const holed = mesh(undefined, [3, 1])
    expect(explosionLine(holed, [250, 150, 0], locate(holed, 250, 150, 0), [450, 150, 40], 0)).toBe(
      false,
    )
    expect(explosionLine(holed, [250, 150, 0], -1, [260, 150, 0], 0)).toBe(false)
  })
})

describe('a character touches an element (FUN_0043f4a0 → FUN_0043e170)', () => {
  const body = (x: number, z = 0) => ({ x, y: 0, z, radius: 10, height: 40 })
  const element = {
    x: 0,
    y: 0,
    z: 100,
    volume: { kind: 'cylinder' as const, radius: 10, height: 50 },
  }

  it('across, closer than their two radii', () => {
    expect(bodyTouches(body(19.9, 100), element)).toBe(true)
    expect(bodyTouches(body(20, 100), element)).toBe(false)
  })

  it("high: the element's foot at most at the character's top, the character's foot below its top", () => {
    expect(bodyTouches(body(0, 60), element)).toBe(true)
    expect(bodyTouches(body(0, 59.9), element)).toBe(false)
    expect(bodyTouches(body(0, 149.9), element)).toBe(true)
    expect(bodyTouches(body(0, 150), element)).toBe(false)
  })
})

describe('around the explosion (FUN_0043f300 → FUN_0043e170)', () => {
  const body = (x: number, y: number, z = 0) => ({ x, y, z, radius: 10, height: 40 })

  it("across, closer than its radius and the body's together", () => {
    expect(blastAround(blast(0, 0), body(109, 0))).toBe(true)
    expect(blastAround(blast(0, 0), body(110, 0))).toBe(false)
    expect(blastAround(blast(0, 0), body(0, 109.9))).toBe(true)
    expect(blastAround(blast(0, 0), body(0, 110))).toBe(false)
    // A circle, not a square.
    expect(blastAround(blast(0, 0), body(78, 78))).toBe(false)
    expect(blastAround(blast(0, 0), body(77, 77))).toBe(true)
  })

  it("high: the body's foot no higher than the point and the radius, its top above the point", () => {
    expect(blastAround(blast(0, 0, 100), body(0, 0, 200))).toBe(true)
    expect(blastAround(blast(0, 0, 100), body(0, 0, 201))).toBe(false)
    expect(blastAround(blast(0, 0, 100), body(0, 0, 61))).toBe(true)
    expect(blastAround(blast(0, 0, 100), body(0, 0, 60))).toBe(false)
  })

  it('with the body first (the dust, FUN_0043f4a0): touching its top is enough', () => {
    expect(blastAround(blast(0, 0, 40), body(0, 0, 0))).toBe(false)
    expect(blastAround(blast(0, 0, 40), body(0, 0, 0), true)).toBe(true)
    expect(blastAround(blast(0, 0, 40.1), body(0, 0, 0), true)).toBe(false)
    expect(blastAround(blast(0, 0, 100), body(0, 0, 199.9), true)).toBe(true)
    expect(blastAround(blast(0, 0, 100), body(0, 0, 200), true)).toBe(false)
  })
})

describe('the explosion reaches', () => {
  it('a body whose top is less than 1 away across, whatever its height', () => {
    const m = mesh()
    const at = (z: number) => ({ x: 0.5, y: 0.5, z, height: 40, sector: -1 })
    expect(blastReachesBody(m, blast(0, 0, 40), at(0))).toBe(true)
    expect(blastReachesBody(m, blast(0, 0, 0), at(140))).toBe(true)
    expect(blastReachesBody(m, blast(0, 0, 0), { ...at(0), x: 1 })).toBe(false)
  })

  it('a tree right above or below its point, less than 1 away across', () => {
    const m = mesh()
    expect(blastReachesVolume(m, blast(0, 0, 0), cylinder(0.5, 0, 150))).toBe(true)
    expect(blastReachesVolume(m, blast(0, 0, 0), cylinder(1, 0, 150))).toBe(false)
  })

  it('a body by the line to its top, which a wall stops', () => {
    const body = (m: ReturnType<typeof mesh>) => ({
      x: 450,
      y: 150,
      z: 0,
      height: 40,
      sector: locate(m, 450, 150, 0),
    })
    const flat = mesh()
    const walled = mesh([3, 1])
    expect(blastReachesBody(flat, placed(flat, blast(250, 150)), body(flat))).toBe(true)
    expect(blastReachesBody(walled, placed(walled, blast(250, 150)), body(walled))).toBe(false)
  })

  it('a tree from 40 above the point to where the line leaves its volume, which a wall stops', () => {
    const tree = (m: ReturnType<typeof mesh>) => ({
      ...cylinder(450, 150),
      sector: locate(m, 450, 150, 0),
    })
    const flat = mesh()
    const walled = mesh([3, 1])
    expect(blastReachesVolume(flat, placed(flat, blast(250, 150)), tree(flat))).toBe(true)
    expect(blastReachesVolume(walled, placed(walled, blast(250, 150)), tree(walled))).toBe(false)
  })
})
