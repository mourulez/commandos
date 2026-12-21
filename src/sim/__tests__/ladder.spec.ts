// What a touch does on a rope ladder, its tap box and the side a commando takes it from
// (docs/motor/escalar.md §9), on a wall 77 high along the x axis, its top on the side of y > 0.

import { describe, expect, it } from 'vitest'

import type { ClimbEdge } from '../climb'
import {
  LADDER,
  ladderBox,
  ladderMiddle,
  ladderStance,
  ladderTouch,
  type LadderParams,
  type LadderWall,
} from '../ladder'

const edge = (ny: number, sector: number): ClimbEdge => ({
  sector,
  edge: 0,
  neighbour: 3 - sector,
  p: [0, 0],
  q: [100, 0],
  nx: 0,
  ny,
  c: 0,
})

const wall: LadderWall = {
  high: edge(1, 1),
  low: edge(-1, 2),
  height: 77,
  x: 50,
  y: 0.1,
  z: 0,
  base: 0,
}

const params = (fromAbove: boolean): LadderParams => ({
  high: [50, -10, 77],
  low: [50, 10, 0],
  unrolled: false,
  portable: false,
  fromAbove,
})

describe('a touch on a ladder', () => {
  it('unrolled, it is climbed from either side', () => {
    expect(ladderTouch(LADDER.unrolled, wall, params(true), 0)).toBe('climb')
    expect(ladderTouch(LADDER.unrolled, wall, params(true), 77)).toBe('climb')
  })

  it('rolled up and let down from above (`.BAJA` 1), only from above its middle', () => {
    expect(ladderMiddle(wall)).toBe(38)
    expect(ladderTouch(LADDER.rolled, wall, params(true), 77)).toBe('unroll')
    expect(ladderTouch(LADDER.rolled, wall, params(true), 38)).toBeNull()
    expect(ladderTouch(LADDER.rolled, wall, params(true), 0)).toBeNull()
  })

  it('rolled up and put up from below (`.BAJA` 0), only from below its middle', () => {
    expect(ladderTouch(LADDER.rolled, wall, params(false), 0)).toBe('unroll')
    expect(ladderTouch(LADDER.rolled, wall, params(false), 77)).toBeNull()
  })

  it('without a wall, nothing', () => {
    expect(ladderTouch(LADDER.none, null, params(true), 77)).toBeNull()
  })
})

describe("a ladder's box", () => {
  it('the hanging ladder when its top side faces up the screen, a square above it otherwise', () => {
    expect(ladderBox({ ...wall, high: edge(-1, 1) })).toEqual([-10, -51, 20, 61])
    expect(ladderBox(wall)).toEqual([-10, -91, 40, 40])
  })
})

describe('the side a commando climbs it from', () => {
  it('the top side from above the middle of its body, its radius and 0.1 out', () => {
    const { edge: e, point } = ladderStance(wall, 10, 77)
    expect(e.sector).toBe(1)
    expect(point[0]).toBeCloseTo(50)
    expect(point[1]).toBeCloseTo(10.1)
  })

  it('the foot side from below it', () => {
    const { edge: e, point } = ladderStance(wall, 10, 0)
    expect(e.sector).toBe(2)
    expect(point[1]).toBeCloseTo(-10.1)
  })
})
