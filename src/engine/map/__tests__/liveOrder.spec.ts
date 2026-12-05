import { describe, expect, it } from 'vitest'

import { liveOrder } from '../liveOrder'
import type { SortablePoly } from '../sortPolys'

const character = (name: string, cx: number, cy: number): SortablePoly => ({
  name,
  cx,
  cy,
  cz: 0,
  height: 40,
  radius: 10,
  points: [],
  tiles: [{ x: cx - 20, y: cy * 0.6428 - 50, width: 40, height: 55 }],
})

describe('liveOrder', () => {
  it('draws the one further south (towards the camera) in front', () => {
    const north = character('N', 100, 100)
    const south = character('S', 105, 130)
    expect(liveOrder([south, north])).toEqual([1, 0])
    expect(liveOrder([north, south])).toEqual([0, 1])
  })

  it('keeps the given order for two at the same place', () => {
    const a = character('A', 100, 100)
    const b = character('B', 100, 100)
    expect(liveOrder([a, b])).toEqual([0, 1])
  })

  it('sorts several far apart by their feet', () => {
    const items = [character('A', 0, 300), character('B', 500, 100), character('C', 900, 200)]
    expect(liveOrder(items)).toEqual([1, 2, 0])
  })
})
