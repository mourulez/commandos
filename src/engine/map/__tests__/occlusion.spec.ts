import { describe, expect, it } from 'vitest'

import { itemsInFront, prepareOccluders } from '../occlusion'
import type { SortablePoly } from '../sortPolys'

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

  it('never draws a flat shadow over a character', () => {
    const shadow = box('ARBOL01S', 100, 200, 20, [60, 40, 80, 120], 0)
    const items = prepareOccluders([base, shadow])
    const behind = unit(100, 150)
    expect(itemsInFront(items, behind, rectOf(behind))).toEqual([])
  })

  it('ignores items whose sprites do not touch the character', () => {
    const far = box('LEJOS', 600, 200, 20, [560, 40, 80, 120])
    const items = prepareOccluders([base, far])
    const behind = unit(100, 150)
    expect(itemsInFront(items, behind, rectOf(behind))).toEqual([])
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
