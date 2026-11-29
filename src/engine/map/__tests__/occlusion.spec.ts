import { describe, expect, it } from 'vitest'

import { itemsInFront, prepareOccluders, section } from '../occlusion'
import type { SortablePoly } from '../sortPolys'

describe('section', () => {
  it('cuts polygons and circles along a vertical line', () => {
    const square = {
      kind: 'polygon' as const,
      points: [
        [95, 40],
        [105, 40],
        [105, 60],
        [95, 60],
      ] as [number, number][],
    }
    expect(section(square, 100)).toEqual([40, 60])
    expect(section(square, 200)).toBeNull()
    const circle = { kind: 'circle' as const, x: 0, y: 0, r: 5 }
    expect(section(circle, 3)).toEqual([-4, 4])
  })
})

/** A square footprint of side 2·h around (cx, cy), with one tile covering `tile`. */
function box(
  name: string,
  cx: number,
  cy: number,
  h: number,
  tile: [number, number, number, number],
  height = 40,
): SortablePoly {
  return {
    name,
    cx,
    cy,
    height,
    radius: 0,
    points: [
      [-h, -h],
      [h, -h],
      [h, h],
      [-h, h],
    ],
    tiles: [{ x: tile[0], y: tile[1], width: tile[2], height: tile[3] }],
  }
}

/** A character at (x, y) with radius 10 and a 30×50 sprite above its feet. */
function unit(x: number, y: number): SortablePoly {
  return {
    name: 'COMANDO',
    cx: x,
    cy: y,
    height: 40,
    radius: 10,
    points: [],
    tiles: [{ x: x - 15, y: y * 0.64 - 50, width: 30, height: 50 }],
  }
}

const rectOf = (u: SortablePoly) => {
  const t = u.tiles[0]!
  return { x0: t.x, y0: t.y, x1: t.x + t.width, y1: t.y + t.height }
}

describe('itemsInFront', () => {
  // A house whose footprint spans x 80..120, y 180..220, drawn over a large screen area.
  const house = box('CASA', 100, 200, 20, [60, 40, 80, 120])
  const base = box('BASE', 0, 0, 1000, [0, 0, 2000, 2000], 0)

  it('draws a house over a character standing behind it (north)', () => {
    const items = prepareOccluders([base, house])
    const behind = unit(100, 150)
    expect(itemsInFront(items, behind, rectOf(behind)).map((e) => e.item.name)).toEqual(['CASA'])
  })

  it('draws nothing over a character in front of it (south)', () => {
    const items = prepareOccluders([base, house])
    const front = unit(100, 240)
    expect(itemsInFront(items, front, rectOf(front))).toEqual([])
  })

  it('never draws a flat circular shadow (a tree shadow) over a character on the same ground', () => {
    const shadow: SortablePoly = {
      name: 'ARBOL01S',
      cx: 100,
      cy: 200,
      height: 0,
      radius: 60,
      points: [],
      tiles: [{ x: 40, y: 40, width: 120, height: 160 }], // covers both characters' sprites
    }
    const items = prepareOccluders([base, shadow])
    for (const u of [unit(100, 150), unit(100, 260)]) {
      expect(itemsInFront(items, u, rectOf(u))).toEqual([])
    }
  })

  it('ignores items whose sprites do not touch the character', () => {
    const far = box('LEJOS', 600, 200, 20, [560, 40, 80, 120])
    const items = prepareOccluders([base, far])
    const behind = unit(100, 150)
    expect(itemsInFront(items, behind, rectOf(behind))).toEqual([])
  })

  describe('a character pressed against a long diagonal wall (circle overlapping its footprint)', () => {
    // From (100, 110) in the north-west to (280–300, 290–300) in the south-east; centre (200, 200).
    const wall: SortablePoly = {
      name: 'MURO',
      cx: 200,
      cy: 200,
      height: 68,
      radius: 0,
      points: [
        [-100, -90],
        [-80, -100],
        [100, 90],
        [80, 100],
      ],
      tiles: [{ x: 100, y: 0, width: 200, height: 200 }],
    }
    const items = prepareOccluders([base, wall])

    it('does not draw it over a character on its south side near its north-west end', () => {
      // North of the wall's centre, but south of the wall where it stands.
      const south = unit(140, 158)
      expect(itemsInFront(items, south, rectOf(south))).toEqual([])
    })

    it('draws it over a character on its north side near its south-east end', () => {
      // South of the wall's centre, but north of the wall where it stands.
      const north = unit(260, 242)
      expect(itemsInFront(items, north, rectOf(north)).map((e) => e.item.name)).toEqual(['MURO'])
    })
  })

  it('keeps the items drawn after a front one, in draw order', () => {
    // A tree further south overlapping the house on screen: in the baked map it covers the house.
    const tree = box('ARBOL', 100, 260, 10, [70, 30, 60, 150])
    const items = prepareOccluders([base, house, tree])
    const behind = unit(100, 150)
    expect(itemsInFront(items, behind, rectOf(behind)).map((e) => e.item.name)).toEqual([
      'CASA',
      'ARBOL',
    ])
  })
})
