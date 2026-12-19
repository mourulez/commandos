import { describe, expect, it } from 'vitest'

import {
  FOOTPRINT_FRESH_LIFE,
  FOOTPRINT_LIFE,
  FootprintPool,
  footOffset,
  footprintDir,
  footprintGround,
  footprintSeed,
  nextRandom,
} from '../footprints'
import { buildNavMesh } from '../nav/navMesh'
import { gridSec } from '../nav/__tests__/fixtures'
import { World } from '../world'

const drawn = (pool: FootprintPool) => {
  const out: [number, number, number, number][] = []
  pool.forEachDrawn((x, y, dir, life) => out.push([x, y, dir, life]))
  return out
}

describe('FootprintPool', () => {
  it('draws [tail, head): the newest mark waits for the next one', () => {
    const pool = new FootprintPool(4)
    pool.push(10, 20, 1)
    // Slot 0 (empty) is drawn instead, and an empty slot has no pattern.
    expect(drawn(pool)).toEqual([[0, 0, -1, 0]])
    pool.push(11, 21, 2)
    expect(drawn(pool).slice(1)).toEqual([[10, 20, 1, FOOTPRINT_LIFE]])
  })

  it('gives way to the oldest mark when full', () => {
    const pool = new FootprintPool(3)
    for (let i = 1; i <= 4; i++) pool.push(i, i, 0)
    // head wrapped onto tail twice: tail moved on; 4 is at head, so not drawn yet.
    expect(pool.head).toBe(1)
    expect(pool.tail).toBe(2)
    expect(drawn(pool).map(([x]) => x)).toEqual([2, 3])
  })

  it('ages the drawn marks one per tick and lets them go at 0', () => {
    const pool = new FootprintPool(8)
    pool.push(1, 1, 0)
    pool.push(2, 2, 0)
    pool.push(3, 3, 0)
    for (let i = 0; i < FOOTPRINT_LIFE - FOOTPRINT_FRESH_LIFE + 1; i++) pool.tick()
    expect(pool.life[1]).toBe(FOOTPRINT_FRESH_LIFE - 1) // now old: 75 %
    expect(pool.life[3]).toBe(FOOTPRINT_LIFE) // the newest does not age
    for (let i = 0; i < FOOTPRINT_FRESH_LIFE - 1; i++) pool.tick()
    // Marks 1 and 2 ran out in the same tick: tail moved twice, onto mark 2, which is still
    // drawn (at 0) until the next one runs out.
    expect(pool.tail).toBe(2)
    expect(drawn(pool).map(([x, , , life]) => [x, life])).toEqual([[2, 0]])
  })
})

describe('footprint maths', () => {
  it('seeds from the name like FUN_005c08f0', () => {
    expect(footprintSeed('')).toBe(0x12345678)
    // ((0x12345678 << 8) + 'A') ^ 0x12345678, kept to 32 bits.
    expect(footprintSeed('A')).toBe((((0x34567800 + 65) ^ 0x12345678) >>> 0) >>> 0)
  })

  it('is MSVC rand on its own state', () => {
    // srand(1): the first values of MSVC's rand are 41, 18467, 6334.
    let state = 1
    const values: number[] = []
    for (let i = 0; i < 3; i++) {
      const [v, s] = nextRandom(state)
      values.push(v)
      state = s
    }
    expect(values).toEqual([41, 18467, 6334])
  })

  it('folds the angle to 4 patterns over 180°', () => {
    expect(footprintDir(0)).toBe(0)
    expect(footprintDir(30)).toBe(1)
    expect(footprintDir(90)).toBe(2)
    expect(footprintDir(120)).toBe(3)
    expect(footprintDir(170)).toBe(0)
    expect(footprintDir(210)).toBe(1)
    expect(footprintDir(350)).toBe(0)
    expect(footprintDir(157.5)).toBe(4) // exactly 180 after the fold: no pattern in the game
  })

  it('steps aside by ±3 plus a jitter of −1…+2, across the facing', () => {
    // Facing east: the side is south (y down), (cos, sin)(90°) = (0, 1).
    expect(footOffset(0, 2, 1)).toEqual([0, 3]) // even step, jitter 0
    expect(footOffset(0, 1, 1)).toEqual([0, -3]) // odd step
    expect(footOffset(0, 2, 3)).toEqual([0, 5]) // jitter +2
    expect(footOffset(0, 1, 0)).toEqual([0, -4]) // jitter −1
  })
})

describe('World footprints', () => {
  // 4 cells in a row: x 0..100 ground, 100..400 snow. One BASE over all of it.
  const mesh = buildNavMesh(
    gridSec(
      [0, 1, 2, 3].map((c) => ({ c, r: 0, typeId: c === 0 ? 0 : 2 })),
      4,
      1,
    ),
  )
  const base = {
    name: 'BASE',
    cx: 200,
    cy: 50,
    points: [
      [-200, -50],
      [200, -50],
      [200, 50],
      [-200, 50],
    ] as [number, number][],
  }
  const make = (unit: { name?: string; leavesFootprints?: boolean; x?: number } = {}) => {
    const ground = footprintGround(mesh, [base], 5000, (x, y) => [x, y])
    const w = new World(
      mesh,
      [{ id: 'C', anim: 'COMANDO', x: 50, y: 50, angle: 0, sequences: {}, ...unit }],
      { footprints: ground },
    )
    return { w, pool: ground.pools[0]! }
  }

  it('links only the snow sectors to the BASE', () => {
    const ground = footprintGround(mesh, [base], 5000, (x, y) => [x, y])
    expect(ground.baseOfSector).toEqual([-1, 0, 0, 0])
    expect(ground.pools[0]!.capacity).toBe(5000)
  })

  it('leaves a mark every 5 units on snow, none on ground', () => {
    const { w, pool } = make()
    w.command({ type: 'moveTo', unit: 'C', x: 390, y: 50, run: false })
    for (let i = 0; i < 20; i++) w.step() // 50 units on ground
    expect(pool.head).toBe(0)
    for (let i = 0; i < 40; i++) w.step() // about 100 units on snow, 2.5 per tick
    // First mark on stepping in (far from 0, 0), then one each time it is 5 from the last: every
    // 2 ticks at 2.5, every 3 where it is slower (after crossing into a sector). So 5 to 7.5
    // between marks.
    const onSnow = w.unit('C')!.x - 100
    expect(pool.head).toBeGreaterThanOrEqual(Math.floor(onSnow / 7.5))
    expect(pool.head).toBeLessThanOrEqual(Math.floor(onSnow / 5) + 1)
    const ys = drawn(pool)
      .slice(1)
      .map(([, y]) => y)
    // Feet alternate on both sides of y = 50.
    expect(ys.some((y) => y > 50)).toBe(true)
    expect(ys.some((y) => y < 50)).toBe(true)
    expect(
      drawn(pool)
        .slice(1)
        .every(([, , dir]) => dir === 0),
    ).toBe(true)
  })

  it('leaves one mark per tick at most, even running', () => {
    // The green beret runs at 6, more than the 5 between marks.
    const { w, pool } = make({ name: 'COMANDO', x: 150 })
    w.command({ type: 'moveTo', unit: 'C', x: 390, y: 50, run: true })
    let long = 0
    for (let i = 0; i < 10; i++) {
      const head = pool.head
      w.step()
      const step = w.unit('C')!.stepDistance
      // The tick it crosses into the next sector it only coasts (2.64): no mark then, and one on
      // the next. Otherwise one each tick.
      if (step >= 5) long++
      expect(pool.head - head).toBeLessThanOrEqual(1)
    }
    expect(long).toBeGreaterThanOrEqual(8)
    expect(pool.head).toBeGreaterThanOrEqual(long)
  })

  it('leaves none without AcPisar', () => {
    const { w, pool } = make({ leavesFootprints: false })
    w.unit('C')!.x = 150
    w.command({ type: 'moveTo', unit: 'C', x: 390, y: 50, run: false })
    for (let i = 0; i < 40; i++) w.step()
    expect(w.unit('C')!.x).toBeGreaterThan(200)
    expect(pool.head).toBe(0)
  })

  it("seeds the feet with the game's name, not the id", () => {
    expect(make().w.unit('C')!.footprints!.random).toBe(footprintSeed('C'))
    const { w } = make({ name: 'PATR_NORTE_0002' })
    expect(w.unit('C')!.footprints!.random).toBe(footprintSeed('PATR_NORTE_0002'))
  })
})
