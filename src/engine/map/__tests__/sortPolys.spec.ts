import { describe, it, expect } from 'vitest'

import type { VolTile } from '@/formats/vol'
import { tileScreenY, worldToScreen } from '../projection'
import {
  compareFootprints,
  section,
  sortPolys,
  sortPolysWithStats,
  type SortablePoly,
} from '../sortPolys'

/** A tile covering the screen rectangle (x, y, w, h). */
const tile = (x: number, y: number, w: number, h: number): VolTile => ({
  x,
  y,
  width: w,
  height: h,
  offsetX: 0,
  offsetY: 0,
  brightness: 0,
  sprite: 'S.RLE',
  hidden: false,
  transform: { flipX: false, flipY: false, light: false, raw: '   ' },
})

const poly = (
  name: string,
  cx: number,
  cy: number,
  opts: Partial<Pick<SortablePoly, 'height' | 'points' | 'radius' | 'tiles'>> = {},
): SortablePoly => ({
  name,
  cx,
  cy,
  height: 50,
  points: [],
  tiles: [tile(0, 0, 500, 500)], // everything overlaps on screen unless a test says otherwise
  ...opts,
})

/** Axis-aligned rectangular footprint relative to the centre. */
const box = (w: number, h: number): [number, number][] => [
  [-w / 2, -h / 2],
  [w / 2, -h / 2],
  [w / 2, h / 2],
  [-w / 2, h / 2],
]

describe('section / compareFootprints', () => {
  it('cuts polygons and circles along a vertical line', () => {
    const square = {
      kind: 'polygon' as const,
      points: box(10, 20).map(([x, y]): [number, number] => [x + 100, y + 50]),
    }
    expect(section(square, 100)).toEqual([40, 60])
    expect(section(square, 200)).toBeNull()
    const circle = { kind: 'circle' as const, x: 0, y: 0, r: 5 }
    expect(section(circle, 3)).toEqual([-4, 4])
  })

  it('puts in front the footprint that is further south over the shared x-range', () => {
    const north = {
      kind: 'polygon' as const,
      points: [
        [0, 0],
        [100, 0],
        [100, 10],
        [0, 10],
      ] as [number, number][],
    }
    const south = {
      kind: 'polygon' as const,
      points: [
        [50, 20],
        [150, 20],
        [150, 30],
        [50, 30],
      ] as [number, number][],
    }
    expect(compareFootprints(south, north)).toBe(1)
    expect(compareFootprints(north, south)).toBe(-1)
  })

  it('gives no answer when footprints overlap on the plan or share no x-range', () => {
    const a = { kind: 'polygon' as const, points: box(20, 20) }
    const overlapping = { kind: 'circle' as const, x: 5, y: 5, r: 10 }
    const apart = { kind: 'circle' as const, x: 100, y: 0, r: 10 }
    expect(compareFootprints(a, overlapping)).toBe(0)
    expect(compareFootprints(a, apart)).toBe(0)
  })
})

describe('sortPolys', () => {
  it('draws BASE first and falls back to centre Y without geometric constraints', () => {
    const polys = [
      poly('HOUSE', 0, 300),
      poly('TREE_A', 0, 100),
      poly('BASE', 0, 1000),
      poly('TREE_B', 0, 100),
      poly('ROCK', 0, 50),
    ]
    expect(sortPolys(polys).map((p) => p.name)).toEqual([
      'BASE',
      'ROCK',
      'TREE_A',
      'TREE_B',
      'HOUSE',
    ])
    expect(polys[0]?.name).toBe('HOUSE') // the input is left alone
  })

  it('puts a rock in front of a long wall whose centre is further south (MAPA0000 case)', () => {
    // A diagonal wall running south-east, and a rock pile south of its north-west end.
    const wall = poly('WALL', 439, 2752, {
      points: [
        [71, 91],
        [-117, -97],
        [-88, -106],
        [90, 72],
      ],
    })
    const rocks = poly('ROCKS', 325, 2743, {
      points: [
        [-45, -69],
        [-4, -88],
        [73, -10],
        [65, 58],
        [32, 87],
        [-1, 80],
        [-47, 35],
        [-75, -27],
      ],
    })
    expect(rocks.cy).toBeLessThan(wall.cy) // the centre alone would draw the wall on top
    expect(sortPolys([rocks, wall]).map((p) => p.name)).toEqual(['WALL', 'ROCKS'])
  })

  it('never draws a flat volume (shadow) over one with height', () => {
    const tree = poly('TREE', 0, 100, { radius: 10, height: 150 })
    const shadow = poly('TREES', 0, 102, { height: 0, points: box(40, 20) })
    expect(sortPolys([tree, shadow]).map((p) => p.name)).toEqual(['TREES', 'TREE'])
  })

  it('only constrains polygons whose sprites overlap on screen', () => {
    const north = poly('NORTH', 0, 0, { points: box(10, 10), tiles: [tile(0, 0, 10, 10)] })
    const south = poly('SOUTH', 0, 100, { points: box(10, 10), tiles: [tile(0, 500, 10, 10)] })
    const { stats } = sortPolysWithStats([north, south])
    expect(stats.constrainedPairs).toBe(0)
  })
})

describe('projection', () => {
  it('keeps x and foreshortens y by cos 50° plus the offset', () => {
    const [x, y] = worldToScreen(120, 1000)
    expect(x).toBe(120)
    expect(y).toBeCloseTo(1000 * 0.6428 + 7.7, 1)
  })

  it('draws TILE y = -1 at 0 and leaves other values alone', () => {
    expect(tileScreenY(-1)).toBe(0)
    expect(tileScreenY(-26)).toBe(-26)
    expect(tileScreenY(40)).toBe(40)
  })
})
