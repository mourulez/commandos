import { describe, it, expect } from 'vitest'

import {
  bbox,
  blockScale,
  compose,
  extendDown,
  iconLayers,
  iconScale,
  iconWidths,
  place,
  type Img,
} from '../verbIcons.ts'

/** A `width × height` image, transparent, with opaque white pixels where `on` says. */
function image(width: number, height: number, on: (x: number, y: number) => boolean): Img {
  const rgba = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (on(x, y)) rgba.set([255, 255, 255, 255], (y * width + x) * 4)
  return { width, height, rgba }
}
const alpha = (img: Img, x: number, y: number) => img.rgba[(y * img.width + x) * 4 + 3]!

describe('bbox', () => {
  it('is the box of the opaque pixels', () => {
    const img = image(10, 8, (x, y) => x >= 2 && x <= 4 && y >= 3 && y <= 6)
    expect(bbox(img)).toEqual([2, 3, 3, 4])
  })
})

describe('place', () => {
  it('centres the crop, at scale 1 with no turn, pixel for pixel', () => {
    const out = place(
      image(4, 4, () => true),
      [0, 0, 4, 4],
      0,
      1,
      8,
      8,
    )
    expect(alpha(out, 1, 1)).toBe(0)
    expect(alpha(out, 2, 2)).toBe(255)
    expect(alpha(out, 5, 5)).toBe(255)
    expect(alpha(out, 6, 6)).toBe(0)
  })

  it('averages the samples: half a pixel covered is half opaque', () => {
    const out = place(
      image(2, 2, () => true),
      [0, 0, 2, 2],
      0,
      1,
      4,
      4,
      0.5,
      0,
    )
    expect(alpha(out, 1, 1)).toBe(128)
  })
})

describe('extendDown', () => {
  it('continues the part of the given rows under the last row', () => {
    const out = extendDown(
      image(8, 4, (x) => x === 3),
      { pad: 3, rows: [2, 3] },
    )
    expect(out.height).toBe(7)
    for (let y = 4; y < 7; y++) expect(alpha(out, 3, y)).toBe(255)
    expect(alpha(out, 4, 5)).toBe(0)
  })

  it('follows a slope', () => {
    const out = extendDown(
      image(10, 2, (x) => x === 5),
      { pad: 2, rows: [0, 1], slope: 1 },
    )
    expect(alpha(out, 6, 2)).toBe(255)
    expect(alpha(out, 7, 3)).toBe(255)
  })
})

describe('icon sizes', () => {
  const recipe = { item: 'IT_X', file: 'X.RLE' }

  it('fits the turned crop in `fit`, never enlarging', () => {
    expect(
      iconScale(
        image(72, 36, () => true),
        { ...recipe, fit: 36 },
      ),
    ).toBe(0.5)
    expect(
      iconScale(
        image(10, 10, () => true),
        recipe,
      ),
    ).toBe(1)
    expect(
      iconScale(
        image(72, 36, () => true),
        { ...recipe, scale: 0.3 },
      ),
    ).toBe(0.3)
  })

  it('makes 38, 76 and 114 px, never past the source, with a density in between last', () => {
    expect(iconWidths(1)).toEqual([38])
    expect(iconWidths(0.5)).toEqual([38, 76])
    expect(iconWidths(0.25)).toEqual([38, 76, 114])
    // The source has room for 1.82×: 38 and then 69 px.
    expect(iconWidths(0.55)).toEqual([38, 69])
  })

  it('adds block copies ×2 and ×3 when the largest layer is under 60 px', () => {
    const keys = (side: number) => [
      ...iconLayers(
        image(side, side, () => true),
        { ...recipe, fit: 36 },
      ).keys(),
    ]
    // Full resolution only at 1×: 38, then ×2 and ×3 of it.
    expect(keys(36)).toEqual([38, 76, 114])
    expect(keys(144)).toEqual([38, 76, 114])
    // 1.5×: 38 and 57 px, then 57 ×2 and ×3.
    expect(keys(54)).toEqual([38, 57, 114, 171])
  })

  it('lays every layer on black, opaque', () => {
    const layer = iconLayers(
      image(20, 20, (x) => x < 10),
      recipe,
    ).get(38)!
    expect(alpha(layer, 0, 0)).toBe(255)
    expect([...layer.rgba.subarray(0, 3)]).toEqual([0, 0, 0])
  })
})

describe('blockScale', () => {
  it('repeats each pixel as a block', () => {
    const out = blockScale(
      image(2, 1, (x) => x === 1),
      2,
    )
    expect(out.width).toBe(4)
    expect(out.height).toBe(2)
    expect([0, 1, 2, 3].map((x) => alpha(out, x, 1))).toEqual([0, 0, 255, 255])
  })
})

describe('compose', () => {
  it('draws each part over the base at its place, on an image that holds them all', () => {
    const base = image(4, 4, () => true)
    const part = image(2, 2, () => true)
    const out = compose(base, [{ img: part, x: 3, y: 5 }])
    expect([out.width, out.height]).toEqual([5, 7])
    expect(alpha(out, 0, 0)).toBe(255)
    expect(alpha(out, 4, 6)).toBe(255)
    expect(alpha(out, 4, 0)).toBe(0)
  })

  it('grows to the left and up for a part before the base', () => {
    const out = compose(image(2, 2, () => true), [{ img: image(1, 1, () => true), x: -2, y: -1 }])
    expect([out.width, out.height]).toEqual([4, 3])
    expect(alpha(out, 0, 0)).toBe(255)
    expect(alpha(out, 2, 1)).toBe(255)
    expect(alpha(out, 1, 0)).toBe(0)
  })
})
