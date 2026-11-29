import { describe, it, expect } from 'vitest'

import type { VolTile } from '@/formats/vol'
import { tileScreenY, worldToScreen } from '../projection'
import {
  compareVolumes,
  insertVolumes,
  sortPolys,
  sortPolysWithStats,
  toVolume,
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
  opts: Partial<SortablePoly> = {},
): SortablePoly => ({
  name,
  cx,
  cy,
  height: 50,
  points: [],
  tiles: [tile(0, 0, 500, 500)], // everything overlaps on screen unless a test says otherwise
  ...opts,
})

/** Axis-aligned rectangular footprint relative to the centre, clockwise on screen as in the VOL. */
const box = (w: number, h: number): [number, number][] => [
  [-w / 2, -h / 2],
  [w / 2, -h / 2],
  [w / 2, h / 2],
  [-w / 2, h / 2],
]

const names = (polys: SortablePoly[]) => polys.map((p) => p.name)
const compare = (a: SortablePoly, b: SortablePoly) => compareVolumes(toVolume(a), toVolume(b))

describe('toVolume', () => {
  it('centres a polygon on its bounding box and takes the farthest vertex as radius', () => {
    const v = toVolume(
      poly('P', 100, 200, {
        points: [
          [0, 0],
          [30, 0],
          [30, 40],
          [0, 40],
        ],
        radius: 5,
      }),
    )
    expect([v.x, v.y, v.radius]).toEqual([115, 220, 25])
    expect(v.lines[0]).toEqual([0, -1, 200]) // top edge, normal facing north
  })

  it('keeps RADIO for circles and lowers the top of a ramp that ends below its start', () => {
    expect(toVolume(poly('C', 0, 0, { radius: 12, cz: 5 }))).toMatchObject({
      polygon: false,
      radius: 12,
      bottom: 5,
      top: 55,
    })
    const ramp = poly('R', 0, 0, { kind: 'POLYRAMPA', points: box(10, 10), endHeight: -80 })
    expect(toVolume(ramp).top).toBe(0) // clamped to -height
  })
})

describe('compareVolumes (1 = first argument drawn before)', () => {
  it('orders circles by height, then by the centre further south, then by the smaller radius', () => {
    const low = poly('LOW', 0, 500, { radius: 10, height: 20 })
    const high = poly('HIGH', 0, 0, { radius: 10, cz: 20 })
    expect(compare(low, high)).toBe(1)
    expect(compare(poly('N', 0, 0, { radius: 10 }), poly('S', 0, 1, { radius: 10 }))).toBe(1)
    expect(compare(poly('BIG', 0, 0, { radius: 20 }), poly('SMALL', 0, 0, { radius: 10 }))).toBe(-1)
  })

  it('puts a flat circle (tree shadow) under a volume on the same ground', () => {
    const tree = poly('TREE', 0, 100, { radius: 10, height: 150 })
    const shadow = poly('TREES', 0, 102, { radius: 30, height: 0 })
    expect(compare(shadow, tree)).toBe(1)
    expect(compare(tree, shadow)).toBe(-1)
  })

  it('puts in front what an edge facing south leaves outside, and behind for an edge facing north', () => {
    const house = poly('HOUSE', 0, 0, { points: box(40, 40) })
    expect(compare(house, poly('SOUTH', 0, 40, { radius: 10 }))).toBe(1)
    expect(compare(house, poly('NORTH', 0, -40, { radius: 10 }))).toBe(-1)
    expect(compare(poly('SOUTH', 0, 40, { radius: 10 }), house)).toBe(-1)
  })

  it('draws the larger volume after when it holds the centre of the other, flat or not', () => {
    // The game has no "flat goes under" rule for polygons.
    const tree = poly('TREE', 0, 100, { radius: 10, height: 150 })
    const shadow = poly('SHADOW', 0, 102, { height: 0, points: box(40, 20) })
    expect(compare(shadow, tree)).toBe(-1)
  })

  it('gives no order when the height contradicts the footprints', () => {
    const roof = poly('ROOF', 0, 0, { points: box(40, 40), cz: 100 })
    expect(compare(roof, poly('SOUTH', 0, 40, { radius: 10 }))).toBe(0)
  })
})

describe('sortPolys', () => {
  it('sorts circles by centre Y and keeps file order among equals', () => {
    const polys = [
      poly('HOUSE', 0, 300),
      poly('TREE_A', 0, 100),
      poly('TREE_B', 0, 100),
      poly('ROCK', 0, 50),
    ]
    expect(names(sortPolys(polys))).toEqual(['ROCK', 'TREE_A', 'TREE_B', 'HOUSE'])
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
    expect(names(sortPolys([rocks, wall]))).toEqual(['WALL', 'ROCKS'])
  })

  it('only compares volumes whose sprites overlap on screen', () => {
    const north = poly('NORTH', 0, 0, { points: box(10, 10), tiles: [tile(0, 0, 10, 10)] })
    const south = poly('SOUTH', 0, 100, { points: box(10, 10), tiles: [tile(0, 500, 10, 10)] })
    const { order, stats } = sortPolysWithStats([south, north])
    expect(stats.constrainedPairs).toBe(0)
    expect(names(order)).toEqual(['SOUTH', 'NORTH']) // file order
  })

  it('breaks a cycle at the volume with the fewest pending, first in file order', () => {
    // A and B both hold each other's centre with the same radius: each says it goes first.
    const a = poly('A', 0, 0, { points: box(20, 20) })
    const b = poly('B', 0, 0, { points: box(20, 20) })
    expect(compare(a, b)).toBe(1)
    expect(compare(b, a)).toBe(1)
    const { order, stats } = sortPolysWithStats([a, b])
    expect(names(order)).toEqual(['A', 'B'])
    expect(stats.brokenCycles).toBe(1)
  })
})

describe('insertVolumes', () => {
  it('puts each extra volume right after the last item that goes before it', () => {
    const order = [poly('N', 0, 0, { radius: 5 }), poly('S', 0, 200, { radius: 5 })]
    const unit = poly('UNIT', 0, 100, { radius: 5 })
    expect(names(insertVolumes(order, [unit]))).toEqual(['N', 'UNIT', 'S'])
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
