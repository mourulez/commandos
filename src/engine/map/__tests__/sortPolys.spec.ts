import { describe, it, expect } from 'vitest'

import { tileScreenY, worldToScreen } from '../projection'
import { sortPolys } from '../sortPolys'

describe('sortPolys', () => {
  it('draws BASE first, then by centre Y, keeping file order on ties', () => {
    const polys = [
      { name: 'HOUSE', cy: 300 },
      { name: 'TREE_A', cy: 100 },
      { name: 'BASE', cy: 1000 },
      { name: 'TREE_B', cy: 100 },
      { name: 'ROCK', cy: 50 },
    ]
    expect(sortPolys(polys).map((p) => p.name)).toEqual([
      'BASE',
      'ROCK',
      'TREE_A',
      'TREE_B',
      'HOUSE',
    ])
    // The input is left alone.
    expect(polys[0]?.name).toBe('HOUSE')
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
