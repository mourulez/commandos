// The pieces an explosion throws (FUN_00483bd0, FUN_00483990, FUN_00483060) and how they fly
// (ClassAcBoundAround, FUN_004e5da0).

import { describe, expect, it } from 'vitest'

import {
  createDebris,
  debrisAnim,
  DEBRIS_LIFE,
  houseDebris,
  stepDebris,
  vehicleDebris,
  type DebrisEdge,
  type DebrisGround,
  type DebrisLaunch,
} from '../debris'
import { footprintSeed } from '../footprints'

const SEED = footprintSeed('PSTExpl')

/** A square sector from x0 to x1 (and y 0 to 100) at height `z`; water if told. */
interface Square {
  x0: number
  x1: number
  z: number
  water?: boolean
}

/** Square sectors side by side; their edges with the normal into the sector. */
function ground(squares: Square[]): DebrisGround {
  const edges = (s: Square): DebrisEdge[] => [
    { from: [s.x0, 0], normal: [0, 1] },
    { from: [s.x1, 0], normal: [-1, 0] },
    { from: [s.x1, 100], normal: [0, -1] },
    { from: [s.x0, 100], normal: [1, 0] },
  ]
  const inside = (s: Square, x: number, y: number) => x >= s.x0 && x <= s.x1 && y >= 0 && y <= 100
  return {
    inside: (i, x, y) => inside(squares[i]!, x, y),
    locate: (x, y) => squares.findIndex((s) => inside(s, x, y)),
    floor: (i) => squares[i]!.z,
    water: (i) => squares[i]!.water ?? false,
    edges: (i) => edges(squares[i]!),
  }
}

const piece = (over: Partial<DebrisLaunch> = {}): DebrisLaunch => ({
  anim: 'TEJAGRIS',
  sequence: 'TEJAGRIS',
  at: [50, 50, 0],
  speed: [0, 0, 10],
  gravity: -1,
  fleeting: true,
  late: true,
  ...over,
})

describe('the debris of a house (FUN_00483bd0)', () => {
  it('knows the ANMs of the EXTRAINFO ids (the table at 0x772bc8): none for 0 and from 35 on', () => {
    expect(debrisAnim(0)).toBeNull()
    expect(debrisAnim(1)).toBe('TEJAGRIS')
    expect(debrisAnim(17)).toBe('MADEGRIS')
    expect(debrisAnim(27)).toBe('CHAPGRIS')
    expect(debrisAnim(34)).toBe('BISMROT6')
    expect(debrisAnim(35)).toBeNull()
  })

  it('throws 8 pieces of its ANM, its sequences in turn, round the centre, upwards; they go', () => {
    const sequences = ['TEJAGRIS', 'TEJAGRIS1', 'TEJAGRIS2']
    const [pieces, seed] = houseDebris(SEED, [100, 200, 30], 'TEJAGRIS', sequences, 8, 20)
    expect(seed).not.toBe(SEED)
    expect(pieces.map((p) => p.sequence)).toEqual([
      'TEJAGRIS',
      'TEJAGRIS1',
      'TEJAGRIS2',
      'TEJAGRIS',
      'TEJAGRIS1',
      'TEJAGRIS2',
      'TEJAGRIS',
      'TEJAGRIS1',
    ])
    for (const p of pieces) {
      expect(p.anim).toBe('TEJAGRIS')
      expect(p.fleeting).toBe(true)
      // ±20 across, 0–39 up; −5…4 across and 10–19 up; its gravity −1.5…−0.501.
      expect(p.at[0] - 100).toBeGreaterThanOrEqual(-20)
      expect(p.at[0] - 100).toBeLessThan(20)
      expect(p.at[1] - 200).toBeGreaterThanOrEqual(-20)
      expect(p.at[1] - 200).toBeLessThan(20)
      expect(p.at[2] - 30).toBeGreaterThanOrEqual(0)
      expect(p.at[2] - 30).toBeLessThan(40)
      for (const v of p.speed.slice(0, 2)) {
        expect(v).toBeGreaterThanOrEqual(-5)
        expect(v).toBeLessThan(5)
      }
      expect(p.speed[2]).toBeGreaterThanOrEqual(10)
      expect(p.speed[2]).toBeLessThan(20)
      expect(p.gravity).toBeGreaterThanOrEqual(-1.5)
      expect(p.gravity).toBeLessThan(-0.5)
      expect(Number.isInteger(p.at[0]) && Number.isInteger(p.speed[2])).toBe(true)
    }
  })

  it('throws none with no sequence, or with a height whose half is 0', () => {
    expect(houseDebris(SEED, [0, 0, 0], 'X', [], 8, 20)[0]).toEqual([])
    expect(houseDebris(SEED, [0, 0, 0], 'X', ['A'], 8, 1)).toEqual([[], SEED])
  })
})

describe('the debris of a vehicle (FUN_00483990)', () => {
  const has = (n: number) => (s: string) =>
    Array.from({ length: n }, (_, i) => `EXPLOSIONPIECE${i + 1}`).includes(s)

  it('throws its EXPLOSIONPIECE2, 3… and back to 1 after the last; they stay', () => {
    const [pieces] = vehicleDebris(SEED, [600, 150, 0], 'CAMION', has(5), 10, 20)
    expect(pieces.map((p) => p.sequence.slice('EXPLOSIONPIECE'.length))).toEqual(
      '2345123451'.split(''),
    )
    for (const p of pieces) {
      expect(p.anim).toBe('CAMION')
      expect(p.fleeting).toBe(false)
      expect(Math.abs(p.at[0] - 600)).toBeLessThanOrEqual(10)
      expect(Math.abs(p.at[1] - 150)).toBeLessThanOrEqual(10)
      expect(p.at[2]).toBeGreaterThanOrEqual(0)
      expect(p.at[2]).toBeLessThan(20)
    }
  })

  it('throws none if its ANM has no EXPLOSIONPIECE1', () => {
    expect(vehicleDebris(SEED, [0, 0, 0], 'X', () => false, 10, 20)).toEqual([[], SEED])
  })
})

describe('a piece flying (ClassAcBoundAround)', () => {
  const flat = ground([{ x0: 0, x1: 1000, z: 0 }])

  it('rises and falls with its gravity, bounces keeping 0.8 across and −0.4 up, and stops under 1', () => {
    const d = createDebris('P', piece({ speed: [2, 0, 10], gravity: -1 }), 0)
    // The gravity is added before it moves.
    stepDebris(d, flat)
    expect([d.x, d.z, d.vz]).toEqual([52, 9, 9])
    // Up 9 + 8 + … + 0 and down to 0 in 19 ticks; on the 20th it would be at −10: it bounces.
    for (let i = 0; i < 18; i++) stepDebris(d, flat)
    expect([d.z, d.vz, d.bounces]).toEqual([0, -9, 0])
    stepDebris(d, flat)
    expect(d.bounces).toBe(1)
    expect(d.z).toBe(0)
    expect(d.vx).toBeCloseTo(1.6)
    expect(d.vz).toBeCloseTo(4)
    while (d.moving) stepDebris(d, flat)
    expect(d.gone).toBe(true)
    expect(d.z).toBe(0)
  })

  it("stays where it stops if it is a vehicle's", () => {
    const d = createDebris('P', piece({ speed: [1, 0, 10], fleeting: false }), 0)
    for (let i = 0; i < 100; i++) stepDebris(d, flat)
    expect(d).toMatchObject({ moving: false, gone: false, z: 0, vx: 0, vy: 0, vz: 0 })
  })

  it('stops where it is when its speed is all 0: at the top of a throw straight up', () => {
    const d = createDebris('P', piece({ speed: [0, 0, 10], gravity: -1, fleeting: false }), 0)
    for (let i = 0; i < 11; i++) stepDebris(d, flat)
    expect(d).toMatchObject({ moving: false, gone: false, z: 45 })
  })

  it('goes after more than 5 bounces, or after 300 ticks, if it is fleeting', () => {
    // Thrown so fast it is still bouncing at 1 or more after its 6th bounce.
    const bouncy = createDebris('B', piece({ speed: [0, 0, 1000], gravity: -300 }), 0)
    let ticks = 0
    while (bouncy.moving) {
      stepDebris(bouncy, flat)
      ticks++
    }
    expect(bouncy.bounces).toBe(6)
    expect(bouncy.vz).toBe(0)
    expect(bouncy.gone).toBe(true)
    expect(ticks).toBe(12)
    const floating = createDebris('F', piece({ speed: [0, 0, 1], gravity: 0 }), 0)
    for (let i = 0; i < DEBRIS_LIFE - 1; i++) stepDebris(floating, flat)
    expect(floating.moving).toBe(true)
    stepDebris(floating, flat)
    expect(floating).toMatchObject({ moving: false, gone: true })
    expect(ticks).toBeLessThan(DEBRIS_LIFE)
  })

  it('goes as it falls on water, or off the SEC', () => {
    const wet = ground([{ x0: 0, x1: 1000, z: 0, water: true }])
    const d = createDebris('W', piece({ speed: [1, 0, 10], fleeting: false }), 0)
    while (!d.gone) stepDebris(d, wet)
    expect(d.bounces).toBe(1)
    const off = createDebris('O', piece({ speed: [100, 0, 10], fleeting: false }), 0)
    const small = ground([{ x0: 0, x1: 100, z: 0 }])
    stepDebris(off, small)
    expect(off).toMatchObject({ moving: false, gone: true, sector: -1 })
  })

  it('into a sector whose floor is above it: 0.1 from its edge, its speed turned (FUN_004e5da0)', () => {
    const step = ground([
      { x0: 0, x1: 100, z: 0 },
      { x0: 100, x1: 200, z: 50 },
    ])
    // Head on, square to the edge: on the edge's normal (0°), its angle −0° is the same.
    const d = createDebris('S', piece({ at: [95, 50, 10], speed: [10, 0, 5] }), 0)
    stepDebris(d, step)
    expect(d.sector).toBe(1)
    expect(d.x).toBeCloseTo(100.1)
    expect(d.y).toBeCloseTo(50)
    expect(d.vx).toBeCloseTo(10)
    expect(d.vy).toBeCloseTo(0)
    // Still under the floor: when it falls it bounces up onto it.
    while (d.bounces === 0) stepDebris(d, step)
    expect(d.z).toBe(50)
    // At 30° from the normal, it leaves at −30°, as fast across.
    const e = createDebris(
      'T',
      piece({ at: [95, 50, 10], speed: [10, 10 * Math.tan(Math.PI / 6), 5] }),
      0,
    )
    stepDebris(e, step)
    const speed = Math.hypot(10, 10 * Math.tan(Math.PI / 6))
    expect(Math.hypot(e.vx, e.vy)).toBeCloseTo(speed)
    expect((Math.atan2(e.vy, e.vx) * 180) / Math.PI).toBeCloseTo(-30)
  })
})
