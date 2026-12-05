import { describe, expect, it } from 'vitest'

import { WATER_SIZE, warpWater, waveTable } from '../waterWarp'

const signed = (b: number) => (b > 127 ? b - 256 : b)

/** A source whose every pixel says where it comes from: R = row, G = column, opaque. */
function coordinateSource(): Uint8Array {
  const src = new Uint8Array(WATER_SIZE * WATER_SIZE * 4)
  for (let row = 0; row < WATER_SIZE; row++) {
    for (let col = 0; col < WATER_SIZE; col++) {
      const i = (row * WATER_SIZE + col) * 4
      src[i] = row
      src[i + 1] = col
      src[i + 3] = 255
    }
  }
  return src
}

/** Where the destination pixel (r, c) was taken from: [source row, source column]. */
const takenFrom = (dst: Uint8Array, r: number, c: number) => {
  const i = (r * WATER_SIZE + c) * 4
  return [dst[i], dst[i + 1]]
}

describe('waveTable', () => {
  it('is trunc(8·sin) over one turn, as signed bytes', () => {
    const table = [...waveTable()].map(signed)
    expect(table).toHaveLength(256)
    expect(table.slice(0, 7)).toEqual([0, 0, 0, 0, 0, 0, 1])
    expect(table[13]).toBe(2)
    // Truncation: the peak never reaches 8.
    expect(Math.max(...table)).toBe(7)
    expect(Math.min(...table)).toBe(-7)
    expect(table[64]).toBe(7)
    expect(table[192]).toBe(-7)
    expect(table[200]).toBe(-7)
    // The float accumulation lands index 128 just past π: sin is a tiny negative, trunc gives 0.
    expect(table[128]).toBe(0)
  })
})

describe('warpWater', () => {
  const src = coordinateSource()

  it('reads the source with rows and columns swapped, shifted by the wave table', () => {
    const dst = new Uint8Array(src.length)
    warpWater(src, dst, 0, 0, 0)
    // r = 0, c = 0: a = 0 + T[0] = 0, b = 0 + T[0] = 0.
    expect(takenFrom(dst, 0, 0)).toEqual([0, 0])
    // r = 0, c = 64: a = 64, b = T[64] = 7.
    expect(takenFrom(dst, 0, 64)).toEqual([64, 7])
    // r = 6, c = 0: a = T[6] = 1, b = 6 + T[1] = 6.
    expect(takenFrom(dst, 6, 0)).toEqual([1, 6])
    // r = 200, c = 10: a = 10 + T[200] = 3, b = 200 + T[3] = 200.
    expect(takenFrom(dst, 200, 10)).toEqual([3, 200])
  })

  it('wraps every index at 256 and uses the phase on both axes', () => {
    const dst = new Uint8Array(src.length)
    warpWater(src, dst, 64, 250, -3)
    // r = 0: T[64] = 7, so a = 250 + 0 + 7 = 257 → 1; b = −3 + 0 + T[1 + 64] = −3 + 7 → 4.
    expect(takenFrom(dst, 0, 0)).toEqual([1, 4])
    // r = 128, c = 5: T[192] = −7, a = 250 + 5 − 7 = 248; b = −3 + 128 + T[(248 + 64) & 255 = 56] = 125 + 7.
    expect(takenFrom(dst, 128, 5)).toEqual([248, 132])
  })

  it('only moves whole pixels: the same colours, in another order', () => {
    const dst = new Uint8Array(src.length)
    warpWater(src, dst, 17, 3, 9)
    for (let i = 3; i < dst.length; i += 4) expect(dst[i]).toBe(255)
  })

  it('a phase of 256 is the same as 0', () => {
    const a = new Uint8Array(src.length)
    const b = new Uint8Array(src.length)
    warpWater(src, a, 5, 0, 0)
    warpWater(src, b, 261, 256, -256)
    expect(b).toEqual(a)
  })
})
