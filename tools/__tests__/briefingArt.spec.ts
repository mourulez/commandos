import { describe, expect, it } from 'vitest'

import { BRIEFING_CROP, briefingImageName, cropBriefing } from '../briefingArt.ts'
import { readBmp } from '../bmp.ts'

/** An 8-bit BMP with a grey palette; `data` is its pixel block as stored. */
function bmp(width: number, height: number, compression: number, data: number[]): Uint8Array {
  const offset = 14 + 40 + 1024
  const out = new Uint8Array(offset + data.length)
  const view = new DataView(out.buffer)
  out.set([0x42, 0x4d])
  view.setUint32(10, offset, true)
  view.setUint32(14, 40, true)
  view.setInt32(18, width, true)
  view.setInt32(22, height, true)
  view.setUint16(28, 8, true)
  view.setUint32(30, compression, true)
  for (let i = 0; i < 256; i++) out.set([i, i, i], 54 + 4 * i)
  out.set(data, offset)
  return out
}

const reds = (rgba: Uint8Array) => Array.from(rgba).filter((_, i) => i % 4 === 0)

describe('RLE8 bitmaps', () => {
  it('reads runs, literals, end of line and end of image, bottom row first', () => {
    const data = [3, 7, 0, 0, 0, 3, 1, 2, 3, 0, 0, 1]
    expect(reds(readBmp(bmp(3, 2, 1, data), 'x').rgba)).toEqual([1, 2, 3, 7, 7, 7])
  })

  it('skips with the delta escape', () => {
    expect(reds(readBmp(bmp(3, 2, 1, [0, 2, 1, 1, 1, 9, 0, 1]), 'x').rgba)).toEqual([
      0, 9, 0, 0, 0, 0,
    ])
  })
})

describe('the mission picture', () => {
  it('is numbered by the briefing script', () => {
    expect(briefingImageName('BRIE0004.SCR')).toBe('BR04_RE.BMP')
    expect(briefingImageName('brie0012.scr')).toBe('BR12_RE.BMP')
    expect(() => briefingImageName(undefined)).toThrow(/INTROSCRIPT/)
  })

  it('crops the rectangle without captions', () => {
    const { x, y } = BRIEFING_CROP
    const data = Array.from({ length: 640 * 480 }, () => 0)
    // The file's rows go from the bottom up.
    data[(479 - y) * 640 + x] = 200
    const picture = cropBriefing(bmp(640, 480, 0, data), 'BR01_RE.BMP')
    expect([picture.width, picture.height, picture.rgba[0], picture.rgba[4]]).toEqual([
      377, 282, 200, 0,
    ])
    expect(() => cropBriefing(bmp(3, 1, 0, [0, 0, 0, 0]), 'small')).toThrow(/too small/)
  })
})
