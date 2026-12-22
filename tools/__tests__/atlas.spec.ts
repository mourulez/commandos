import { describe, it, expect } from 'vitest'

import {
  ATLAS_MAX_HEIGHT,
  ATLAS_PADDING,
  ATLAS_WIDTH,
  packAtlas,
  spritesheetJson,
  type AtlasInput,
} from '../atlas.ts'

function solid(
  name: string,
  width: number,
  height: number,
  value: number,
  edge: AtlasInput['edge'],
) {
  return { name, width, height, edge, rgba: new Uint8Array(width * height * 4).fill(value) }
}

describe('packAtlas', () => {
  it('places every image without overlaps, padding included', () => {
    const inputs = Array.from({ length: 30 }, (_, i) =>
      solid(`I${i}`, 10 + i, 5 + ((i * 7) % 13), i, 'clamp'),
    )
    const atlas = packAtlas(inputs, 128, 512)
    const cells = [...atlas.frames.values()].map((f) => ({
      x0: f.x - ATLAS_PADDING,
      y0: f.y - ATLAS_PADDING,
      x1: f.x + f.w + ATLAS_PADDING,
      y1: f.y + f.h + ATLAS_PADDING,
    }))
    expect(cells).toHaveLength(30)
    for (const [i, a] of cells.entries()) {
      expect(a.x0).toBeGreaterThanOrEqual(0)
      expect(a.x1).toBeLessThanOrEqual(atlas.width)
      expect(a.y1).toBeLessThanOrEqual(atlas.height)
      for (const b of cells.slice(i + 1)) {
        const overlap = a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
        expect(overlap).toBe(false)
      }
    }
  })

  it('copies pixels and fills the border by wrapping or clamping', () => {
    // 2×1 image: left pixel 10, right pixel 20.
    const rgba = Uint8Array.from([10, 10, 10, 10, 20, 20, 20, 20])
    const at = (atlas: ReturnType<typeof packAtlas>, x: number, y: number) =>
      atlas.rgba[(y * atlas.width + x) * 4]
    for (const edge of ['wrap', 'clamp'] as const) {
      const atlas = packAtlas([{ name: 'A', width: 2, height: 1, rgba, edge }], 16, 16)
      const f = atlas.frames.get('A')!
      expect(at(atlas, f.x, f.y)).toBe(10)
      expect(at(atlas, f.x + 1, f.y)).toBe(20)
      // Left of the frame: wrap takes the right edge, clamp repeats the left one.
      expect(at(atlas, f.x - 1, f.y)).toBe(edge === 'wrap' ? 20 : 10)
      expect(at(atlas, f.x + 2, f.y)).toBe(edge === 'wrap' ? 10 : 20)
      expect(at(atlas, f.x, f.y - 1)).toBe(10)
    }
  })

  it('grows past 2048 px of height, up to the limit', () => {
    // A full-width image per shelf: the page is as tall as their cells together.
    const shelf = (name: string, cell: number) =>
      solid(name, ATLAS_WIDTH - 2 * ATLAS_PADDING, cell - 2 * ATLAS_PADDING, 0, 'clamp')
    const tall = packAtlas([shelf('A', 1128), shelf('B', 1128)])
    expect(tall).toMatchObject({ width: ATLAS_WIDTH, height: 2256 })

    const half = ATLAS_MAX_HEIGHT / 2
    expect(packAtlas([shelf('A', half), shelf('B', half)]).height).toBe(4096)
    expect(() => packAtlas([shelf('A', half), shelf('B', half + 1)])).toThrow(
      /needs 4100 px of height, the limit is 4096/,
    )
  })

  it('fails when the images do not fit', () => {
    expect(() => packAtlas([solid('BIG', 100, 10, 0, 'clamp')], 64, 64)).toThrow(/wider/)
    expect(() => packAtlas([solid('TALL', 10, 100, 0, 'clamp')], 64, 64)).toThrow(/height/)
  })
})

describe('spritesheetJson', () => {
  it('writes Pixi frames keyed by the original names', () => {
    const atlas = packAtlas([solid('-RUIN.RLE', 3, 4, 0, 'clamp')], 16, 16)
    const json = spritesheetJson(atlas, 'atlas.png')
    expect(json.meta).toMatchObject({ image: 'atlas.png', size: { w: 16, h: 8 }, scale: 1 })
    expect(json.frames['-RUIN.RLE']).toMatchObject({
      frame: { x: ATLAS_PADDING, y: ATLAS_PADDING, w: 3, h: 4 },
      sourceSize: { w: 3, h: 4 },
    })
  })
})
