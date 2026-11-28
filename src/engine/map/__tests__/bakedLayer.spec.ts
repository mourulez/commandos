import { describe, it, expect } from 'vitest'

import { chunkRects } from '../bakedLayer'

describe('chunkRects', () => {
  it('covers the area exactly with chunks of at most the given size', () => {
    const rects = chunkRects(1453, 2450, 1024)
    expect(rects).toHaveLength(6)
    expect(rects[0]).toEqual({ x: 0, y: 0, width: 1024, height: 1024 })
    expect(rects[1]).toEqual({ x: 1024, y: 0, width: 429, height: 1024 })
    expect(rects[5]).toEqual({ x: 1024, y: 2048, width: 429, height: 402 })
    expect(rects.reduce((area, r) => area + r.width * r.height, 0)).toBe(1453 * 2450)
  })

  it('returns a single chunk when the area fits', () => {
    expect(chunkRects(300, 200, 1024)).toEqual([{ x: 0, y: 0, width: 300, height: 200 }])
  })
})
